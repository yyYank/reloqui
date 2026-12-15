import type { Exec } from "../runs/exec";
import type { Project } from "../projects/projectStore";

// Project ごとの材料。フォルダ（Project のフォルダと、属するタスクの作業フォルダ）の状態と、属するタスクの最近の実行
export type ProjectState = {
  project: Project;
  folders: FolderState[];
  runs: RecentRun[];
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

export type FolderState = { path: string; sections: { label: string; text: string }[] };

export async function collectFolderState(path: string, exec: Exec): Promise<FolderState> {
  const sections: FolderState["sections"] = [];
  for (const { label, command, args } of stateCommands) {
    try {
      const { stdout } = await exec(command, args, "", { cwd: path, timeoutMs: commandTimeoutMs });
      sections.push({ label, text: stdout.trim() });
    } catch (error) {
      sections.push({ label, text: `取得できませんでした: ${error instanceof Error ? error.message : String(error)}` });
    }
  }
  return { path, sections };
}

export function suggestionPrompt(states: ProjectState[]): string {
  const projects = states
    .map(({ project, folders, runs }) =>
      [
        `## ${project.name}`,
        `projectId: ${project.id}`,
        `動かせるフォルダ: ${folders.map((folder) => folder.path).join(", ") || "(なし)"}`,
        ...folders.map(({ path, sections }) =>
          [`### フォルダ ${path}`, ...sections.map(({ label, text }) => `#### ${label}\n${text || "(なし)"}`)].join(
            "\n",
          ),
        ),
        `### 最近の実行`,
        runs.map(({ title, state, body }) => `- ${title}（${state}）\n${body.slice(0, maxBodyLength)}`).join("\n") ||
          "(なし)",
      ].join("\n"),
    )
    .join("\n\n");

  return `あなたは reloqui の提案係です。人間が次に頼むべき仕事を見つけて提案してください。
これは提案だけの依頼です。ファイルや外部サービス（GitHub、Notion など）は一切変更せず、コマンドも実行しないでください。

# プロジェクトの状態
${projects || "(登録されたプロジェクトはありません)"}

# 出力の形
- 止まっているPR、失敗した実行の立て直し、放置されたIssue など、人間が次のプロンプトを考えなくて済む提案を、重要な順に最大5件にしてください。
- 提案することがなければ空の配列にしてください。
- 出力の最後に、次の形の \`\`\`json ブロックを1つだけ書いてください。prompt はそのまま別のエージェントに渡して実行できる指示文にしてください。
- cwd には、その提案を実行するフォルダを、そのプロジェクトの「動かせるフォルダ」から1つ選んで書いてください。

\`\`\`json
[{ "projectId": "上の projectId", "cwd": "上の動かせるフォルダのどれか", "title": "短い見出し", "reason": "なぜ今これをやるべきか", "prompt": "実行する指示文" }]
\`\`\``;
}
