import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fakeWorktrees } from "../runs/fakeWorktrees";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withStatusInstruction } from "../runs/outcome";
import { runDueTasks, TaskScheduler } from "./runDueTasks";
import { JsonRunStore } from "../runs/runStore";
import { createAgentRunner, type Runner } from "../runs/runTask";
import { withMemory } from "./taskMemory";
import { JsonTaskStore } from "./taskStore";

// どのエージェント名で呼ばれても同じ実行方法で動かす
function sameRunners(runner: Runner) {
  return { claude: runner, codex: runner, ollama: runner, command: runner };
}

describe("runDueTasks", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // 予定時刻を過ぎたタスクだけが実行され、同じ日に二重実行されないことを検証する
  it("予定時刻を過ぎたタスクだけを1日1回実行する", async () => {
    const taskStore = new JsonTaskStore(join(dir, "tasks.json"));
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    await taskStore.create({ title: "朝の棚卸し", prompt: "棚卸しして", schedule: "09:00" });
    await taskStore.create({ title: "昼の確認", prompt: "昼の確認をして", schedule: "12:00" });
    await taskStore.create({ title: "手動タスク", prompt: "手動で実行する" });
    const prompts: string[] = [];
    const agent = async (prompt: string) => {
      prompts.push(prompt);
      return "ok";
    };
    const runners = sameRunners(createAgentRunner({ ask: agent }));
    const now = new Date(2026, 10, 27, 9, 30);

    await runDueTasks({ taskStore, runStore, runners }, now);
    await runDueTasks({ taskStore, runStore, runners }, new Date(2026, 10, 27, 9, 31));

    expect(prompts).toEqual([withStatusInstruction("棚卸しして")]);
  });

  // 停止中は動かさず、再開した日の過ぎた予定は飛ばして、次の予定から動かすことを検証する
  it("停止中は動かさず、再開したら次の予定から動かす", async () => {
    const taskStore = new JsonTaskStore(join(dir, "tasks.json"));
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const task = await taskStore.create({ title: "棚卸し", prompt: "棚卸しして", schedule: "09:00" });
    const runners = sameRunners(createAgentRunner({ ask: async () => "ok" }));
    const tickAt = (day: number, hours: number, minutes: number) => {
      const now = new Date(2026, 10, day, hours, minutes);
      return runDueTasks({ taskStore, runStore, runners }, now, () => now);
    };

    await taskStore.pause(task.id);
    await tickAt(27, 9, 30);
    expect(await runStore.list()).toHaveLength(0);

    await taskStore.resume(task.id, new Date(2026, 10, 27, 10, 0));
    await tickAt(27, 10, 1);
    expect(await runStore.list()).toHaveLength(0);

    await tickAt(28, 9, 0);
    expect(await runStore.list()).toHaveLength(1);
  });

  // 予定の時刻より前に再開したら、その日の予定から動かすことを検証する
  it("予定の時刻より前に再開したら、その日に動かす", async () => {
    const taskStore = new JsonTaskStore(join(dir, "tasks.json"));
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const task = await taskStore.create({ title: "棚卸し", prompt: "棚卸しして", schedule: "09:00" });
    const runners = sameRunners(createAgentRunner({ ask: async () => "ok" }));
    await taskStore.pause(task.id);
    await taskStore.resume(task.id, new Date(2026, 10, 27, 8, 0));

    await runDueTasks({ taskStore, runStore, runners }, new Date(2026, 10, 27, 9, 0));

    expect(await runStore.list()).toHaveLength(1);
  });

  // 前の実行を待っているあいだに停止したタスクは、順番が来ても動かさないことを検証する
  it("順番待ちのあいだに停止したタスクは動かさない", async () => {
    const taskStore = new JsonTaskStore(join(dir, "tasks.json"));
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const first = await taskStore.create({ title: "1つ目", prompt: "1", schedule: "09:00" });
    const second = await taskStore.create({ title: "2つ目", prompt: "2", schedule: "09:00" });
    const runners = sameRunners(
      createAgentRunner({
        ask: async () => {
          await taskStore.pause(second.id);
          return "ok";
        },
      }),
    );

    await runDueTasks({ taskStore, runStore, runners }, new Date(2026, 10, 27, 9, 0));

    expect((await runStore.list()).map((run) => run.taskId)).toEqual([first.id]);
  });

  // タスクに指定したエージェントで実行され、未指定ならclaudeになることを検証する
  it("タスクごとに指定したエージェントで実行する", async () => {
    const taskStore = new JsonTaskStore(join(dir, "tasks.json"));
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    await taskStore.create({ title: "Notion同期", prompt: "同期して", schedule: "09:00", agent: "codex" });
    await taskStore.create({ title: "朝の棚卸し", prompt: "棚卸しして", schedule: "09:00" });
    const calls: string[] = [];
    const runners = {
      ...sameRunners(createAgentRunner({ ask: async () => "ok" })),
      claude: createAgentRunner({
        ask: async (prompt: string) => {
          calls.push(`claude:${prompt}`);
          return "ok";
        },
      }),
      codex: createAgentRunner({
        ask: async (prompt: string) => {
          calls.push(`codex:${prompt}`);
          return "ok";
        },
      }),
    };

    await runDueTasks({ taskStore, runStore, runners }, new Date(2026, 10, 27, 9, 30));

    expect(calls).toEqual([
      `codex:${withStatusInstruction("同期して")}`,
      `claude:${withStatusInstruction("棚卸しして")}`,
    ]);
  });

  // 前の実行が終わるのを待ってから始まった実行は、巡回を始めた時刻ではなく、実際に始まった時刻を開始時刻として残すことを検証する
  it("順番待ちした実行の開始時刻は、実際に始まった時刻になる", async () => {
    const taskStore = new JsonTaskStore(join(dir, "tasks.json"));
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    await taskStore.create({ title: "長い仕事", prompt: "a", schedule: "09:00" });
    await taskStore.create({ title: "待つ仕事", prompt: "b", schedule: "09:00" });
    let current = new Date(2026, 10, 27, 9, 0);
    const runner = createAgentRunner({
      ask: async () => {
        current = new Date(current.getTime() + 20 * 60_000);
        return "ok";
      },
    });

    await runDueTasks({ taskStore, runStore, runners: sameRunners(runner) }, current, () => current);

    expect((await runStore.list()).map((run) => run.startedAt)).toEqual([
      new Date(2026, 10, 27, 9, 0).toISOString(),
      new Date(2026, 10, 27, 9, 20).toISOString(),
    ]);
  });

  // 待った時間を画面に出せるように、巡回が始めた実行に予定の時刻を残すことを検証する
  it("巡回が始めた実行に予定の時刻を残す", async () => {
    const taskStore = new JsonTaskStore(join(dir, "tasks.json"));
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    await taskStore.create({ title: "朝の棚卸し", prompt: "p", schedule: "09:00" });

    await runDueTasks(
      { taskStore, runStore, runners: sameRunners(createAgentRunner({ ask: async () => "ok" })) },
      new Date(2026, 10, 27, 9, 30),
    );

    expect((await runStore.list())[0].scheduledAt).toBe(new Date(2026, 10, 27, 9, 0).toISOString());
  });

  // 毎週の定期実行は、指定した曜日以外には実行しないことを検証する
  it("繰り返しの指定に合う日だけ実行する", async () => {
    const taskStore = new JsonTaskStore(join(dir, "tasks.json"));
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    await taskStore.create({
      title: "月曜の確認",
      prompt: "月曜",
      schedule: "09:00",
      repeat: { type: "weekly", weekday: 1 },
    });
    await taskStore.create({
      title: "金曜の確認",
      prompt: "金曜",
      schedule: "09:00",
      repeat: { type: "weekly", weekday: 5 },
    });
    const prompts: string[] = [];
    const agent = async (prompt: string) => {
      prompts.push(prompt);
      return "ok";
    };

    // 2026-11-27 は金曜日
    await runDueTasks(
      {
        taskStore,
        runStore,
        runners: sameRunners(createAgentRunner({ ask: agent })),
      },
      new Date(2026, 10, 27, 9, 30),
    );

    expect(prompts).toEqual([withStatusInstruction("金曜")]);
  });

  // 定期実行でも、タスクの記憶を添えた指示文で実行することを検証する
  it("定期実行に記憶を添える", async () => {
    const taskStore = new JsonTaskStore(join(dir, "tasks.json"));
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    await taskStore.create({ title: "朝の棚卸し", prompt: "棚卸しして", schedule: "09:00" });
    const prompts: string[] = [];
    const runners = sameRunners(
      createAgentRunner({
        ask: async (prompt) => {
          prompts.push(prompt);
          return "ok";
        },
      }),
    );
    const memoryStore = {
      read: async () => "報告は 3 行以内で書く",
      write: async () => {},
      changes: async () => [],
      undo: async () => false,
    };

    await runDueTasks({ taskStore, runStore, runners, memoryStore }, new Date(2026, 10, 27, 9, 30));

    expect(prompts).toEqual([withStatusInstruction(withMemory("棚卸しして", "報告は 3 行以内で書く"))]);
  });

  // worktree で動かすタスクは、巡回から動かしても worktree の中で動き、記録に残ることを検証する
  it("worktree で動かすタスクは巡回でも worktree で動く", async () => {
    const taskStore = new JsonTaskStore(join(dir, "tasks.json"));
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const task = await taskStore.create({
      title: "依存の更新",
      prompt: "更新して",
      schedule: "09:00",
      cwd: "/repo",
      worktree: true,
    });
    const cwds: (string | undefined)[] = [];
    const runner = createAgentRunner({
      ask: async (_prompt, options) => {
        cwds.push(options.cwd);
        return "ok";
      },
    });
    const worktrees = fakeWorktrees({
      create: async (_repoDir: string, runId: string) => ({ path: `/wt/${runId}`, branch: "b" }),
    });

    await runDueTasks({ taskStore, runStore, runners: sameRunners(runner), worktrees }, new Date(2026, 10, 27, 9, 30));

    const run = await runStore.latestByTask(task.id);
    expect(cwds).toEqual([`/wt/${run?.id}`]);
    expect(run?.worktree).toEqual({ path: `/wt/${run?.id}`, branch: "b" });
  });

  describe("TaskScheduler", () => {
    // 指示文ごとに、終わらせるまで返らないエージェント。動き始めた指示文を順に残す
    function heldAgent() {
      const started: string[] = [];
      const releases = new Map<string, () => void>();
      const runner = createAgentRunner({
        ask: (prompt) =>
          new Promise<string>((resolve) => {
            const name = prompt.split("\n")[0];
            started.push(name);
            releases.set(name, () => resolve("ok"));
          }),
      });
      const release = (name: string) => releases.get(name)?.();
      return { started, release, runner };
    }

    const nine = new Date(2026, 10, 27, 9, 30);
    // 状態が変わるのを待つ。実行の始まりはファイルの読み書きのあとなので、少し待つ
    const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

    async function setup(tasks: { prompt: string; worktree?: boolean; agent?: "codex" | "ollama" }[]) {
      const taskStore = new JsonTaskStore(join(dir, "tasks.json"));
      const runStore = new JsonRunStore(join(dir, "runs.json"));
      for (const task of tasks) {
        await taskStore.create({ title: task.prompt, schedule: "09:00", cwd: "/repo", agent: "codex", ...task });
      }
      return { taskStore, runStore };
    }

    // worktree で動かすタスクは、同じ時刻なら並べて動かすことを検証する
    it("worktree のタスクを並べて動かす", async () => {
      const { taskStore, runStore } = await setup([
        { prompt: "A", worktree: true },
        { prompt: "B", worktree: true },
      ]);
      const agent = heldAgent();
      const scheduler = new TaskScheduler({
        taskStore,
        runStore,
        runners: sameRunners(agent.runner),
        worktrees: fakeWorktrees(),
      });

      await scheduler.tick(nine);
      await settle();

      expect(agent.started).toEqual(["A", "B"]);
      agent.release("A");
      agent.release("B");
      await scheduler.idle();
    });

    // 同時に動く数が上限を超えず、空きができたあとの巡回で残りを動かすことを検証する
    it("同時に動く数は上限を超えない", async () => {
      const { taskStore, runStore } = await setup(["A", "B", "C"].map((prompt) => ({ prompt, worktree: true })));
      const agent = heldAgent();
      const scheduler = new TaskScheduler({
        taskStore,
        runStore,
        runners: sameRunners(agent.runner),
        worktrees: fakeWorktrees(),
        maxParallel: async () => 2,
      });

      await scheduler.tick(nine);
      await settle();
      expect(agent.started).toEqual(["A", "B"]);

      agent.release("A");
      await settle();
      await scheduler.tick(nine);
      await settle();
      expect(agent.started).toEqual(["A", "B", "C"]);

      agent.release("B");
      agent.release("C");
      await scheduler.idle();
    });

    // 1 件が止まっていても、ほかの worktree の実行は終わって結果が残り、同じタスクは重ねて動かさないことを検証する
    it("止まった実行があってもほかの実行は進み、同じタスクを重ねない", async () => {
      const { taskStore, runStore } = await setup([
        { prompt: "A", worktree: true },
        { prompt: "B", worktree: true },
      ]);
      const agent = heldAgent();
      const scheduler = new TaskScheduler({
        taskStore,
        runStore,
        runners: sameRunners(agent.runner),
        worktrees: fakeWorktrees(),
      });

      await scheduler.tick(nine);
      await settle();
      agent.release("B");
      await settle();
      await scheduler.tick(new Date(2026, 10, 27, 9, 31));
      await settle();

      const runs = await runStore.list();
      expect(runs.map((run) => run.status).sort()).toEqual(["running", "succeeded"]);
      expect(agent.started).toEqual(["A", "B"]);

      agent.release("A");
      await scheduler.idle();
    });

    // worktree を使わないタスクと ollama のタスクは、いままでどおり 1 件ずつ動かすことを検証する
    it("worktree を使わないタスクと ollama は 1 件ずつ動かす", async () => {
      const { taskStore, runStore } = await setup([{ prompt: "A" }, { prompt: "B", worktree: true, agent: "ollama" }]);
      const agent = heldAgent();
      const scheduler = new TaskScheduler({
        taskStore,
        runStore,
        runners: sameRunners(agent.runner),
        worktrees: fakeWorktrees(),
      });

      await scheduler.tick(nine);
      await settle();
      expect(agent.started).toEqual(["A"]);

      agent.release("A");
      await settle();
      expect(agent.started).toEqual(["A", "B"]);

      agent.release("B");
      await scheduler.idle();
    });
  });
});
