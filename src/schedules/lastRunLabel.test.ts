import { describe, expect, it } from "vitest";
import { lastRunLabel } from "./lastRunLabel";

describe("lastRunLabel", () => {
  const now = new Date(2026, 10, 27, 9, 30);

  // まだ一度も実行していなければ「未実行」と表示することを検証する
  it("前回の実行がなければ「未実行」", () => {
    expect(lastRunLabel(undefined, now)).toBe("未実行");
  });

  // 前回の実行の日時と結果を並べ、正常終了でも done 申告がなければ要確認と表示することを検証する
  it("前回の実行の日時と結果を表示する", () => {
    const startedAt = new Date(2026, 10, 27, 9, 0).toISOString();
    expect(lastRunLabel({ status: "succeeded", outcome: "done", startedAt }, now)).toBe("今日 9:00 完了");
    expect(lastRunLabel({ status: "succeeded", outcome: "needs-review", startedAt }, now)).toBe("今日 9:00 要確認");
    expect(lastRunLabel({ status: "failed", startedAt }, now)).toBe("今日 9:00 失敗");
    expect(lastRunLabel({ status: "running", startedAt }, now)).toBe("今日 9:00 実行中");
  });
});
