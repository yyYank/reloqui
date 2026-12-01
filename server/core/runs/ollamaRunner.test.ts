import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createOllamaRunner } from "./ollamaRunner";

describe("createOllamaRunner", () => {
  let dataDir: string;

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), "reloqui-"));
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  // タスクの設定から、実行のたびに data/codex-ollama/<タスクID>/ に設定一式を書き、そこを CODEX_HOME にして動かすことを検証する
  it("タスクの設定を data に書き出し、そのフォルダを CODEX_HOME にして codex を動かす", async () => {
    const calls: { args: string[]; input: string; env?: Record<string, string> }[] = [];
    const runner = createOllamaRunner(dataDir, async (_command, args, input, options) => {
      calls.push({ args, input, env: options.env });
      return { stdout: "投稿しました\nRELOQUI_STATUS: done" };
    });
    const task = {
      id: "t1",
      title: "Slack",
      prompt: "Slackに投稿して",
      agent: "ollama" as const,
      ollama: { model: "qwen3:14b", baseUrl: "http://localhost:11434", mcpServers: [], blockOutbound: true },
    };

    const result = await runner.run(task.prompt, { cwd: "/work" }, task);

    const home = join(dataDir, "codex-ollama", "t1");
    expect(result.outcome).toBe("done");
    expect(calls).toHaveLength(1);
    expect(calls[0].env).toEqual({ CODEX_HOME: home });
    expect(calls[0].input).toContain("Slackに投稿して");
    expect(calls[0].input).toContain("RELOQUI_STATUS");
    expect(calls[0].args).toContain("analytics.enabled=false");
    expect(await readFile(join(home, "config.toml"), "utf8")).toContain('model = "qwen3:14b"');
    expect(JSON.parse(await readFile(join(home, "model.json"), "utf8")).models[0].slug).toBe("qwen3:14b");
  });

  // 設定を持たないタスク（設定を足す前に登録したもの）は既定値で動かすことを検証する
  it("設定のないタスクは既定値で動かす", async () => {
    const runner = createOllamaRunner(dataDir, async () => ({ stdout: "" }));

    await runner.run("確認して", { cwd: "/work" }, { id: "t2", title: "a", prompt: "確認して", agent: "ollama" });

    const config = await readFile(join(dataDir, "codex-ollama", "t2", "config.toml"), "utf8");
    expect(config).toContain('model = "gpt-oss:20b"');
    expect(config).toContain("[mcp_servers.notion]");
  });
});
