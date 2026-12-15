import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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

    const project = await store.create({ name: "reloqui", folders: [{ name: "reloqui", path: "/work/reloqui" }] });
    expect(await store.list()).toEqual([project]);

    const updated = await store.update(project.id, {
      name: "reloqui本体",
      folders: [{ name: "reloqui本体", path: "/work/reloqui2" }],
    });
    expect(updated).toEqual({
      id: project.id,
      name: "reloqui本体",
      folders: [{ name: "reloqui本体", path: "/work/reloqui2" }],
    });
    expect(await store.list()).toEqual([updated]);

    expect(await store.delete(project.id)).toBe(true);
    expect(await store.list()).toEqual([]);
    expect(await store.delete(project.id)).toBe(false);
    expect(await store.update(project.id, { name: "a", folders: [{ name: "a", path: "/b" }] })).toBeUndefined();
  });

  // フォルダを 1 つだけ持っていた古い形の Project は、読むときにフォルダを 1 個持つ形に直すことを検証する
  it("古い形の projects.json を、フォルダを 1 個持つ Project として読む", async () => {
    const filePath = join(dir, "projects.json");
    await writeFile(filePath, JSON.stringify([{ id: "p1", name: "wizfan-apps", path: "/work/wizfan-apps" }]));

    expect(await new JsonProjectStore(filePath).list()).toEqual([
      { id: "p1", name: "wizfan-apps", folders: [{ name: "wizfan-apps", path: "/work/wizfan-apps" }] },
    ]);
  });

  // 新しい形で保存した Project を読み直すと、同じ中身になることを検証する
  it("新しい形で保存した Project を読み直すと同じ中身になる", async () => {
    const filePath = join(dir, "projects.json");
    const project = await new JsonProjectStore(filePath).create({
      name: "xxx 開発",
      folders: [
        { name: "apps", path: "/work/apps" },
        { name: "api", path: "/work/api" },
      ],
    });

    expect(JSON.parse(await readFile(filePath, "utf8"))).toEqual([project]);
    expect(await new JsonProjectStore(filePath).list()).toEqual([project]);
  });
});
