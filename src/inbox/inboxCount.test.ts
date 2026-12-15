import { describe, expect, it } from "vitest";
import { needsReviewCount } from "./inboxCount";

describe("needsReviewCount", () => {
  const items = [
    ...Array.from({ length: 5 }, () => ({ status: "needs-review" as const, projectId: "a" })),
    ...Array.from({ length: 3 }, () => ({ status: "needs-review" as const, projectId: "b" })),
    { status: "done" as const, projectId: "a" },
    { status: "needs-review" as const, projectId: null },
  ];

  // メニューの件数は、選んだ Project の要確認の数にすることを検証する（A が 5 件、B が 3 件）
  it("選んだ Project の要確認の数を数える", () => {
    expect(needsReviewCount(items, "a")).toBe(5);
    expect(needsReviewCount(items, "b")).toBe(3);
    expect(needsReviewCount(items, "unclassified")).toBe(1);
    expect(needsReviewCount(items, "all")).toBe(9);
  });
});
