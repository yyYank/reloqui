import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withStatusInstruction } from "../runs/outcome";
import { runDueTasks } from "./runDueTasks";
import { JsonRunStore } from "../runs/runStore";
import { createAgentRunner, type Runner } from "../runs/runTask";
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
});
