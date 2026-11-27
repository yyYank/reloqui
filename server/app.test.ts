import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app";
import { JsonRunStore } from "./core/runStore";
import { JsonTaskStore } from "./core/taskStore";

describe("app", () => {
  let dir: string;
  let taskStore: JsonTaskStore;
  let runStore: JsonRunStore;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-"));
    taskStore = new JsonTaskStore(join(dir, "tasks.json"));
    runStore = new JsonRunStore(join(dir, "runs.json"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // ヘルスチェックAPIが起動確認用のstatusを返すことを検証する
  it("GET /api/health は status ok を返す", async () => {
    const res = await createApp({ taskStore, runStore }).request("/api/health");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  // 終わった実行がタスク名つき・新しい順で返り、失敗は要確認・成功は完了になることを検証する
  it("GET /api/inbox は終わった実行を新しい順に返す", async () => {
    const task = await taskStore.create({ title: "朝の棚卸し", prompt: "棚卸しして" });
    const succeeded = await runStore.start(task.id, new Date("2026-11-26T08:00:00.000Z"));
    await runStore.succeed(succeeded.id, "順調です", new Date("2026-11-26T08:02:00.000Z"));
    const failed = await runStore.start(task.id, new Date("2026-11-27T08:00:00.000Z"));
    await runStore.fail(failed.id, "CLIが異常終了した", new Date("2026-11-27T08:01:00.000Z"));
    await runStore.start(task.id, new Date("2026-11-27T09:00:00.000Z"));

    const res = await createApp({ taskStore, runStore }).request("/api/inbox");

    expect(await res.json()).toEqual([
      {
        id: failed.id,
        title: "朝の棚卸し",
        status: "needs-review",
        body: "CLIが異常終了した",
        startedAt: "2026-11-27T08:00:00.000Z",
        finishedAt: "2026-11-27T08:01:00.000Z",
      },
      {
        id: succeeded.id,
        title: "朝の棚卸し",
        status: "done",
        body: "順調です",
        startedAt: "2026-11-26T08:00:00.000Z",
        finishedAt: "2026-11-26T08:02:00.000Z",
      },
    ]);
  });
});
