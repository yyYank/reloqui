import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FileTaskMemoryStore, withMemory } from "./taskMemory";

describe("FileTaskMemoryStore", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // data/memory/<タスクID>.md に置いた Markdown を、そのままの文章で読めることを検証する
  it("タスクIDのファイルから記憶の全文を読む", async () => {
    const memoryDir = join(dir, "memory");
    await mkdir(memoryDir);
    await writeFile(join(memoryDir, "task-1.md"), "# 決めごと\n報告は 3 行以内で書く\n");

    expect(await new FileTaskMemoryStore(memoryDir).read("task-1")).toBe("# 決めごと\n報告は 3 行以内で書く\n");
  });

  // 記憶のファイルがないタスクは、記憶なしとして扱うことを検証する
  it("ファイルがなければ undefined を返す", async () => {
    expect(await new FileTaskMemoryStore(join(dir, "memory")).read("task-1")).toBeUndefined();
  });

  // 書いた記憶を次に読めること、保存先のフォルダがなくても作って書くことを検証する
  it("記憶を書いて読み直せる", async () => {
    const store = new FileTaskMemoryStore(join(dir, "memory"));

    await store.write("task-1", "報告は 3 行以内で書く");

    expect(await store.read("task-1")).toBe("報告は 3 行以内で書く");
  });

  // 一時ファイルから rename で置き換えるので、書いたあとに一時ファイルが残らないことを検証する
  it("書いたあとに一時ファイルを残さない", async () => {
    const memoryDir = join(dir, "memory");
    const store = new FileTaskMemoryStore(memoryDir);

    await store.write("task-1", "一回目");
    await store.write("task-1", "二回目");

    expect(await readdir(memoryDir)).toEqual(["task-1.md"]);
    expect(await store.read("task-1")).toBe("二回目");
  });

  // タスクの ID をパスに使うので、../ などで保存先の外を読み書きできないことを検証する
  it("ID の形が正しくなければ読み書きを断る", async () => {
    const store = new FileTaskMemoryStore(join(dir, "memory"));

    await expect(store.write("../escape", "x")).rejects.toThrow("タスクの ID が正しくありません");
    await expect(store.read("../escape")).rejects.toThrow("タスクの ID が正しくありません");
    await expect(store.read("a/b")).rejects.toThrow("タスクの ID が正しくありません");
    await expect(store.read("")).rejects.toThrow("タスクの ID が正しくありません");
    expect(await readdir(dir)).toEqual([]);
  });
});

describe("withMemory", () => {
  // 記憶は前提として先に読ませたいので、見出しを付けて指示文の前に添えることを検証する
  it("記憶を見出し付きで指示文の前に添える", () => {
    expect(withMemory("IssueとPRを確認して", "報告は 3 行以内で書く\n")).toBe(
      "タスクの記憶（前回までに分かったこと・決めごと）:\n報告は 3 行以内で書く\n\n---\nIssueとPRを確認して",
    );
  });

  // 記憶がない、または空白だけのときは、いままでと同じ指示文になることを検証する
  it("記憶がない・空のときは指示文を変えない", () => {
    expect(withMemory("IssueとPRを確認して", undefined)).toBe("IssueとPRを確認して");
    expect(withMemory("IssueとPRを確認して", "  \n")).toBe("IssueとPRを確認して");
  });
});
