import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JsonProjectStore } from "./projectStore";

describe("JsonProjectStore", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // 登録・更新・削除したプロジェクトが一覧に反映されることを検証する
  it("プロジェクトを登録・更新・削除できる", async () => {
    const store = new JsonProjectStore(join(dir, "projects.json"));

    const project = await store.create({ name: "reloqui", path: "/work/reloqui" });
    expect(await store.list()).toEqual([project]);

    const updated = await store.update(project.id, { name: "reloqui本体", path: "/work/reloqui2" });
    expect(updated).toEqual({ id: project.id, name: "reloqui本体", path: "/work/reloqui2" });
    expect(await store.list()).toEqual([updated]);

    expect(await store.delete(project.id)).toBe(true);
    expect(await store.list()).toEqual([]);
    expect(await store.delete(project.id)).toBe(false);
    expect(await store.update(project.id, { name: "a", path: "/b" })).toBeUndefined();
  });
});
