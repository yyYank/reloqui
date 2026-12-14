import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withStatusInstruction } from "./outcome";
import { JsonRunStore } from "./runStore";
import { createAgentRunner, runTask } from "./runTask";
import { withMemory } from "../schedules/taskMemory";

describe("runTask", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // タスクの指示文（結果の申告ルールつき）と作業フォルダがエージェントに渡り、成功するとsucceededと出力が記録されることを検証する
  it("エージェントが成功すると実行がsucceededになり出力が残る", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const calls: unknown[] = [];
    const agent = async (prompt: string, options: unknown) => {
      calls.push({ prompt, options });
      return "棚卸し結果";
    };

    const run = await runTask(
      { id: "task-1", title: "朝の棚卸し", prompt: "IssueとPRを確認して", cwd: "/work" },
      { runStore, runner: createAgentRunner({ ask: agent }) },
    );

    expect(calls).toEqual([{ prompt: withStatusInstruction("IssueとPRを確認して"), options: { cwd: "/work" } }]);
    expect(await runStore.get(run.id)).toEqual({
      id: run.id,
      taskId: "task-1",
      status: "succeeded",
      startedAt: expect.any(String),
      finishedAt: expect.any(String),
      output: "棚卸し結果",
      outcome: "needs-review",
    });
  });

  // エージェントが失敗すると実行がfailedになり、エラー内容が残ることを検証する
  it("エージェントが失敗すると実行がfailedになりエラー内容が残る", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const agent = async (): Promise<string> => {
      throw new Error("CLIが異常終了した");
    };

    const run = await runTask(
      { id: "task-1", title: "朝の棚卸し", prompt: "IssueとPRを確認して" },
      { runStore, runner: createAgentRunner({ ask: agent }) },
    );

    expect(await runStore.get(run.id)).toEqual({
      id: run.id,
      taskId: "task-1",
      status: "failed",
      startedAt: expect.any(String),
      finishedAt: expect.any(String),
      error: "CLIが異常終了した",
    });
  });

  // エージェントが失敗すると、タスク名とエラー内容をログに出すことを検証する
  it("エージェントが失敗するとログにエラーを出す", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const agent = async (): Promise<string> => {
      throw new Error("CLIが異常終了した");
    };
    const logs: string[] = [];

    const run = await runTask(
      { id: "task-1", title: "朝の棚卸し", prompt: "IssueとPRを確認して" },
      { runStore, runner: createAgentRunner({ ask: agent }), logError: (message) => logs.push(message) },
    );

    expect(logs).toEqual([`[reloqui] 実行に失敗しました: 朝の棚卸し (run ${run.id})\nCLIが異常終了した`]);
  });

  // 実行方法が判定した結果を、実行の記録に保存することを検証する
  it("実行方法が判定した結果を記録に残す", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const runner = { run: async () => ({ output: "3件を整理しました", outcome: "done" as const }) };

    const run = await runTask({ id: "task-1", title: "フォルダ整理", prompt: "整理する" }, { runStore, runner });

    expect(await runStore.get(run.id)).toMatchObject({
      status: "succeeded",
      output: "3件を整理しました",
      outcome: "done",
    });
  });

  // AI に頼む実行方法は、出力の最後の行の申告から結果を判定することを検証する
  it("AIの実行方法は申告から結果を判定する", async () => {
    const runner = createAgentRunner({ ask: async () => "同期しました\nRELOQUI_STATUS: done" });

    expect(await runner.run("同期して", {})).toEqual({ output: "同期しました\nRELOQUI_STATUS: done", outcome: "done" });
  });

  // 記憶があるタスクでは、記憶の全文を添えた指示文がランナーに渡ることを検証する
  it("記憶があるタスクは記憶を添えた指示文で実行する", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const prompts: string[] = [];
    const runner = {
      run: async (prompt: string) => {
        prompts.push(prompt);
        return { output: "ok", outcome: "done" as const };
      },
    };
    const memoryStore = { read: async (taskId: string) => (taskId === "task-1" ? "報告は 3 行以内で書く" : undefined) };

    await runTask(
      { id: "task-1", title: "朝の棚卸し", prompt: "IssueとPRを確認して" },
      { runStore, runner, memoryStore },
    );

    expect(prompts).toEqual([withMemory("IssueとPRを確認して", "報告は 3 行以内で書く")]);
  });

  // command のタスクは AI を介さないので、記憶があっても実行するコマンドを変えないことを検証する
  it("commandのタスクには記憶を添えない", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const prompts: string[] = [];
    const runner = {
      run: async (prompt: string) => {
        prompts.push(prompt);
        return { output: "ok", outcome: "done" as const };
      },
    };
    const memoryStore = { read: async () => "報告は 3 行以内で書く" };

    await runTask(
      { id: "task-1", title: "同期", prompt: "git pull", agent: "command" },
      { runStore, runner, memoryStore },
    );

    expect(prompts).toEqual(["git pull"]);
  });

  // 記憶を読めないときは、失敗として記録しログに出すことを検証する
  it("記憶を読めないと実行がfailedになる", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const runner = { run: async () => ({ output: "ok", outcome: "done" as const }) };
    const memoryStore = {
      read: async (): Promise<string | undefined> => {
        throw new Error("EACCES: 記憶を読めません");
      },
    };
    const logs: string[] = [];

    const run = await runTask(
      { id: "task-1", title: "朝の棚卸し", prompt: "IssueとPRを確認して" },
      { runStore, runner, memoryStore, logError: (message) => logs.push(message) },
    );

    expect(await runStore.get(run.id)).toMatchObject({ status: "failed", error: "EACCES: 記憶を読めません" });
    expect(logs).toHaveLength(1);
  });
});
