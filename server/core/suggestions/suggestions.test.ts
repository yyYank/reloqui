import { describe, expect, it } from "vitest";
import { parseSuggestions } from "./suggestions";

describe("parseSuggestions", () => {
  const targets = [{ projectId: "p1", folders: ["/work/reloqui"] }];

  // 出力の最後の json ブロックから、登録済みプロジェクトへの、そのプロジェクトで動かせるフォルダを指した提案だけを取り出すことを検証する
  it("json ブロックから提案を取り出す", () => {
    const output = [
      "調べた結果です。",
      "```json",
      JSON.stringify([
        {
          projectId: "p1",
          cwd: "/work/reloqui",
          title: "PR #12 をレビューする",
          reason: "3日止まっている",
          prompt: "PR #12 をレビューして",
        },
        { projectId: "unknown", cwd: "/work/reloqui", title: "x", reason: "y", prompt: "z" },
        { projectId: "p1", cwd: "/work/reloqui", title: "", reason: "空のタイトル", prompt: "z" },
        { projectId: "p1", cwd: "/elsewhere", title: "別の場所", reason: "Project のフォルダではない", prompt: "z" },
        { projectId: "p1", title: "場所なし", reason: "動かすフォルダがない", prompt: "z" },
      ]),
      "```",
    ].join("\n");

    expect(parseSuggestions(output, targets)).toEqual([
      {
        projectId: "p1",
        cwd: "/work/reloqui",
        title: "PR #12 をレビューする",
        reason: "3日止まっている",
        prompt: "PR #12 をレビューして",
      },
    ]);
  });

  // json ブロックがない、または壊れているときは提案なしにすることを検証する
  it("json がなければ空にする", () => {
    expect(parseSuggestions("提案はありません", targets)).toEqual([]);
    expect(parseSuggestions("```json\n[{]\n```", targets)).toEqual([]);
  });

  // 提案は最大5件までにすることを検証する
  it("提案は5件までにする", () => {
    const many = Array.from({ length: 7 }, (_, i) => ({
      projectId: "p1",
      cwd: "/work/reloqui",
      title: `t${i}`,
      reason: "r",
      prompt: "p",
    }));

    expect(parseSuggestions(`\`\`\`json\n${JSON.stringify(many)}\n\`\`\``, targets)).toHaveLength(5);
  });
});
