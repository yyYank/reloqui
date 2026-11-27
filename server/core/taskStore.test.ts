import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JsonTaskStore } from "./taskStore";

describe("JsonTaskStore", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // タスクを登録すると、一覧とIDの両方で取り出せることを検証する
  it("登録したタスクを一覧とIDで取得できる", async () => {
    const store = new JsonTaskStore(join(dir, "tasks.json"));

    const task = await store.create({ title: "朝の棚卸し", prompt: "IssueとPRを確認して" });

    expect(await store.list()).toEqual([task]);
    expect(await store.get(task.id)).toEqual(task);
  });
});
