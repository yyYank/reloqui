import { mkdtemp, rm, writeFile } from "node:fs/promises";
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

  // 更新すると ID はそのままで中身が置き換わり、省いた項目は消えることを検証する
  it("タスクを更新すると中身が置き換わる", async () => {
    const store = new JsonTaskStore(join(dir, "tasks.json"));
    const task = await store.create({ title: "同期", prompt: "同期して", schedule: "09:00", cwd: "/work" });

    const updated = await store.update(task.id, { title: "Notion同期", prompt: "看板を同期して", schedule: "10:00" });

    const expected = { id: task.id, title: "Notion同期", prompt: "看板を同期して", schedule: "10:00" };
    expect(updated).toEqual(expected);
    expect(await store.list()).toEqual([expected]);
  });

  // 削除したタスクは一覧から消え、存在しないIDの更新・削除は見つからない扱いになることを検証する
  it("タスクを削除すると一覧から消える", async () => {
    const store = new JsonTaskStore(join(dir, "tasks.json"));
    const task = await store.create({ title: "同期", prompt: "同期して" });

    expect(await store.delete(task.id)).toBe(true);
    expect(await store.list()).toEqual([]);
    expect(await store.delete(task.id)).toBe(false);
    expect(await store.update(task.id, { title: "a", prompt: "b" })).toBeUndefined();
  });

  // シェルを通して動かしていた頃の sh / bash / zsh のタスクは、許可リストで照らし合わせる command として読むことを検証する
  it("古い sh・bash・zsh のタスクは command として読む", async () => {
    const path = join(dir, "tasks.json");
    await writeFile(path, JSON.stringify([{ id: "t-1", title: "git pull", prompt: "git pull", agent: "zsh" }]));

    expect(await new JsonTaskStore(path).list()).toEqual([
      { id: "t-1", title: "git pull", prompt: "git pull", agent: "command" },
    ]);
  });

  // 使ってよいツールの一覧を持たない保存済みの Notion は、起票のツールに絞って読むことを検証する
  it("保存済みの ollama のタスクの Notion は起票のツールに絞って読む", async () => {
    const path = join(dir, "tasks.json");
    const ollama = {
      model: "gpt-oss:20b",
      baseUrl: "http://127.0.0.1:11434",
      mcpServers: [{ name: "notion", url: "https://mcp.notion.com/mcp" }],
      blockOutbound: true,
    };
    await writeFile(path, JSON.stringify([{ id: "t-1", title: "a", prompt: "b", agent: "ollama", ollama }]));

    expect((await new JsonTaskStore(path).list())[0].ollama?.mcpServers).toEqual([
      { name: "notion", url: "https://mcp.notion.com/mcp", enabledTools: ["notion-create-pages"] },
    ]);
  });
});
