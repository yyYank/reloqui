import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JsonRunStore } from "./runStore";

describe("JsonRunStore", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // 実行を開始するとrunning状態で記録され、完了するとsucceededと出力が残ることを検証する
  it("開始した実行を完了すると状態と出力が記録される", async () => {
    const store = new JsonRunStore(join(dir, "runs.json"));

    const run = await store.start("task-1", new Date("2026-11-27T00:00:00.000Z"));
    expect(await store.get(run.id)).toEqual({
      id: run.id,
      taskId: "task-1",
      status: "running",
      startedAt: "2026-11-27T00:00:00.000Z",
    });

    await store.succeed(run.id, "棚卸し結果", new Date("2026-11-27T00:02:00.000Z"));
    expect(await store.get(run.id)).toEqual({
      id: run.id,
      taskId: "task-1",
      status: "succeeded",
      startedAt: "2026-11-27T00:00:00.000Z",
      finishedAt: "2026-11-27T00:02:00.000Z",
      output: "棚卸し結果",
    });
  });

  // 存在しない実行IDを完了しようとするとエラーになることを検証する
  it("存在しない実行を完了しようとするとエラーになる", async () => {
    const store = new JsonRunStore(join(dir, "runs.json"));

    await expect(store.succeed("missing", "出力")).rejects.toThrow("run not found: missing");
  });

  // 実行が失敗するとfailed状態になり、エラー内容が残ることを検証する
  it("開始した実行を失敗にすると状態とエラー内容が記録される", async () => {
    const store = new JsonRunStore(join(dir, "runs.json"));

    const run = await store.start("task-1");
    await store.fail(run.id, "CLIが異常終了した");

    expect(await store.get(run.id)).toEqual({
      id: run.id,
      taskId: "task-1",
      status: "failed",
      startedAt: expect.any(String),
      finishedAt: expect.any(String),
      error: "CLIが異常終了した",
    });
  });

  // 実行中のまま残った記録だけを、中断の理由つきで失敗にすることを検証する
  it("実行中の記録をまとめて失敗にする", async () => {
    const store = new JsonRunStore(join(dir, "runs.json"));
    const running = await store.start("task-1");
    const done = await store.start("task-2");
    await store.succeed(done.id, "ok");

    const count = await store.failRunning("サーバーの再起動で中断されました", new Date("2026-11-27T09:00:00.000Z"));

    expect(count).toBe(1);
    expect(await store.get(running.id)).toMatchObject({
      status: "failed",
      error: "サーバーの再起動で中断されました",
      finishedAt: "2026-11-27T09:00:00.000Z",
    });
    expect(await store.get(done.id)).toMatchObject({ status: "succeeded", output: "ok" });
  });

  // 2 件の実行が同時に始まり、同時に終わっても、どちらの結果も runs.json に正しく残ることを検証する
  it("同時に始まり同時に終わった実行の結果がどちらも残る", async () => {
    const store = new JsonRunStore(join(dir, "runs.json"));

    const [a, b] = await Promise.all([store.start("task-a"), store.start("task-b")]);
    await Promise.all([store.succeed(a.id, "A の結果"), store.succeed(b.id, "B の結果")]);

    expect(await store.get(a.id)).toMatchObject({ status: "succeeded", output: "A の結果" });
    expect(await store.get(b.id)).toMatchObject({ status: "succeeded", output: "B の結果" });
  });
});
