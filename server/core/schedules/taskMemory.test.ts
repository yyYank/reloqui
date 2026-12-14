import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { extractMemory, FileTaskMemoryStore, withMemory } from "./taskMemory";

const human = { kind: "human" } as const;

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

    await store.write("task-1", "報告は 3 行以内で書く", human);

    expect(await store.read("task-1")).toBe("報告は 3 行以内で書く");
  });

  // 一時ファイルから rename で置き換えるので、書いたあとに一時ファイルが残らないことを検証する
  it("書いたあとに一時ファイルを残さない", async () => {
    const memoryDir = join(dir, "memory");
    const store = new FileTaskMemoryStore(memoryDir);

    await store.write("task-1", "一回目", human);
    await store.write("task-1", "二回目", human);

    expect((await readdir(memoryDir)).sort()).toEqual(["task-1.history.json", "task-1.md"]);
    expect(await store.read("task-1")).toBe("二回目");
  });

  // 置き換えるたびに、前と後の内容・誰が・いつを古い順に残すことを検証する
  it("置き換える前の内容と誰がいつ変えたかを残す", async () => {
    const store = new FileTaskMemoryStore(join(dir, "memory"));

    await store.write("task-1", "人間の決めごと", human, new Date("2026-12-01T00:00:00.000Z"));
    await store.write(
      "task-1",
      "実行が書いた記憶",
      { kind: "run", runId: "run-1" },
      new Date("2026-12-02T00:00:00.000Z"),
    );

    expect(await store.changes("task-1")).toEqual([
      { before: "", after: "人間の決めごと", by: human, at: "2026-12-01T00:00:00.000Z" },
      {
        before: "人間の決めごと",
        after: "実行が書いた記憶",
        by: { kind: "run", runId: "run-1" },
        at: "2026-12-02T00:00:00.000Z",
      },
    ]);
  });

  // 内容が変わらない書き込みは、変更として残さないことを検証する
  it("同じ内容の書き込みは履歴に残さない", async () => {
    const store = new FileTaskMemoryStore(join(dir, "memory"));

    await store.write("task-1", "決めごと", human);
    await store.write("task-1", "決めごと", { kind: "run", runId: "run-1" });

    expect(await store.changes("task-1")).toHaveLength(1);
  });

  // 履歴は直近 10 件だけ残すことを検証する
  it("履歴は直近10件だけ残す", async () => {
    const store = new FileTaskMemoryStore(join(dir, "memory"));

    for (let i = 1; i <= 12; i++) {
      await store.write("task-1", `記憶${i}`, human);
    }

    const changes = await store.changes("task-1");
    expect(changes).toHaveLength(10);
    expect(changes[0].after).toBe("記憶3");
    expect(changes.at(-1)?.after).toBe("記憶12");
  });

  // 元に戻すと直前の変更が履歴から消え、その前の内容に戻ること、続けるとさらに前へ戻ることを検証する
  it("元に戻すと直前の変更の前の内容になる", async () => {
    const store = new FileTaskMemoryStore(join(dir, "memory"));
    await store.write("task-1", "一回目", human);
    await store.write("task-1", "二回目", { kind: "run", runId: "run-1" });

    expect(await store.undo("task-1")).toBe(true);
    expect(await store.read("task-1")).toBe("一回目");
    expect(await store.changes("task-1")).toHaveLength(1);

    expect(await store.undo("task-1")).toBe(true);
    expect(await store.read("task-1")).toBe("");
    expect(await store.changes("task-1")).toEqual([]);
  });

  // 戻す変更がなければ、何もせずに false を返すことを検証する
  it("履歴がなければ元に戻さない", async () => {
    const memoryDir = join(dir, "memory");
    await mkdir(memoryDir);
    await writeFile(join(memoryDir, "task-1.md"), "手で置いた記憶");
    const store = new FileTaskMemoryStore(memoryDir);

    expect(await store.undo("task-1")).toBe(false);
    expect(await store.read("task-1")).toBe("手で置いた記憶");
  });

  // タスクの ID をパスに使うので、../ などで保存先の外を読み書きできないことを検証する
  it("ID の形が正しくなければ読み書きを断る", async () => {
    const store = new FileTaskMemoryStore(join(dir, "memory"));

    await expect(store.write("../escape", "x", human)).rejects.toThrow("タスクの ID が正しくありません");
    await expect(store.changes("../escape")).rejects.toThrow("タスクの ID が正しくありません");
    await expect(store.undo("../escape")).rejects.toThrow("タスクの ID が正しくありません");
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

describe("extractMemory", () => {
  // 目印の行で囲んだ部分を記憶として取り出し、本文からは目印ごと取り除くことを検証する
  it("目印で囲んだ部分を記憶として取り出す", () => {
    const output = [
      "PR を 2 件見ました",
      "RELOQUI_MEMORY_BEGIN",
      "# 前回見たこと",
      "- PR #12 はレビュー待ち",
      "RELOQUI_MEMORY_END",
      "以上です",
      "RELOQUI_STATUS: done",
    ].join("\n");

    expect(extractMemory(output)).toEqual({
      body: "PR を 2 件見ました\n以上です\nRELOQUI_STATUS: done",
      memory: "# 前回見たこと\n- PR #12 はレビュー待ち",
    });
  });

  // 目印の前後に空白があっても、行全体が目印なら認めることを検証する
  it("目印の行の前後の空白は無視する", () => {
    expect(extractMemory("  RELOQUI_MEMORY_BEGIN \n覚えること\nRELOQUI_MEMORY_END  \nRELOQUI_STATUS: done")).toEqual({
      body: "RELOQUI_STATUS: done",
      memory: "覚えること",
    });
  });

  // 目印がない出力では、記憶を取り出さず本文もそのままにすることを検証する
  it("目印がなければ記憶を取り出さない", () => {
    expect(extractMemory("同期しました\nRELOQUI_STATUS: done")).toEqual({ body: "同期しました\nRELOQUI_STATUS: done" });
  });

  // 片方だけ・順番が逆・2 組以上・入れ子のような崩れた出力では、記憶を取り出さないことを検証する
  it("目印が崩れていれば記憶を取り出さない", () => {
    const broken = [
      "RELOQUI_MEMORY_BEGIN\n覚えること",
      "覚えること\nRELOQUI_MEMORY_END",
      "RELOQUI_MEMORY_END\n覚えること\nRELOQUI_MEMORY_BEGIN",
      "RELOQUI_MEMORY_BEGIN\na\nRELOQUI_MEMORY_END\nRELOQUI_MEMORY_BEGIN\nb\nRELOQUI_MEMORY_END",
      "RELOQUI_MEMORY_BEGIN\nRELOQUI_MEMORY_BEGIN\na\nRELOQUI_MEMORY_END\nRELOQUI_MEMORY_END",
    ];

    for (const output of broken) {
      expect(extractMemory(output)).toEqual({ body: output });
    }
  });

  // 文中に目印の文字があっても、行全体が目印でなければ目印とみなさないことを検証する
  it("行の一部に目印の文字があっても目印とみなさない", () => {
    const output = "RELOQUI_MEMORY_BEGIN と書くルールです\nRELOQUI_MEMORY_END の行で閉じます";

    expect(extractMemory(output)).toEqual({ body: output });
  });
});
