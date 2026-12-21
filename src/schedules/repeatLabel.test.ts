import { describe, expect, it } from "vitest";
import { repeatLabel } from "./repeatLabel";

describe("repeatLabel", () => {
  // 繰り返しの種類ごとに、曜日や日にちと時刻を表示することを検証する
  it("毎日・平日・毎週・毎月を表示する", () => {
    expect(repeatLabel({ type: "daily" }, "09:00")).toBe("毎日 09:00");
    expect(repeatLabel({ type: "weekdays" }, "09:00")).toBe("平日 09:00");
    expect(repeatLabel({ type: "weekly", weekday: 1 }, "09:00")).toBe("毎週 月曜 09:00");
    expect(repeatLabel({ type: "monthly", day: 31 }, "18:30")).toBe("毎月 31日 18:30");
  });
});
