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
    });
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
      startedAt: "2026-11-27T09:01:00.000Z",
      finishedAt: "2026-11-27T09:01:00.000Z",
    });

    expect(item).toMatchObject({ id: "s-1", kind: "suggestion", status: "suggestion", excerpt: "止まっている" });
  });
});
