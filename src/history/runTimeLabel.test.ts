import { describe, expect, it } from "vitest";
import { runTimeLabel } from "./runTimeLabel";

describe("runTimeLabel", () => {
  const now = new Date(2026, 10, 27, 18, 0);

  // 終わった実行は開始・終了の時刻とかかった分数を表示することを検証する
  it("終わった実行は開始と終了とかかった時間を出す", () => {
    const startedAt = new Date(2026, 10, 27, 17, 52).toISOString();
    const finishedAt = new Date(2026, 10, 27, 17, 55).toISOString();

    expect(runTimeLabel(startedAt, finishedAt, now)).toBe("今日 17:52 – 17:55（3分）");
  });

  // まだ終わっていない実行は開始時刻と「実行中」を表示することを検証する
  it("実行中は開始時刻と実行中を出す", () => {
    expect(runTimeLabel(new Date(2026, 10, 27, 17, 58).toISOString(), undefined, now)).toBe("今日 17:58 – 実行中");
  });
});
