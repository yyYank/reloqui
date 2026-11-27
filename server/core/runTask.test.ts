import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JsonRunStore } from "./runStore";
import { runTask } from "./runTask";

describe("runTask", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // タスクの指示文と作業フォルダがエージェントに渡り、成功するとsucceededと出力が記録されることを検証する
  it("エージェントが成功すると実行がsucceededになり出力が残る", async () => {
    const runStore = new JsonRunStore(join(dir, "runs.json"));
    const calls: unknown[] = [];
    const agent = async (prompt: string, options: unknown) => {
      calls.push({ prompt, options });
      return "棚卸し結果";
    };

    const run = await runTask(
      { id: "task-1", title: "朝の棚卸し", prompt: "IssueとPRを確認して", cwd: "/work" },
      { runStore, agent },
    );

    expect(calls).toEqual([{ prompt: "IssueとPRを確認して", options: { cwd: "/work" } }]);
    expect(await runStore.get(run.id)).toEqual({
      id: run.id,
      taskId: "task-1",
      status: "succeeded",
      startedAt: expect.any(String),
      finishedAt: expect.any(String),
      output: "棚卸し結果",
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
      { runStore, agent },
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
});
