import type { OllamaSettings } from "../../schedules/ollamaSettings";

// ollama ランナーが codex に渡す設定一式を作る。事情は docs/ollama-runner.md
// 値は parseOllamaSettings で設定ファイルを壊す文字を弾いてある。文字列は JSON の書き方で引用する（TOML の基本文字列と同じ）
const quote = (value: string) => JSON.stringify(value);

// ollama 以外への送信を止める設定。TOML では表（[...]）より前に書いた項目だけがトップレベルになるので、分けて持つ
const blockOutboundTopLevel = ['web_search = "disabled"', "check_for_update_on_startup = false"];
const blockOutboundTables = `
[analytics]
enabled = false

[feedback]
enabled = false

[otel]
exporter = "none"
trace_exporter = "none"
metrics_exporter = "none"

[features]
remote_plugin = false
apps = false
`;

export function renderCodexConfig(settings: OllamaSettings, modelCatalogPath: string): string {
  const topLevel = [
    `model = ${quote(settings.model)}`,
    'model_provider = "ollama-local"',
    `model_catalog_json = ${quote(modelCatalogPath)}`,
    ...(settings.blockOutbound ? blockOutboundTopLevel : []),
  ];
  const provider = `
[model_providers.ollama-local]
name = "Ollama"
base_url = ${quote(`${settings.baseUrl.replace(/\/+$/, "")}/v1/`)}
wire_api = "responses"
`;
  // enabled_tools は codex に使わせてよいツールの一覧。持たないサーバーは絞らない
  const mcpServers = settings.mcpServers.map(({ name, url, enabledTools }) => {
    const tools = enabledTools ? `enabled_tools = [${enabledTools.map(quote).join(", ")}]\n` : "";
    return `\n[mcp_servers.${name}]\nurl = ${quote(url)}\n${tools}`;
  });
  return [
    "# reloqui が実行のたびに作る。手で直しても次の実行で上書きされる。事情は docs/ollama-runner.md\n",
    `${topLevel.join("\n")}\n`,
    provider,
    settings.blockOutbound ? blockOutboundTables : "",
    ...mcpServers,
  ].join("");
}

// codex はモデルの情報（使える道具や文脈長）がないと、ありもしない道具を呼んで失敗する。
// 中身は ollama launch codex --config が gpt-oss:20b 用に作ったものと同じ
export function renderModelCatalog(model: string): string {
  return JSON.stringify(
    {
      models: [
        {
          base_instructions: "",
          context_window: 131072,
          default_reasoning_level: "medium",
          default_verbosity: "low",
          display_name: model,
          experimental_supported_tools: [],
          input_modalities: ["text"],
          priority: 0,
          shell_type: "default",
          slug: model,
          support_verbosity: true,
          supported_in_api: true,
          supported_reasoning_levels: [
            { description: "Fast responses with lighter thinking", effort: "low" },
            { description: "Balances speed and thinking depth for everyday tasks", effort: "medium" },
            { description: "Greater thinking depth for complex tasks", effort: "high" },
          ],
          supports_parallel_tool_calls: false,
          supports_reasoning_summaries: false,
          truncation_policy: { limit: 10000, mode: "bytes" },
          visibility: "list",
        },
      ],
    },
    null,
    2,
  );
}
