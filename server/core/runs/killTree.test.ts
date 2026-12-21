import { describe, expect, it } from "vitest";
import { descendantsOf } from "./killTree";

describe("descendantsOf", () => {
  // 子だけでなく孫も親から順に返し、関係のないプロセスは含めないことを検証する
  it("子孫だけを親から順に返す", () => {
    const ps = "    1     0\n  100     1\n  300   200\n  200   100\n  201   100\n  999     1\n";

    expect(descendantsOf(100, ps)).toEqual([200, 201, 300]);
  });
});
