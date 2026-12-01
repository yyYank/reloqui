#!/bin/sh
# ollama ランナー用の codex の設定フォルダを作る。事情は docs/ollama-runner.md を読むこと
#
# 使い方: scripts/setup-codex-ollama.sh [モデル名]
#   モデル名の既定は gpt-oss:20b
#   作る場所は RELOQUI_CODEX_HOME で変えられる（既定は ~/.reloqui/codex-ollama）
set -eu

model="${1:-gpt-oss:20b}"
dir="${RELOQUI_CODEX_HOME:-$HOME/.reloqui/codex-ollama}"

# 手で直した設定を消さないよう、すでにあるときは何もしない
if [ -e "$dir/config.toml" ]; then
  echo "すでにあります: $dir/config.toml" >&2
  echo "作り直すときは、そのファイルを消してから実行してください" >&2
  exit 1
fi

if ! command -v ollama >/dev/null 2>&1; then
  echo "ollama が見つかりません" >&2
  exit 1
fi
if ! ollama show "$model" >/dev/null 2>&1; then
  echo "モデル $model が見つかりません。ollama serve を起動し、ollama pull $model を実行してください" >&2
  exit 1
fi

mkdir -p "$dir"

# codex はモデルの情報（使える道具や文脈長）がないと、ありもしない道具を呼んで失敗する。
# 中身は ollama launch codex --config が gpt-oss:20b 用に作ったものと同じ
cat >"$dir/model.json" <<EOF
{
  "models": [
    {
      "base_instructions": "",
      "context_window": 131072,
      "default_reasoning_level": "medium",
      "default_verbosity": "low",
      "display_name": "$model",
      "experimental_supported_tools": [],
      "input_modalities": ["text"],
      "priority": 0,
      "shell_type": "default",
      "slug": "$model",
      "support_verbosity": true,
      "supported_in_api": true,
      "supported_reasoning_levels": [
        { "description": "Fast responses with lighter thinking", "effort": "low" },
        { "description": "Balances speed and thinking depth for everyday tasks", "effort": "medium" },
        { "description": "Greater thinking depth for complex tasks", "effort": "high" }
      ],
      "supports_parallel_tool_calls": false,
      "supports_reasoning_summaries": false,
      "truncation_policy": { "limit": 10000, "mode": "bytes" },
      "visibility": "list"
    }
  ]
}
EOF

cat >"$dir/config.toml" <<EOF
# reloqui の ollama ランナー用。事情は docs/ollama-runner.md を読むこと

# 考える役を手元の ollama のモデルにする
model = "$model"
model_provider = "ollama-local"
model_catalog_json = "$dir/model.json"

# web 検索は ollama のサーバーで動くので止める
web_search = "disabled"

# 更新の確認で外へ通信しない
check_for_update_on_startup = false

[model_providers.ollama-local]
name = "Ollama"
base_url = "http://127.0.0.1:11434/v1/"
wire_api = "responses"

# 利用状況の数値を chatgpt.com へ送らない
[analytics]
enabled = false

[feedback]
enabled = false

[otel]
exporter = "none"
trace_exporter = "none"
metrics_exporter = "none"

# chatgpt.com のプラグインやアプリ連携を使わない
[features]
remote_plugin = false
apps = false

# Notion は使う（Notion へは送られる）
[mcp_servers.notion]
url = "https://mcp.notion.com/mcp"
EOF

echo "作りました: $dir"
echo "ChatGPT のログイン情報（auth.json）は、このフォルダに置かないでください"
