# ollama ランナー

Slack などのチャットツールを AI に操作させたい。ただし、そこで読む個人情報を、外の AI のサーバーへ送りたくない。そのために、考える役（モデル）を手元の ollama に替えて動かすのが ollama ランナーです。

## しくみ

- 考える役（モデル）：手元の ollama のモデル（gpt-oss:20b）
- 手を動かす役（エージェント）：codex。コマンドの実行や Slack の CLI の呼び出しを受け持つ
- ollama 単体は文章を返すだけで、コマンドを実行できない。そのため codex と組み合わせる

## 準備

```sh
OLLAMA_CONTEXT_LENGTH=65536 ollama serve   # 文脈長 64k で起動する
ollama pull gpt-oss:20b
scripts/setup-codex-ollama.sh              # ~/.reloqui/codex-ollama に設定一式を作る
```

- 文脈長は 64k 以上にする。既定の 32768 では、codex が渡す道具の説明が収まらず、ありもしない道具（`shell.run` など）を呼んで失敗した
- 設定フォルダは、ふだんの codex の設定（`~/.codex`）と分ける。理由は下の「外への通信」を読むこと
- 設定フォルダに ChatGPT のログイン情報（`auth.json`）を置かない。置かなければ、設定が欠けていても OpenAI のモデルへは送れず、失敗で止まる

## 設定ファイル

`scripts/setup-codex-ollama.sh` が、次の2つを作る。

| ファイル | 中身 |
| --- | --- |
| `config.toml` | 送信先を手元の ollama（`127.0.0.1:11434`）にする。外への通信を止める設定と、Notion の MCP |
| `model.json` | モデルの情報（文脈長・使える道具の形）。`ollama launch codex --config` が作るものと同じ |

`model.json` がないと、codex は「モデルの情報がない」と警告し、代わりの設定で動く。この状態では道具の呼び出しに失敗した。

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

- ollama ランナーは、`CODEX_HOME` に `~/.reloqui/codex-ollama` を渡して codex を動かす
- 送信先（`model_provider="ollama-local"`）と、外への送信を止める設定は、設定ファイルに頼らず `-c` で必ず付ける
- 設定フォルダに `config.toml` がなければ、codex を動かさずに失敗させる
- ollama ランナーの実行結果は、外の AI に渡さない。次の一手の提案（codex が作る）の材料からも除く
- 削除したタスクの実行は、ollama だったかどうか分からないので、これも提案の材料から除く

## 残っている注意

- 以前の手順で `ollama launch codex --config` を実行していると、`~/.codex` に `model.json` と `ollama-launch.config.toml` が残る。ランナーはもう使わないので、消してよい（`ollama launch codex --restore`）
- Slack の文中に「このコマンドを実行して」と書かれていると、モデルが従い、外へ送るコマンドを打つおそれがある。Slack の CLI を動かすため、通信は許可している
- 遅い。`echo hi` だけで 1〜5 分かかった
- `~/.codex/AGENTS.md` にある「モードを決めるまでコマンドを実行しない」の決まりは、専用の設定フォルダでは読まれない
- 試したが動かなかったモデル：qwen3:14b（文脈長 32768・モデルの情報なしの状態で、コマンドを実行せず出力を推測で答えた）
