import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JsonSuggestionStore } from "./suggestionStore";

describe("JsonSuggestionStore", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // 提案をまとめて保存し、アーカイブや実行した記録を残せることを検証する
  it("提案を保存して状態を更新できる", async () => {
    const store = new JsonSuggestionStore(join(dir, "suggestions.json"));
    const draft = { projectId: "p1", title: "PR #12 をレビュー", reason: "止まっている", prompt: "レビューして" };

    const [created] = await store.addMany([draft], "run-1", new Date("2026-11-27T09:00:00.000Z"));

    expect(created).toEqual({
      id: expect.any(String),
      runId: "run-1",
      createdAt: "2026-11-27T09:00:00.000Z",
      ...draft,
    });
    expect(await store.list()).toEqual([created]);

    await store.update(created.id, { acceptedTaskId: "task-2", archivedAt: "2026-11-27T10:00:00.000Z" });
    expect(await store.get(created.id)).toEqual({
      ...created,
      acceptedTaskId: "task-2",
      archivedAt: "2026-11-27T10:00:00.000Z",
    });
    await expect(store.update("missing", { archivedAt: "x" })).rejects.toThrow("suggestion not found: missing");
  });
});
