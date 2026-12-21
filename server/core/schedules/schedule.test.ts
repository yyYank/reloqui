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

describe("isDue（毎週・毎月）", () => {
  // 2026-11-27 は金曜日
  const friday = new Date(2026, 10, 27, 9, 30);

  // 毎週は指定した曜日だけ実行することを検証する
  it("毎週は指定した曜日だけ true", () => {
    expect(isDue("09:00", undefined, friday, { type: "weekly", weekday: 5 })).toBe(true);
    expect(isDue("09:00", undefined, friday, { type: "weekly", weekday: 1 })).toBe(false);
  });

  // 平日は月曜から金曜だけ実行し、土曜と日曜は実行しないことを検証する
  it("平日は月曜から金曜だけ true", () => {
    // 2026-11-23 は月曜日。そこから日曜日までの 7 日間
    const week = [23, 24, 25, 26, 27, 28, 29].map((day) => new Date(2026, 10, day, 9, 30));
    expect(week.map((now) => isDue("09:00", undefined, now, { type: "weekdays" }))).toEqual([
      true,
      true,
      true,
      true,
      true,
      false,
      false,
    ]);
  });

  // 毎月は指定した日にちだけ実行することを検証する
  it("毎月は指定した日にちだけ true", () => {
    expect(isDue("09:00", undefined, friday, { type: "monthly", day: 27 })).toBe(true);
    expect(isDue("09:00", undefined, friday, { type: "monthly", day: 1 })).toBe(false);
  });

  // その月にない日にちを指定したときは月末に実行することを検証する
  it("毎月31日は30日までの月なら月末に実行する", () => {
    const novemberEnd = new Date(2026, 10, 30, 9, 30);
    expect(isDue("09:00", undefined, novemberEnd, { type: "monthly", day: 31 })).toBe(true);
    expect(isDue("09:00", undefined, new Date(2026, 10, 29, 9, 30), { type: "monthly", day: 31 })).toBe(false);
  });
});
