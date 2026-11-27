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
});
