import { describe, expect, it } from "vitest";
import { formatInboxTime } from "./formatInboxTime";

describe("formatInboxTime", () => {
  const now = new Date(2026, 10, 27, 9, 30);

  // 今日の日時は「今日 H:MM」で表示することを検証する
  it("今日なら「今日 H:MM」", () => {
    expect(formatInboxTime(new Date(2026, 10, 27, 8, 2), now)).toBe("今日 8:02");
  });

  // 前日の日時は「昨日 H:MM」で表示することを検証する
  it("昨日なら「昨日 H:MM」", () => {
    expect(formatInboxTime(new Date(2026, 10, 26, 18, 47), now)).toBe("昨日 18:47");
  });

  // それより前の日時は「M/D H:MM」で表示することを検証する
  it("それより前なら「M/D H:MM」", () => {
    expect(formatInboxTime(new Date(2026, 10, 20, 9, 0), now)).toBe("11/20 9:00");
  });
});
