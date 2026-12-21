import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fakeWorktrees } from "./fakeWorktrees";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ExecOptions } from "./exec";
import { LiveOutput } from "./liveOutput";
import { withStatusInstruction } from "./outcome";
import { JsonRunStore } from "./runStore";
import { RunStops } from "./runStops";
import { createAgentRunner, runTask } from "./runTask";
import { FileTaskMemoryStore, withMemory } from "../schedules/taskMemory";

describe("runTask", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // スケジュールに保存した環境変数が、CLI を動かすときの環境変数としてエージェントに渡ることを検証する
  it("スケジュールの環境変数をエージェントに渡す", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const received: ExecOptions[] = [];
    const agent = async (_prompt: string, options: ExecOptions) => {
      received.push(options);
      return "完了";
    };

    await runTask(
      { id: "task-1", title: "同期", prompt: "同期して", cwd: "/work", variables: { LANG: "ja_JP.UTF-8" } },
      { runStore, runner: createAgentRunner({ ask: agent }) },
    );

    expect(received).toEqual([{ cwd: "/work", env: { LANG: "ja_JP.UTF-8" } }]);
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

  // 実行中に止めると、止める合図がエージェントに届き、失敗として理由が残ること、終わったあとは止められないことを検証する
  it("実行中に止めると失敗として残る", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const runStops = new RunStops();
    let stopped: boolean | undefined;
    const agent = async (_prompt: string, options: ExecOptions) => {
      stopped = runStops.stop((await runStore.list())[0].id);
      if (options.signal?.aborted) {
        throw new Error("人が停止しました");
      }
      return "止まらずに終わった";
    };

    const run = await runTask(
      { id: "task-1", title: "同期", prompt: "同期して" },
      { runStore, runner: createAgentRunner({ ask: agent }), runStops, logError: () => {} },
    );

    expect(stopped).toBe(true);
    expect(await runStore.get(run.id)).toMatchObject({ status: "failed", error: "人が停止しました" });
    expect(runStops.stop(run.id)).toBe(false);
  });

  // 実行中は途中の出力をその実行のものとしてメモリに持ち、成功しても失敗しても、終わると消し、記録には残さないことを検証する
  it.each([
    ["成功", false],
    ["失敗", true],
  ])("途中の出力を実行中だけ持つ（%s）", async (_name, fails) => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const liveOutput = new LiveOutput();
    let during: string | undefined;
    const agent = async (prompt: string, options: ExecOptions) => {
      options.onOutput?.(`PR を読んでいます\n${prompt}\n`);
      const [running] = await runStore.list();
      during = liveOutput.last(running.id)?.line;
      if (fails) {
        throw new Error("CLIが異常終了した");
      }
      return "結果";
    };

    const run = await runTask(
      { id: "task-1", title: "朝の棚卸し", prompt: "p" },
      { runStore, runner: createAgentRunner({ ask: agent }), liveOutput, logError: () => {} },
    );

    expect(during).toBe("PR を読んでいます");
    expect(liveOutput.last(run.id)).toBeUndefined();
    expect(JSON.stringify(await runStore.list())).not.toContain("PR を読んでいます");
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
    const memoryStore = {
      read: async (taskId: string) => (taskId === "task-1" ? "報告は 3 行以内で書く" : undefined),
      write: async () => {},
      changes: async () => [],
      undo: async () => false,
    };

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
    const memoryStore = {
      read: async () => "報告は 3 行以内で書く",
      write: async () => {},
      changes: async () => [],
      undo: async () => false,
    };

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
      write: async () => {},
      changes: async () => [],
      undo: async () => false,
    };
    const logs: string[] = [];

    const run = await runTask(
      { id: "task-1", title: "朝の棚卸し", prompt: "IssueとPRを確認して" },
      { runStore, runner, memoryStore, logError: (message) => logs.push(message) },
    );

    expect(await runStore.get(run.id)).toMatchObject({ status: "failed", error: "EACCES: 記憶を読めません" });
    expect(logs).toHaveLength(1);
  });

  // 目印で囲んだ記憶を出力した実行では、記憶を置き換え、本文から記憶を除いて記録することを検証する
  it("出力の記憶でタスクの記憶を置き換える", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const memoryStore = new FileTaskMemoryStore(join(dir, "memory"));
    await memoryStore.write("task-1", "古い記憶", { kind: "human" });
    const runner = {
      run: async () => ({
        output: "見ました\nRELOQUI_MEMORY_BEGIN\n新しい記憶\nRELOQUI_MEMORY_END\nRELOQUI_STATUS: needs-review",
        outcome: "needs-review" as const,
      }),
    };

    const run = await runTask(
      { id: "task-1", title: "朝の棚卸し", prompt: "棚卸しして" },
      { runStore, runner, memoryStore },
    );

    expect(await memoryStore.read("task-1")).toBe("新しい記憶");
    expect((await memoryStore.changes("task-1")).at(-1)).toMatchObject({
      before: "古い記憶",
      after: "新しい記憶",
      by: { kind: "run", runId: run.id },
    });
    expect(await runStore.get(run.id)).toMatchObject({
      status: "succeeded",
      output: "見ました\nRELOQUI_STATUS: needs-review",
      outcome: "needs-review",
      memoryUpdated: true,
    });
  });

  // 目印のない出力では、記憶も本文も変えないことを検証する
  it("記憶を出力しなければ記憶を変えない", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const memoryStore = new FileTaskMemoryStore(join(dir, "memory"));
    await memoryStore.write("task-1", "古い記憶", { kind: "human" });
    const runner = { run: async () => ({ output: "見ました\nRELOQUI_STATUS: done", outcome: "done" as const }) };

    const run = await runTask(
      { id: "task-1", title: "朝の棚卸し", prompt: "棚卸しして" },
      { runStore, runner, memoryStore },
    );

    expect(await memoryStore.read("task-1")).toBe("古い記憶");
    const recorded = await runStore.get(run.id);
    expect(recorded).toMatchObject({ output: "見ました\nRELOQUI_STATUS: done" });
    expect(recorded?.memoryUpdated).toBeUndefined();
  });

  // 失敗した実行では、記憶を変えないことを検証する
  it("失敗した実行では記憶を変えない", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const memoryStore = new FileTaskMemoryStore(join(dir, "memory"));
    await memoryStore.write("task-1", "古い記憶", { kind: "human" });
    const runner = {
      run: async (): Promise<{ output: string; outcome: "done" }> => {
        throw new Error("CLIが異常終了した");
      },
    };

    await runTask(
      { id: "task-1", title: "朝の棚卸し", prompt: "棚卸しして" },
      { runStore, runner, memoryStore, logError: () => {} },
    );

    expect(await memoryStore.read("task-1")).toBe("古い記憶");
  });

  // command のタスクは AI を介さないので、出力に目印があっても記憶を変えないことを検証する
  it("commandのタスクでは出力から記憶を変えない", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const memoryStore = new FileTaskMemoryStore(join(dir, "memory"));
    const output = "RELOQUI_MEMORY_BEGIN\n記憶\nRELOQUI_MEMORY_END";
    const runner = { run: async () => ({ output, outcome: "done" as const }) };

    const run = await runTask(
      { id: "task-1", title: "表示", prompt: "cat notes.txt", agent: "command" },
      { runStore, runner, memoryStore },
    );

    expect(await memoryStore.read("task-1")).toBeUndefined();
    expect(await runStore.get(run.id)).toMatchObject({ output });
  });

  // worktree で動かすタスクは、作業フォルダから実行ごとの worktree を作り、その中でエージェントを動かし、ブランチと場所を記録に残すことを検証する
  it("worktree で動かすタスクは作った worktree で動き、記録にブランチと場所が残る", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const created: unknown[] = [];
    const worktrees = fakeWorktrees({
      create: async (repoDir: string, runId: string) => {
        created.push({ repoDir, runId });
        return { path: `/wt/${runId}`, branch: `reloqui/${runId}` };
      },
    });
    const cwds: (string | undefined)[] = [];
    const runner = createAgentRunner({
      ask: async (_prompt: string, options: ExecOptions) => {
        cwds.push(options.cwd);
        return "直しました";
      },
    });

    const run = await runTask(
      { id: "task-1", title: "依存の更新", prompt: "更新して", cwd: "/repo", worktree: true },
      { runStore, runner, worktrees },
    );

    expect(created).toEqual([{ repoDir: "/repo", runId: run.id }]);
    expect(cwds).toEqual([`/wt/${run.id}`]);
    expect(await runStore.get(run.id)).toMatchObject({
      status: "succeeded",
      worktree: { path: `/wt/${run.id}`, branch: `reloqui/${run.id}` },
    });
  });

  // worktree を作れなかったときは、エージェントを動かさずに実行を失敗にし、ログにも出すことを検証する
  it("worktree を作れなければ実行が失敗になりログに出る", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const worktrees = fakeWorktrees({
      create: async (): Promise<never> => {
        throw new Error("作業フォルダが git リポジトリではありません");
      },
    });
    let asked = false;
    const runner = createAgentRunner({
      ask: async () => {
        asked = true;
        return "";
      },
    });
    const logs: string[] = [];

    const run = await runTask(
      { id: "task-1", title: "依存の更新", prompt: "更新して", cwd: "/repo", worktree: true },
      { runStore, runner, worktrees, logError: (message) => logs.push(message) },
    );

    expect(asked).toBe(false);
    expect(await runStore.get(run.id)).toMatchObject({
      status: "failed",
      error: "作業フォルダが git リポジトリではありません",
    });
    expect(logs).toHaveLength(1);
  });

  // 続きを頼むときに前の実行の worktree を渡すと、新しく作らずにその worktree で動き、記録にも残ることを検証する
  it("前の実行の worktree を渡すと新しく作らずにそこで動く", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    let created = false;
    const worktrees = fakeWorktrees({
      create: async () => {
        created = true;
        return { path: "/wt/new", branch: "reloqui/new" };
      },
    });
    const cwds: (string | undefined)[] = [];
    const runner = createAgentRunner({
      ask: async (_prompt: string, options: ExecOptions) => {
        cwds.push(options.cwd);
        return "続けました";
      },
    });
    const previous = { path: "/wt/prev", branch: "reloqui/prev" };

    const run = await runTask(
      { id: "task-1", title: "依存の更新", prompt: "更新して", cwd: "/repo", worktree: true },
      { runStore, runner, worktrees, reuseWorktree: previous },
    );

    expect(created).toBe(false);
    expect(cwds).toEqual(["/wt/prev"]);
    expect(await runStore.get(run.id)).toMatchObject({ worktree: previous });
  });

  // 変更が何も残らなかった実行の worktree は、終わった直後に片付け、片付けた時刻を記録に残すことを検証する
  it("変更がなかった実行の worktree は終わった直後に片付ける", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const removed: string[] = [];
    const worktrees = fakeWorktrees({ remove: async (worktree) => void removed.push(worktree.path) });

    const run = await runTask(
      { id: "task-1", title: "確認", prompt: "確認して", cwd: "/repo", worktree: true },
      { runStore, runner: createAgentRunner({ ask: async () => "変更はありません" }), worktrees },
    );

    expect(removed).toEqual([`/wt/${run.id}`]);
    expect(await runStore.get(run.id)).toMatchObject({ status: "succeeded", worktreeRemovedAt: expect.any(String) });
  });

  // 受け取っていない変更が残った worktree は、自動では片付けないことを検証する
  it("変更が残った worktree は片付けない", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const removed: string[] = [];
    const worktrees = fakeWorktrees({
      pending: async () => ({ uncommitted: [], commits: ["abc1234 依存を更新"] }),
      remove: async (worktree) => void removed.push(worktree.path),
    });

    const run = await runTask(
      { id: "task-1", title: "更新", prompt: "更新して", cwd: "/repo", worktree: true },
      { runStore, runner: createAgentRunner({ ask: async () => "更新しました" }), worktrees },
    );

    expect(removed).toEqual([]);
    expect((await runStore.get(run.id))?.worktreeRemovedAt).toBeUndefined();
  });

  // 片付けに失敗しても、実行の結果は成功のままで、ログに理由が出ることを検証する
  it("片付けに失敗しても実行の結果は変わらずログに出る", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const worktrees = fakeWorktrees({
      remove: async () => {
        throw new Error("worktree を消せません");
      },
    });
    const logs: string[] = [];

    const run = await runTask(
      { id: "task-1", title: "確認", prompt: "確認して", cwd: "/repo", worktree: true },
      {
        runStore,
        runner: createAgentRunner({ ask: async () => "変更はありません" }),
        worktrees,
        logError: (message) => logs.push(message),
      },
    );

    expect(await runStore.get(run.id)).toMatchObject({ status: "succeeded", output: "変更はありません" });
    expect(logs).toEqual([expect.stringContaining("worktree を消せません")]);
  });

  // 前の実行の worktree で続きを頼むときは、片付け済みでもブランチから作り直してから動かすことを検証する
  it("前の実行の worktree は作り直してから使う", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const steps: string[] = [];
    const worktrees = fakeWorktrees({
      restore: async (worktree) => void steps.push(`restore ${worktree.path}`),
      pending: async () => ({ uncommitted: [" M a.txt"], commits: [] }),
    });
    const runner = createAgentRunner({
      ask: async () => {
        steps.push("ask");
        return "続けました";
      },
    });

    await runTask(
      { id: "task-1", title: "更新", prompt: "更新して", cwd: "/repo", worktree: true },
      { runStore, runner, worktrees, reuseWorktree: { path: "/wt/prev", branch: "reloqui/prev", repoDir: "/repo" } },
    );

    expect(steps).toEqual(["restore /wt/prev", "ask"]);
  });
});
