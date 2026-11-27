import { describe, expect, it } from "vitest";
import { addTime, removeTime } from "./times";

describe("提案の時刻の編集", () => {
  // 時刻を足すと重複なく早い順に並ぶことを検証する
  it("時刻を足すと重複なく早い順に並ぶ", () => {
    expect(addTime(["18:00"], "09:00")).toEqual(["09:00", "18:00"]);
    expect(addTime(["09:00"], "09:00")).toEqual(["09:00"]);
  });

  // 時刻を取り除けることを検証する
  it("時刻を取り除く", () => {
    expect(removeTime(["09:00", "18:00"], "09:00")).toEqual(["18:00"]);
  });
});
