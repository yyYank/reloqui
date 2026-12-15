import { describe, expect, it } from "vitest";
import { collectFolderState, suggestionPrompt } from "./suggestionContext";

describe("collectFolderState", () => {
  // フォルダで git と gh を読み取り専用で呼び、取れなかったものは理由を残すことを検証する
  it("git と gh の状態を集める", async () => {
    const calls: string[] = [];
    const state = await collectFolderState("/work/reloqui", async (command, args, _input, options) => {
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
      path: "/work/reloqui",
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
  // 指示文に、Project ごとのフォルダの状態・最近の実行・出力の形（動かすフォルダを含む）と、変更しない約束が入ることを検証する
  it("Project ごとの材料と出力の形を指示文にまとめる", () => {
    const prompt = suggestionPrompt([
      {
        project: { id: "p1", name: "xxx 開発", folders: [] },
        folders: [
          { path: "/work/apps", sections: [{ label: "オープンなPR", text: "#12 検索の改善" }] },
          { path: "/work/api", sections: [{ label: "オープンなPR", text: "#34 認証の修正" }] },
        ],
        runs: [{ title: "PR の確認", state: "要確認", body: "モードを指定してください" }],
      },
      {
        project: { id: "p2", name: "採用", folders: [] },
        folders: [],
        runs: [{ title: "slack確認", state: "完了", body: "応募が 3 件" }],
      },
    ]);

    const [dev, hiring] = prompt.split("## 採用");
    expect(dev).toContain("projectId: p1");
    expect(dev).toContain("/work/apps");
    expect(dev).toContain("#12 検索の改善");
    expect(dev).toContain("/work/api");
    expect(dev).toContain("#34 認証の修正");
    expect(dev).toContain("PR の確認");
    expect(dev).toContain("モードを指定してください");
    expect(dev).not.toContain("応募が 3 件");
    expect(hiring).toContain("projectId: p2");
    expect(hiring).toContain("応募が 3 件");
    expect(prompt).toContain('"cwd"');
    expect(prompt).toContain("```json");
    expect(prompt).toContain("変更");
  });
});
