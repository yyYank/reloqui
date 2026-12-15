import type { Exec } from "../runs/exec";
import { type Project, projectPath } from "../projects/projectStore";

export type ProjectState = {
  project: Project;
  sections: { label: string; text: string }[];
};

export type RecentRun = { title: string; state: string; body: string };

// 提案のための材料は reloqui 自身が読み取り専用のコマンドで集め、エージェントには判断だけをさせる
const stateCommands: { label: string; command: string; args: string[] }[] = [
  { label: "git status", command: "git", args: ["status", "--short", "--branch"] },
  { label: "最近のコミット", command: "git", args: ["log", "-5", "--oneline"] },
  {
    label: "オープンなPR",
    command: "gh",
    args: [
      "pr",
      "list",
      "--state",
      "open",
      "--limit",
      "20",
      "--json",
      "number,title,isDraft,reviewDecision,updatedAt,url",
    ],
  },
  {
    label: "オープンなIssue",
    command: "gh",
    args: ["issue", "list", "--state", "open", "--limit", "20", "--json", "number,title,updatedAt,url"],
  },
];

const commandTimeoutMs = 60_000;
const maxBodyLength = 2_000;

export async function collectProjectState(project: Project, exec: Exec): Promise<ProjectState> {
  const sections: ProjectState["sections"] = [];
  for (const { label, command, args } of stateCommands) {
    try {
      const { stdout } = await exec(command, args, "", { cwd: projectPath(project), timeoutMs: commandTimeoutMs });
      sections.push({ label, text: stdout.trim() });
    } catch (error) {
      sections.push({ label, text: `取得できませんでした: ${error instanceof Error ? error.message : String(error)}` });
    }
  }
  return { project, sections };
}

export function suggestionPrompt(states: ProjectState[], recentRuns: RecentRun[]): string {
  const projects = states
    .map(({ project, sections }) =>
      [
        `## ${project.name}`,
        `projectId: ${project.id}`,
        `path: ${projectPath(project)}`,
        ...sections.map(({ label, text }) => `### ${label}\n${text || "(なし)"}`),
      ].join("\n"),
    )
    .join("\n\n");
  const runs = recentRuns
    .map(({ title, state, body }) => `- ${title}（${state}）\n${body.slice(0, maxBodyLength)}`)
    .join("\n");

  return `あなたは reloqui の提案係です。人間が次に頼むべき仕事を見つけて提案してください。
これは提案だけの依頼です。ファイルや外部サービス（GitHub、Notion など）は一切変更せず、コマンドも実行しないでください。

# プロジェクトの状態
${projects || "(登録されたプロジェクトはありません)"}

# 最近の実行（失敗・要確認を含む）
${runs || "(なし)"}

# 出力の形
- 止まっているPR、失敗した実行の立て直し、放置されたIssue など、人間が次のプロンプトを考えなくて済む提案を、重要な順に最大5件にしてください。
- 提案することがなければ空の配列にしてください。
- 出力の最後に、次の形の \`\`\`json ブロックを1つだけ書いてください。prompt はそのまま別のエージェントに渡して実行できる指示文にしてください。

\`\`\`json
[{ "projectId": "上の projectId", "title": "短い見出し", "reason": "なぜ今これをやるべきか", "prompt": "実行する指示文" }]
\`\`\``;
}
