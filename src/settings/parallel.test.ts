import { describe, expect, it } from "vitest";
import { parseMaxParallelRuns } from "./parallel";

describe("parseMaxParallelRuns", () => {
  // 1〜10 の整数は、その数を上限にすることを検証する
  it.each([
    ["1", 1],
    ["3", 3],
    ["10", 10],
  ])("%s を上限にする", (value, expected) => {
    expect(parseMaxParallelRuns(value)).toBe(expected);
  });

  // 範囲外・小数・数でない文字は受け付けないことを検証する
  it.each(["0", "11", "2.5", "", "abc"])("%s は受け付けない", (value) => {
    expect(parseMaxParallelRuns(value)).toBeUndefined();
  });
});
