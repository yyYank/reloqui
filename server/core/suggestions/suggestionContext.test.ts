import { describe, expect, it } from "vitest";
import { collectProjectState, suggestionPrompt } from "./suggestionContext";

describe("collectProjectState", () => {
  const project = { id: "p1", name: "reloqui", folders: [{ name: "reloqui", path: "/work/reloqui" }] };

  // プロジェクトのフォルダで git と gh を読み取り専用で呼び、取れなかったものは理由を残すことを検証する
  it("git と gh の状態を集める", async () => {
    const calls: string[] = [];
    const state = await collectProjectState(project, async (command, args, _input, options) => {
      calls.push(`${options.cwd}: ${command} ${args.join(" ")}`);
      if (command === "gh" && args[0] === "issue") {
        throw new Error("gh: not logged in");
      }
      return { stdout: `${command} ${args[0]} の結果` };
    });

    expect(calls).toEqual([
      "/work/reloqui: git status --short --branch",
      "/work/reloqui: git log -5 --oneline",
      "/work/reloqui: gh pr list --state open --limit 20 --json number,title,isDraft,reviewDecision,updatedAt,url",
      "/work/reloqui: gh issue list --state open --limit 20 --json number,title,updatedAt,url",
    ]);
    expect(state).toEqual({
      project,
      sections: [
        { label: "git status", text: "git status の結果" },
        { label: "最近のコミット", text: "git log の結果" },
        { label: "オープンなPR", text: "gh pr の結果" },
        { label: "オープンなIssue", text: "取得できませんでした: gh: not logged in" },
      ],
    });
  });
});

describe("suggestionPrompt", () => {
  // 指示文に、プロジェクトの状態・最近の実行・出力の形と、変更しない約束が入ることを検証する
  it("材料と出力の形を指示文にまとめる", () => {
    const prompt = suggestionPrompt(
      [
        {
          project: { id: "p1", name: "reloqui", folders: [{ name: "reloqui", path: "/work/reloqui" }] },
          sections: [{ label: "オープンなPR", text: "#12 検索の改善" }],
        },
      ],
      [{ title: "Notionタスク同期", state: "needs-review", body: "モードを指定してください" }],
    );

    expect(prompt).toContain("projectId: p1");
    expect(prompt).toContain("#12 検索の改善");
    expect(prompt).toContain("Notionタスク同期");
    expect(prompt).toContain("モードを指定してください");
    expect(prompt).toContain("```json");
    expect(prompt).toContain("変更");
  });
});
