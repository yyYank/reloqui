# ollama ランナー

Slack などのチャットツールを AI に操作させたい。ただし、そこで読む個人情報を、外の AI のサーバーへ送りたくない。そのために、考える役（モデル）を手元の ollama に替えて動かすのが ollama ランナーです。

## しくみ

- 考える役（モデル）：手元の ollama のモデル（gpt-oss:20b）
- 手を動かす役（エージェント）：codex。コマンドの実行や Notion への起票を受け持つ
- Slack は reloqui が先に読み（スケジュールの「先に動かすコマンド」）、出力を指示文に添えて渡す。codex に Slack の CLI は打たせない
- ollama 単体は文章を返すだけで、コマンドを実行できない。そのため codex と組み合わせる

## 準備

```sh
OLLAMA_CONTEXT_LENGTH=65536 ollama serve   # 文脈長 64k で起動する
ollama pull gpt-oss:20b
```

- 文脈長は 64k 以上にする。既定の 32768 では、codex が渡す道具の説明が収まらず、ありもしない道具（`shell.run` など）を呼んで失敗した
- codex の設定は reloqui が作る。手で用意するものはない

## 設定

Schedules でランナーに ollama を選ぶと、スケジュールごとに次を変えられる。

| 項目 | 既定値 | 制限 |
| --- | --- | --- |
| モデル | `gpt-oss:20b` | 英数字と `. _ : / -` だけ |
| ollama の接続先 | `http://127.0.0.1:11434` | 手元（`127.0.0.1`・`localhost`・`[::1]`）だけ。個人情報が外へ出ないように |
| MCP サーバー | Notion（`https://mcp.notion.com/mcp`） | 名前は英数字と `_ -` だけ |
| ollama 以外への送信を止める | オン | オフにすると、下の「外への通信」で止めたものが送られる |

## 先に動かすコマンドの出力

reloqui は、先に動かしたコマンドの出力を、コマンドごとに整えてから指示文に添える（`server/core/runs/readFirstFormat.ts`）。
JSON の日本語は符号（`ラ` など）のままだと小さいモデルには文章として読めず、本文以外の項目も読む邪魔になるため。

| 出力 | 渡し方 |
| --- | --- |
| Slack の会話（JSON に `messages` の並びがある） | 1 件を 1 行の「時刻 投稿者：本文」にし、古い順に並べる |
| `ok` が `false` の JSON（Slack の失敗） | 「Slack のエラー：<error>」として失敗にする。codex は動かさない |
| そのほかの JSON | 読み直して書き出し、符号を日本語に戻す。形は変えない |
| JSON として読めない出力 | そのまま |

Slack の会話の行は次のように作る。

- 時刻は `ts` を日本時間にする（`2026-12-15 09:25`）
- 投稿者は `user` の ID のまま。bot の投稿で `user` がないときは `bot_id`
- 本文は `text`。空なら「（本文なし）」。改行・メンション（`<@U…>`）・リンクは書き換えない
- `blocks`・`files` などは落とす。ファイルがあるときは、ファイル名だけを添える

## codex に渡す設定一式

ランナーは実行のたびに、スケジュールの設定から `data/codex-ollama/<タスクID>/` に次の2つを書き、そのフォルダを `CODEX_HOME` にして codex を動かす。手で直しても次の実行で上書きされる。

| ファイル | 中身 |
| --- | --- |
| `config.toml` | 送信先を ollama の接続先にする。送信を止める設定（オンのとき）と MCP サーバー |
| `model.json` | モデルの情報（文脈長・使える道具の形）。`ollama launch codex --config` が gpt-oss:20b 用に作るものと同じ |

- ふだんの codex の設定（`~/.codex`）は使わない。ChatGPT のログイン情報（`auth.json`）があり、外への通信が増えるため（下の「外への通信」）
- `model.json` がないと、codex は「モデルの情報がない」と警告し、代わりの設定で動く。この状態では道具の呼び出しに失敗した

## 外への通信

codex を動かしている間の通信先を `lsof` と codex の詳しいログ（`RUST_LOG=debug`）で調べた（2026-12-01、codex 0.154.0）。

### ふだんの設定（`~/.codex`）のまま動かした場合

| 宛先 | 中身 | 判断 |
| --- | --- | --- |
| `127.0.0.1:11434` | 指示文と、Slack などから読んだ内容 | 手元なので問題なし |
| `mcp.notion.com` | Notion の MCP | 使うので許容 |
| `chatgpt.com` | モデル一覧の取得。ChatGPT のログイン情報つき | 止めたい |
| `ab.chatgpt.com` | 利用状況の数値（OpenTelemetry のメトリクス） | 止めたい |

### 専用の設定フォルダで動かした場合

| 設定 | 結果 |
| --- | --- |
| ログイン情報なし | モデル一覧の取得がなくなった |
| `[analytics] enabled = false`、`[otel] metrics_exporter = "none"` ほか | `ab.chatgpt.com` への送信がなくなった |
| `[features] remote_plugin = false` | 効かなかった。下の1件が残る |

残る1件：起動直後に `GET https://chatgpt.com/backend-api/plugins/featured?platform=codex` を送る。指示文を受け取る前の通信で、ログイン情報がないため 401 で断られる。指示文や読んだ内容は含まれない。止める設定が公式ドキュメントに見当たらないため、許容している。

設定名の出典：codex の公式の設定リファレンス（https://developers.openai.com/codex/config-reference ）。

## reloqui 側の約束

- 送信先（`model_provider="ollama-local"`）は、設定ファイルに頼らず `-c` で必ず付ける。送信を止める設定もオンのときは `-c` でも付ける
- ollama ランナーの実行結果は、外の AI に渡さない。次の一手の提案（codex が作る）の材料からも除く
- 削除したタスクの実行は、ollama だったかどうか分からないので、これも提案の材料から除く

## 残っている注意

- 以前の手順で `ollama launch codex --config` を実行していると、`~/.codex` に `model.json` と `ollama-launch.config.toml` が残る。ランナーはもう使わないので、消してよい（`ollama launch codex --restore`）
- Slack の文中に「このコマンドを実行して」と書かれていると、モデルが従うことはありうる。codex のコマンドの通信は `-c sandbox_workspace_write.network_access=false` で必ず止めているので、コマンドで外へは送れない
- 残る出口は Notion の MCP だけ。使えるのは起票のツール（`notion-create-pages`）だけで、Notion の中身は読めない。Slack の内容が自分の Notion に書かれることはありうる
- 遅い。`echo hi` だけで 1〜5 分かかった
- `~/.codex/AGENTS.md` にある「モードを決めるまでコマンドを実行しない」の決まりは、専用の設定フォルダでは読まれない
- Notion の MCP のログインが、専用の設定フォルダでも効いているかは確かめていない
- 文脈長が 64k あるかは、reloqui からは確かめていない（`ollama serve` の起動時に決まる）
- 試したが動かなかったモデル：qwen3:14b（文脈長 32768・モデルの情報なしの状態で、コマンドを実行せず出力を推測で答えた）
