# AGENTS.md

reloqui で作業するエージェント向けの決めごとです。目指す体験は README.md を読んでください。

## 構成

- `server/`：Hono の API サーバー（ポート 13100）。`server/index.ts` が起動と 1 分ごとの巡回（定期実行と次の一手の提案）を受け持つ
- `server/core/`：タスク・実行・提案などの中身。HTTP に依存しない
- `src/`：React + Vite の画面（ポート 15174、`/api` は 13100 へ転送）
- `data/`：保存先の JSON ファイル（tasks / runs / projects / settings / suggestions）。git 管理外
- ポートはほかのツール（gh-chillbox など）と重ならないように選んでいる。3000 番台は使わない

### ディレクトリの分け方

`server/core/` は `src/` と同じく、画面の単位でフォルダを分ける。ファイルを `server/core/` の直下にフラットに置かない。

- `inbox/`・`history/`・`projects/`・`schedules/`・`settings/`：同じ名前の画面（`src/` のフォルダ）に対応する中身
- `runs/`：画面にない、実行の仕組み。タスクの実行（Runner）・実行の記録・結果の判定・CLI の呼び出し
  - `runs/agents/`：claude / codex を呼ぶ Agent
  - `runs/sh/`：command ランナーが使う sh の lexer・parser・validator・interpreter
- `suggestions/`：画面にない、次の一手の提案の仕組み（Inbox と Settings から使う）
- 直下に置くのは、どこからも使う `jsonFile.ts` だけ

## コマンド

```sh
pnpm dev        # 画面と API を起動（API はファイル変更で再起動する）
pnpm test       # vitest
pnpm lint       # biome check
pnpm exec tsc -p tsconfig.json
pnpm build
```

依存の追加（`pnpm add`）は人間が行う。必要になったらコマンドを提示して頼む。

## 進め方

- TDD で進める。Red は「モジュールがない」ではなく、空のスタブを置いて**期待値の不一致**で失敗させてから実装する
- テストのコメントは日本語で、何を検証しているかを書く
- 構造的変更（振る舞いを変えない整理）と振る舞いの変更は、別のコミットにする。構造的変更を先にする
- コミットメッセージは `構造的変更：〜` または `振る舞いの変更：〜` で始める。Claude / Anthropic などの文言や Co-Authored-By は入れない
- `main` で作業する。push は人間が指示したときだけ
- 完了の報告では、unit test・lint・型チェック・build・実際に動かした確認のどれをしたかを分けて書く。動かしていないものは「未確認」と書く

## 設計の約束

### エージェントの実行

- 指示文は stdin で渡す（`claude -p`、`codex exec -`）。argv に入れると `-` で始まる指示文がオプションと解釈される
- codex は `-s workspace-write -c sandbox_workspace_write.network_access=true` で動かす。既定の読み取り専用 sandbox では gh の認証や通信が使えない
- codex は git リポジトリ（信頼されたフォルダ）の中でしか動かない。定期実行の作業フォルダは必須で、登録時に実在を確かめる
- ollama ランナーは、codex の考える役を手元の ollama のモデルに替えたもの。個人情報を外のサーバーへ送らないために使う。ChatGPT のログイン情報を持たない専用の設定フォルダ（`~/.reloqui/codex-ollama`、`scripts/setup-codex-ollama.sh` で作る）を `CODEX_HOME` に渡し、送信先と外への送信を止める設定は `-c` で必ず付ける。事情は docs/ollama-runner.md
- ollama の実行結果は、外の AI に渡さない。次の一手の提案の材料からも除く。削除したタスクの実行は ollama だったか分からないので、これも除く
- CLI は 30 分でタイムアウトさせる。1 件が止まると後の定期実行もすべて止まるため
- サーバー起動時に「実行中」のまま残った実行は、中断として失敗にする

### コマンドの実行（command ランナー）

- AI を介さない実行。シェル（sh / bash / zsh）は通さない。OS コマンドインジェクションを根本から防ぐため
- 書かれた sh は `runs/sh/` で読む。受け付けるのは、語・引用符（展開しない）・`&&`・`;`・改行・`cd` だけ。`|`・`>`・`$()`・`*` などは拒否する
- `cd` は builtin として作業フォルダを変える。ほかのコマンドは `execFile` でコマンドと引数を分けたまま実行する
- 動かせるのは Settings の許可リストにあるコマンドだけ。`git pull` のように先頭からの語の並びで書き、リストにない `-` 始まりの引数は拒否する（`--upload-pack=…` のようなオプション経由の実行を防ぐ）
- 許可リストとは、登録するときと実行するときの両方で照らし合わせる。1 つでも合わなければ何も動かさない
- 結果は終了コードで判定する。失敗したらそこで止め、それまでの出力を残す。続きを AI に頼めないので、Inbox に「進める」は出さない

### 結果の判定と表示

- CLI が正常終了しても、作業したとは限らない。指示文に `RELOQUI_STATUS: done | needs-review` を最後の行に書くルールを付け、`done` のときだけ「完了」、それ以外は「要確認」にする
- 失敗は必ず人間に見えるようにする。Inbox（要確認）・Schedules の前回の結果・サーバーのログの 3 か所に出す
- エージェントの出力は外から来た文章として扱う。Markdown は marked で HTML にしてから DOMPurify で消毒して表示し、リンクは新しいタブで開く

### 人間の判断を残す

- 次の一手の提案は、読み取り専用の codex に作らせる。材料（git / gh の状態、最近の失敗）は reloqui が読み取り専用のコマンドで集める
- 提案は自動で実行しない。人間が Inbox で「進める」を押したときだけ実行する
- 提案の頻度は Settings で変えられ、オフにもできる（初期値は 09:00 と 18:00）
- アーカイブや削除をしても、過去の実行結果は消さない（History に残る）
- アーカイブは、スナックバーの「元に戻す」で取り消せるようにする

### 保存

- `data/` の JSON は、一時ファイルに書き切ってから rename で置き換える。書き込みの途中を別の処理が読むと、壊れた JSON になるため
