import { describe, expect, it } from "vitest";
import { memoryChangeLabel } from "./memoryChangeLabel";

describe("memoryChangeLabel", () => {
  const now = new Date(2026, 11, 14, 9, 30);

  // 画面から人間が保存した変更は、「あなた」が変えたと日時つきで表示することを検証する
  it("人間の変更は「あなた」と日時を出す", () => {
    const change = {
      before: "",
      after: "a",
      by: { kind: "human" as const },
      at: new Date(2026, 11, 14, 8, 5).toISOString(),
    };

    expect(memoryChangeLabel(change, now)).toBe("今日 8:05 にあなたが変更");
  });

  // 実行の出力による変更は、どの実行か（実行 ID）を日時つきで表示することを検証する
  it("実行の変更は実行IDと日時を出す", () => {
    const change = {
      before: "a",
      after: "b",
      by: { kind: "run" as const, runId: "run-1" },
      at: new Date(2026, 11, 13, 18, 0).toISOString(),
    };

    expect(memoryChangeLabel(change, now)).toBe("昨日 18:00 に実行（run-1）が変更");
  });
});
