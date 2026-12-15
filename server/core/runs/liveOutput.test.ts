import { describe, expect, it } from "vitest";
import { LiveOutput } from "./liveOutput";

const at = (seconds: number) => new Date(2026, 10, 27, 9, 0, seconds);

describe("LiveOutput", () => {
  // 新しい行が届くたびに、最後の空でない 1 行と届いた時刻に入れ替わることを検証する
  it("最後の空でない 1 行と、届いた時刻を返す", () => {
    const live = new LiveOutput();
    expect(live.last("r1")).toBeUndefined();

    live.append("r1", "1 行目\n2 行目\n\n", at(1));
    expect(live.last("r1")).toEqual({ line: "2 行目", at: at(1).toISOString() });

    live.append("r1", "3 行目\n", at(5));
    expect(live.last("r1")).toEqual({ line: "3 行目", at: at(5).toISOString() });
  });

  // 1 行が何回かに分かれて届いても、つないだ 1 行になることを検証する
  it("分かれて届いた行をつなぐ", () => {
    const live = new LiveOutput();

    live.append("r1", "オープンな PR を", at(1));
    live.append("r1", "読んでいます", at(2));

    expect(live.last("r1")?.line).toBe("オープンな PR を読んでいます");
  });

  // 空行だけが届いたときは、前の行と時刻を残すことを検証する
  it("空行だけなら変えない", () => {
    const live = new LiveOutput();

    live.append("r1", "作業中\n", at(1));
    live.append("r1", "\n  \n", at(9));

    expect(live.last("r1")).toEqual({ line: "作業中", at: at(1).toISOString() });
  });

  // 端末の色の指定は文字として読めないので除くことを検証する
  it("色の制御文字を除く", () => {
    const live = new LiveOutput();

    live.append("r1", "\u001b[35m\u001b[3mcodex\u001b[0m\u001b[0m\n", at(1));

    expect(live.last("r1")?.line).toBe("codex");
  });

  // 改行のない巨大な出力が届いても、持つ長さに上限があることを検証する
  it("長い行は先頭だけを持つ", () => {
    const live = new LiveOutput();

    for (let i = 0; i < 10; i++) {
      live.append("r1", "x".repeat(10_000), at(i));
    }

    expect(live.last("r1")?.line).toBe("x".repeat(300));
  });

  // codex は受け取った指示文をそのまま書き出すので、指示文の行は途中の出力として扱わないことを検証する
  it("指示文の行は出さない", () => {
    const live = new LiveOutput();
    live.begin("r1", "PR を確認して\n\n  - 人間の判断が必要: RELOQUI_STATUS: needs-review");

    live.append("r1", "user\nPR を確認して\n\n  - 人間の判断が必要: RELOQUI_STATUS: needs-review\n", at(1));
    expect(live.last("r1")?.line).toBe("user");

    live.append("r1", "PR を読んでいます\n", at(2));
    expect(live.last("r1")?.line).toBe("PR を読んでいます");
  });

  // 実行ごとに分けて持ち、終わった実行の分だけを消すことを検証する
  it("実行ごとに分けて持ち、消せる", () => {
    const live = new LiveOutput();
    live.append("r1", "a\n", at(1));
    live.append("r2", "b\n", at(1));

    live.clear("r1");

    expect(live.last("r1")).toBeUndefined();
    expect(live.last("r2")?.line).toBe("b");
  });
});
