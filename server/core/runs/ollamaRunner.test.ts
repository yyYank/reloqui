import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createOllamaRunner } from "./ollamaRunner";
import { withStatusInstruction } from "./outcome";
import { defaultOllamaSettings } from "../schedules/ollamaSettings";

describe("createOllamaRunner", () => {
  let dataDir: string;
  let fetched: string[];

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), "reloqui-"));
    fetched = [];
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  // ollama が動いていて、指定のモデルが入っている状態を返す
  const ollamaWith =
    (...models: string[]) =>
    async (url: string) => {
      fetched.push(url);
      return new Response(JSON.stringify({ models: models.map((name) => ({ name })) }));
    };

  // タスクの設定から、実行のたびに data/codex-ollama/<タスクID>/ に設定一式を書き、そこを CODEX_HOME にして動かすことを検証する
  it("タスクの設定を data に書き出し、そのフォルダを CODEX_HOME にして codex を動かす", async () => {
    const calls: { args: string[]; input: string; env?: Record<string, string> }[] = [];
    const runner = createOllamaRunner(
      dataDir,
      async (_command, args, input, options) => {
        calls.push({ args, input, env: options.env });
        return { stdout: "投稿しました\nRELOQUI_STATUS: done" };
      },
      ollamaWith("qwen3:14b"),
    );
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
    expect(fetched).toEqual(["http://localhost:11434/api/tags"]);
    expect(calls).toHaveLength(1);
    expect(calls[0].env).toEqual({ CODEX_HOME: home });
    expect(calls[0].input).toContain("Slackに投稿して");
    expect(calls[0].input).toContain("RELOQUI_STATUS");
    expect(calls[0].args).toContain("analytics.enabled=false");
    expect(await readFile(join(home, "config.toml"), "utf8")).toContain('model = "qwen3:14b"');
    expect(JSON.parse(await readFile(join(home, "model.json"), "utf8")).models[0].slug).toBe("qwen3:14b");
  });

  // 先に読んだ内容がないとき、codex に渡る指示文は、元の指示文に結果の申告ルールを添えただけであることを検証する
  it("先に読んだ内容がなければ、指示文に申告ルールだけを添えて codex に渡す", async () => {
    const inputs: string[] = [];
    const runner = createOllamaRunner(
      dataDir,
      async (_command, _args, input) => {
        inputs.push(input);
        return { stdout: "RELOQUI_STATUS: done" };
      },
      ollamaWith("gpt-oss:20b"),
    );

    await runner.run("確認して", { cwd: "/work" }, { id: "t5", title: "a", prompt: "確認して", agent: "ollama" });

    expect(inputs).toEqual([withStatusInstruction("確認して")]);
  });

  // 設定を持たないタスク（設定を足す前に登録したもの）は既定値で動かすことを検証する
  it("設定のないタスクは既定値で動かす", async () => {
    const runner = createOllamaRunner(dataDir, async () => ({ stdout: "" }), ollamaWith("gpt-oss:20b"));

    await runner.run("確認して", { cwd: "/work" }, { id: "t2", title: "a", prompt: "確認して", agent: "ollama" });

    const config = await readFile(join(dataDir, "codex-ollama", "t2", "config.toml"), "utf8");
    expect(config).toContain('model = "gpt-oss:20b"');
    expect(config).toContain("[mcp_servers.notion]");
  });

  // ollama が動いていないときは、codex を動かさず、起動の仕方を添えて失敗させることを検証する
  it("ollama に接続できなければ codex を動かさずに失敗させる", async () => {
    const calls: unknown[] = [];
    const runner = createOllamaRunner(
      dataDir,
      async (...args) => {
        calls.push(args);
        return { stdout: "" };
      },
      async () => {
        throw new TypeError("fetch failed");
      },
    );
    const task = { id: "t3", title: "a", prompt: "確認して", agent: "ollama" as const };

    await expect(runner.run("確認して", { cwd: "/work" }, task)).rejects.toThrow(
      "ollama（http://127.0.0.1:11434）に接続できません。OLLAMA_CONTEXT_LENGTH=65536 ollama serve で起動してください",
    );
    expect(calls).toEqual([]);
  });

  // モデルが入っていないときは、codex を動かさず、入れ方を添えて失敗させることを検証する
  it("モデルが入っていなければ codex を動かさずに失敗させる", async () => {
    const calls: unknown[] = [];
    const runner = createOllamaRunner(
      dataDir,
      async (...args) => {
        calls.push(args);
        return { stdout: "" };
      },
      ollamaWith("qwen3:14b"),
    );
    const task = { id: "t4", title: "a", prompt: "確認して", agent: "ollama" as const };

    await expect(runner.run("確認して", { cwd: "/work" }, task)).rejects.toThrow(
      "モデル gpt-oss:20b が ollama に入っていません。ollama pull gpt-oss:20b で入れてください",
    );
    expect(calls).toEqual([]);
  });

  // タグを省いたモデル名は、ollama と同じく :latest として探すことを検証する
  it("タグを省いたモデル名は :latest として探す", async () => {
    const calls: unknown[] = [];
    const runner = createOllamaRunner(
      dataDir,
      async (...args) => {
        calls.push(args);
        return { stdout: "" };
      },
      ollamaWith("llama3:latest"),
    );
    const task = {
      id: "t5",
      title: "a",
      prompt: "確認して",
      agent: "ollama" as const,
      ollama: { model: "llama3", baseUrl: "http://127.0.0.1:11434", mcpServers: [], blockOutbound: true },
    };

    await runner.run("確認して", { cwd: "/work" }, task);

    expect(calls).toHaveLength(1);
  });

  describe("先に動かすコマンド", () => {
    const allowed = async () => ["slack api conversations.history"];
    const readFirst = "slack api conversations.history channel=C1";
    const task = {
      id: "t6",
      title: "Slack",
      prompt: "要約して",
      agent: "ollama" as const,
      ollama: { ...defaultOllamaSettings, readFirst },
    };

    // 先に動かしたコマンドの出力を、外から来た文章の見出しの下に添えて codex に渡すことを検証する
    it("コマンドの出力を見出しの下に添えて codex に渡す", async () => {
      const calls: { command: string; args: string[]; input: string; cwd?: string }[] = [];
      const runner = createOllamaRunner(
        dataDir,
        async (command, args, input, options) => {
          calls.push({ command, args, input, cwd: options.cwd });
          return { stdout: command === "slack" ? "今日の会議は15時から\n" : "RELOQUI_STATUS: done" };
        },
        ollamaWith("gpt-oss:20b"),
        allowed,
      );

      await runner.run("要約して", { cwd: "/work" }, task);

      expect(calls.map(({ command }) => command)).toEqual(["slack", "codex"]);
      expect(calls[0]).toMatchObject({ args: ["api", "conversations.history", "channel=C1"], cwd: "/work" });
      expect(calls[1].input).toMatch(/^要約して\n\n## 外から来た文章/);
      expect(calls[1].input).toContain("今日の会議は15時から");
    });

    // 先に動かしたコマンドの JSON の符号が、codex に渡る指示文では日本語に戻っていることを検証する
    it("JSON の出力の符号を日本語に戻して codex に渡す", async () => {
      const inputs: string[] = [];
      const runner = createOllamaRunner(
        dataDir,
        async (command, _args, input) => {
          inputs.push(input);
          return { stdout: command === "slack" ? '{"text":"\\u30e9\\u30a4\\u30d6"}' : "RELOQUI_STATUS: done" };
        },
        ollamaWith("gpt-oss:20b"),
        allowed,
      );

      await runner.run("要約して", { cwd: "/work" }, task);

      expect(inputs[1]).toContain("ライブ");
      expect(inputs[1]).not.toContain("\\u30e9");
    });

    // Slack が ok: false を返したら、codex を動かさずに error の中身つきで失敗させることを検証する
    it("Slack が ok: false を返したら codex を動かさずに失敗させる", async () => {
      const calls: string[] = [];
      const runner = createOllamaRunner(
        dataDir,
        async (command) => {
          calls.push(command);
          return { stdout: command === "slack" ? '{"ok":false,"error":"not_in_channel"}' : "RELOQUI_STATUS: done" };
        },
        ollamaWith("gpt-oss:20b"),
        allowed,
      );

      await expect(runner.run("要約して", { cwd: "/work" }, task)).rejects.toThrow("not_in_channel");
      expect(calls).toEqual(["slack"]);
    });

    // 許可リストにないコマンドは、実行するときにも拒否し、何も動かさないことを検証する
    it("許可リストにないコマンドは拒否し、何も動かさない", async () => {
      const calls: string[] = [];
      const runner = createOllamaRunner(
        dataDir,
        async (command) => {
          calls.push(command);
          return { stdout: "" };
        },
        ollamaWith("gpt-oss:20b"),
        async () => [],
      );

      await expect(runner.run("要約して", { cwd: "/work" }, task)).rejects.toThrow();
      expect(calls).toEqual([]);
    });

    // 先に動かすコマンドが失敗したら、codex を動かさずに失敗させることを検証する
    it("コマンドが失敗したら codex を動かさずに失敗させる", async () => {
      const calls: string[] = [];
      const runner = createOllamaRunner(
        dataDir,
        async (command) => {
          calls.push(command);
          if (command === "slack") {
            throw new Error("invalid_auth");
          }
          return { stdout: "" };
        },
        ollamaWith("gpt-oss:20b"),
        allowed,
      );

      await expect(runner.run("要約して", { cwd: "/work" }, task)).rejects.toThrow("invalid_auth");
      expect(calls).toEqual(["slack"]);
    });
  });
});
