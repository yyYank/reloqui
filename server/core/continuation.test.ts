import { describe, expect, it } from "vitest";
import { continuationPrompt } from "./continuation";

describe("continuationPrompt", () => {
  // 元の指示文と前回の結果を添えて、続きを進める指示文を作ることを検証する
  it("元の指示文と前回の結果から続きの指示文を作る", () => {
    const prompt = continuationPrompt("同期して", "モードを指定してください");

    expect(prompt).toBe(
      "同期して\n\n---\n前回の実行結果:\nモードを指定してください\n\n---\n前回の続きを進めてください。",
    );
  });

  // 追加の指示があれば末尾に添えることを検証する
  it("追加の指示を末尾に添える", () => {
    const prompt = continuationPrompt("同期して", "モードを指定してください", "edit モードで進めて");

    expect(prompt.endsWith("前回の続きを進めてください。\n\n追加の指示:\nedit モードで進めて")).toBe(true);
  });
});
