import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readJson, writeJson } from "./jsonFile";

describe("writeJson", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // 大きな JSON を書いている途中に読んでも、書き込み前か後のどちらかの中身が読め、途中の壊れた JSON を読まないことを検証する
  it("書き込み中に読んでも壊れた JSON を読まない", async () => {
    const path = join(dir, "runs.json");
    const before = { label: "before", body: "x".repeat(2_000_000) };
    const after = { label: "after", body: "y".repeat(2_000_000) };
    await writeJson(path, before);

    const reads: Promise<{ label: string }>[] = [];
    const writing = writeJson(path, after);
    for (let i = 0; i < 50; i++) {
      reads.push(readJson(path, { label: "missing" }));
      await new Promise((resolve) => setImmediate(resolve));
    }
    await writing;

    for (const read of await Promise.all(reads)) {
      expect(["before", "after"]).toContain(read.label);
    }
    expect(await readdir(dir)).toEqual(["runs.json"]);
  });
});
