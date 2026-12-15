import { describe, expect, it } from "vitest";
import { parseSuggestions } from "./suggestions";

describe("parseSuggestions", () => {
  const projects = [{ id: "p1", name: "reloqui", folders: [{ name: "reloqui", path: "/work/reloqui" }] }];

  // 出力の最後の json ブロックから、登録済みプロジェクトへの提案だけを取り出すことを検証する
  it("json ブロックから提案を取り出す", () => {
    const output = [
      "調べた結果です。",
      "```json",
      JSON.stringify([
        { projectId: "p1", title: "PR #12 をレビューする", reason: "3日止まっている", prompt: "PR #12 をレビューして" },
        { projectId: "unknown", title: "x", reason: "y", prompt: "z" },
        { projectId: "p1", title: "", reason: "空のタイトル", prompt: "z" },
      ]),
      "```",
    ].join("\n");

    expect(parseSuggestions(output, projects)).toEqual([
      { projectId: "p1", title: "PR #12 をレビューする", reason: "3日止まっている", prompt: "PR #12 をレビューして" },
    ]);
  });

  // json ブロックがない、または壊れているときは提案なしにすることを検証する
  it("json がなければ空にする", () => {
    expect(parseSuggestions("提案はありません", projects)).toEqual([]);
    expect(parseSuggestions("```json\n[{]\n```", projects)).toEqual([]);
  });

  // 提案は最大5件までにすることを検証する
  it("提案は5件までにする", () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ projectId: "p1", title: `t${i}`, reason: "r", prompt: "p" }));

    expect(parseSuggestions(`\`\`\`json\n${JSON.stringify(many)}\n\`\`\``, projects)).toHaveLength(5);
  });
});
