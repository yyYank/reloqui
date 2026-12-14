import { describe, expect, it } from "vitest";
import { defaultOllamaSettings } from "../../schedules/ollamaSettings";
import { renderCodexConfig, renderModelCatalog } from "./codexOllamaConfig";

describe("renderCodexConfig", () => {
  // 既定の設定から、手元の ollama に送り、ollama 以外への送信を止め、Notion の MCP を起票のツールだけで使う config.toml を作ることを検証する
  it("既定の設定から config.toml を作る", () => {
    expect(renderCodexConfig(defaultOllamaSettings, "/data/codex-ollama/t1/model.json")).toBe(
      `# reloqui が実行のたびに作る。手で直しても次の実行で上書きされる。事情は docs/ollama-runner.md
model = "gpt-oss:20b"
model_provider = "ollama-local"
model_catalog_json = "/data/codex-ollama/t1/model.json"
web_search = "disabled"
check_for_update_on_startup = false

[model_providers.ollama-local]
name = "Ollama"
base_url = "http://127.0.0.1:11434/v1/"
wire_api = "responses"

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

[mcp_servers.notion]
url = "https://mcp.notion.com/mcp"
enabled_tools = ["notion-create-pages"]
`,
    );
  });

  // 使ってよいツールの一覧がない MCP サーバーには、enabled_tools を書かないことを検証する
  it("ツールの一覧がない MCP サーバーには enabled_tools を書かない", () => {
    const config = renderCodexConfig(
      { ...defaultOllamaSettings, mcpServers: [{ name: "other", url: "https://a.example/mcp" }] },
      "/m.json",
    );
    expect(config).toContain('[mcp_servers.other]\nurl = "https://a.example/mcp"\n');
    expect(config).not.toContain("enabled_tools");
  });

  // 送信を止める設定をオフにしたときは、止める設定を書かないことを検証する
  it("送信を止める設定がオフなら止める設定を書かない", () => {
    const config = renderCodexConfig(
      { model: "qwen3:14b", baseUrl: "http://localhost:11500/", mcpServers: [], blockOutbound: false },
      "/m.json",
    );
    expect(config).toBe(
      `# reloqui が実行のたびに作る。手で直しても次の実行で上書きされる。事情は docs/ollama-runner.md
model = "qwen3:14b"
model_provider = "ollama-local"
model_catalog_json = "/m.json"

[model_providers.ollama-local]
name = "Ollama"
base_url = "http://localhost:11500/v1/"
wire_api = "responses"
`,
    );
  });
});

describe("renderModelCatalog", () => {
  // codex が道具を正しく呼べるよう、モデルの情報（文脈長・道具の形）を作ることを検証する
  it("モデル名を入れたモデルの情報を作る", () => {
    const catalog = JSON.parse(renderModelCatalog("qwen3:14b"));
    expect(catalog.models).toHaveLength(1);
    expect(catalog.models[0]).toMatchObject({
      slug: "qwen3:14b",
      display_name: "qwen3:14b",
      context_window: 131072,
      shell_type: "default",
    });
  });
});
