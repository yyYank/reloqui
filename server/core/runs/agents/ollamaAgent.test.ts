import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createOllamaAgent, defaultCodexHome } from "./ollamaAgent";

describe("createOllamaAgent", () => {
  let codexHome: string;

  beforeEach(async () => {
    codexHome = await mkdtemp(join(tmpdir(), "reloqui-codex-"));
    await writeFile(join(codexHome, "config.toml"), "");
  });

  afterEach(async () => {
    await rm(codexHome, { recursive: true, force: true });
  });

  // 指示文を外のサーバーへ送らないよう、専用の設定フォルダを CODEX_HOME に渡し、
  // 送信先を手元の ollama に固定して外への送信を止める設定を必ず付けて、codex exec - に stdin で渡すことを検証する
  it("専用の設定フォルダと送信を止める設定で codex exec - に指示文をstdinで渡し標準出力を返す", async () => {
    const calls: unknown[] = [];
    const agent = createOllamaAgent(
      async (command, args, input, options) => {
        calls.push({ command, args, input, options });
        return { stdout: "投稿しました" };
      },
      { codexHome },
    );

    const output = await agent.ask("Slackに投稿して", { cwd: "/work" });

    expect(output).toBe("投稿しました");
    expect(calls).toEqual([
      {
        command: "codex",
        args: [
          "exec",
          "-c",
          'model_provider="ollama-local"',
          "-c",
          'web_search="disabled"',
          "-c",
          "check_for_update_on_startup=false",
          "-c",
          "analytics.enabled=false",
          "-c",
          "feedback.enabled=false",
          "-c",
          'otel.exporter="none"',
          "-c",
          'otel.trace_exporter="none"',
          "-c",
          'otel.metrics_exporter="none"',
          "-c",
          "features.remote_plugin=false",
          "-c",
          "features.apps=false",
          "-s",
          "workspace-write",
          "-c",
          "sandbox_workspace_write.network_access=true",
          "-",
        ],
        input: "Slackに投稿して",
        options: { cwd: "/work", env: { CODEX_HOME: codexHome } },
      },
    ]);
  });

  // 設定フォルダの既定は ~/.reloqui/codex-ollama であることを検証する
  it("設定フォルダの既定は ~/.reloqui/codex-ollama", () => {
    expect(defaultCodexHome).toBe(join(homedir(), ".reloqui", "codex-ollama"));
  });

  // 設定フォルダがないまま動かすと送信先が決まらないので、codex を動かさずに失敗させることを検証する
  it("設定フォルダに config.toml がなければ codex を動かさずにエラーにする", async () => {
    const calls: unknown[] = [];
    const agent = createOllamaAgent(
      async (...args) => {
        calls.push(args);
        return { stdout: "" };
      },
      { codexHome: join(codexHome, "missing") },
    );

    await expect(agent.ask("Slackに投稿して", { cwd: "/work" })).rejects.toThrow("setup-codex-ollama.sh");
    expect(calls).toEqual([]);
  });
});
