import { describe, expect, it } from "vitest";
import { fromApi } from "./fromApi";

describe("fromApi", () => {
  // APIの項目を画面のInbox項目に変換し、本文の1行目を一覧の抜粋に使うことを検証する
  it("APIの項目をInbox項目に変換する", () => {
    const item = fromApi({
      id: "run-1",
      kind: "run",
      title: "朝の棚卸し",
      status: "done",
      body: "\n順調です。\n停滞は2件です。",
      canContinue: false,
      projectId: "p1",
      startedAt: "2026-11-27T08:00:00.000Z",
      finishedAt: "2026-11-27T08:02:00.000Z",
    });

    expect(item).toEqual({
      id: "run-1",
      kind: "report",
      title: "朝の棚卸し",
      excerpt: "順調です。",
      status: "done",
      receivedAt: new Date("2026-11-27T08:02:00.000Z"),
      run: { startedAt: new Date("2026-11-27T08:00:00.000Z"), finishedAt: new Date("2026-11-27T08:02:00.000Z") },
      summary: "\n順調です。\n停滞は2件です。",
      sections: [],
      canContinue: false,
      memoryUpdated: false,
      projectId: "p1",
    });
  });

  // 記憶を置き換えた実行は、そのことが画面の項目に残ることを検証する
  it("記憶を置き換えた実行の印を引き継ぐ", () => {
    const item = fromApi({
      id: "run-2",
      kind: "run",
      title: "朝の棚卸し",
      status: "done",
      body: "見ました",
      canContinue: true,
      memoryUpdated: true,
      projectId: null,
      startedAt: "2026-11-27T08:00:00.000Z",
      finishedAt: "2026-11-27T08:02:00.000Z",
    });

    expect(item.memoryUpdated).toBe(true);
  });

  // 実行による記憶の前後を、画面の項目に引き継ぐことを検証する
  it("記憶の前後を引き継ぐ", () => {
    const item = fromApi({
      id: "run-3",
      kind: "run",
      title: "朝の棚卸し",
      status: "done",
      body: "見ました",
      canContinue: true,
      memoryUpdated: true,
      memoryChange: { before: "古い記憶", after: "新しい記憶" },
      projectId: null,
      startedAt: "2026-11-27T08:00:00.000Z",
      finishedAt: "2026-11-27T08:02:00.000Z",
    });

    expect(item.memoryChange).toEqual({ before: "古い記憶", after: "新しい記憶" });
  });

  // 提案の項目は「提案」の種類として変換することを検証する
  it("提案の項目を提案の種類にする", () => {
    const item = fromApi({
      id: "s-1",
      kind: "suggestion",
      title: "PR #12 をレビュー",
      status: "suggestion",
      body: "止まっている",
      canContinue: true,
      projectId: null,
      startedAt: "2026-11-27T09:01:00.000Z",
      finishedAt: "2026-11-27T09:01:00.000Z",
    });

    expect(item).toMatchObject({ id: "s-1", kind: "suggestion", status: "suggestion", excerpt: "止まっている" });
  });

  // worktree で動いた実行のブランチと場所を、画面の項目に引き継ぐことを検証する
  it("worktree のブランチと場所を引き継ぐ", () => {
    const item = fromApi({
      id: "run-3",
      kind: "run",
      title: "依存の更新",
      status: "done",
      body: "更新しました",
      canContinue: true,
      projectId: null,
      worktree: { path: "/wt/run-3", branch: "reloqui/run-3" },
      startedAt: "2026-11-27T08:00:00.000Z",
      finishedAt: "2026-11-27T08:02:00.000Z",
    });

    expect(item.worktree).toEqual({ path: "/wt/run-3", branch: "reloqui/run-3" });
  });
});
