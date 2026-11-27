import { describe, expect, it } from "vitest";
import { isDue } from "./schedule";

describe("isDue", () => {
  const now = new Date(2026, 10, 27, 9, 30);

  // 今日の予定時刻より前なら実行しないことを検証する
  it("予定時刻前なら false", () => {
    expect(isDue("10:00", undefined, now)).toBe(false);
  });

  // 予定時刻を過ぎていて、今日の予定時刻以降にまだ実行していなければ実行することを検証する
  it("予定時刻を過ぎて未実行なら true", () => {
    expect(isDue("09:00", undefined, now)).toBe(true);
    expect(isDue("09:00", new Date(2026, 10, 26, 9, 0), now)).toBe(true);
  });

  // 今日の予定時刻以降にすでに実行していれば、同じ日に二重実行しないことを検証する
  it("今日の予定時刻以降に実行済みなら false", () => {
    expect(isDue("09:00", new Date(2026, 10, 27, 9, 1), now)).toBe(false);
  });
});
