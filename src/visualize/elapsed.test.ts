import { describe, expect, it } from "vitest";
import { elapsedLabel, elapsedMs, ringRatio } from "./elapsed";

const minute = 60_000;

describe("elapsedMs", () => {
  // 始まってからの時間を求め、取り直しの時刻のずれで始まる前になっても 0 より小さくしないことを検証する
  it("始まってからの時間を返し、0 を下回らない", () => {
    expect(elapsedMs("2026-11-27T09:00:00.000Z", new Date("2026-11-27T09:03:12.000Z"))).toBe(3 * minute + 12_000);
    expect(elapsedMs("2026-11-27T09:00:00.000Z", new Date("2026-11-27T08:59:59.000Z"))).toBe(0);
  });
});

describe("elapsedLabel", () => {
  // 1 秒ごとに進むのが分かるように秒まで出し、1 時間以上は分までにすることを検証する
  it("秒・分・時間の読みやすい形にする", () => {
    expect(elapsedLabel(0)).toBe("0秒");
    expect(elapsedLabel(59_999)).toBe("59秒");
    expect(elapsedLabel(3 * minute + 12_000)).toBe("3分12秒");
    expect(elapsedLabel(65 * minute + 5_000)).toBe("1時間5分");
  });
});

describe("ringRatio", () => {
  // 輪は経過時間 ÷ 打ち切りまでの分で埋まり、打ち切りを過ぎても一周を超えないことを検証する
  it("打ち切りに向けて埋まり、一周を超えない", () => {
    expect(ringRatio(0, 30)).toBe(0);
    expect(ringRatio(15 * minute, 30)).toBe(0.5);
    expect(ringRatio(45 * minute, 30)).toBe(1);
  });
});
