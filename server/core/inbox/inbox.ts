import { outcomeOf, stripStatusLine } from "../runs/outcome";
import type { JsonProjectStore } from "../projects/projectStore";
import type { JsonRunStore, Run } from "../runs/runStore";
import { isCommand } from "../runs/commandRunner";
import { type JsonSuggestionStore, SUGGEST_TASK_ID, type Suggestion } from "../suggestions/suggestionStore";
import type { JsonTaskStore } from "../schedules/taskStore";

// 人間に見せる実行の本文。成功なら申告の行を除いた出力、失敗ならエラー
export function runBody(run: Run): string {
  return run.status === "succeeded" ? stripStatusLine(run.output ?? "") : (run.error ?? "");
}

export type InboxEntry = {
  id: string;
  kind: "run" | "suggestion";
  title: string;
  status: "needs-review" | "done" | "suggestion";
  body: string;
  // 前回の結果を添えて続きを頼めるか。AI を介さないシェルの実行では頼めない
  canContinue: boolean;
  // この実行がタスクの記憶を置き換えたとき true。それ以外は持たない
  memoryUpdated?: true;
  startedAt: string;
  finishedAt: string;
};

export type InboxDeps = {
  taskStore: JsonTaskStore;
  runStore: JsonRunStore;
  suggestionStore: JsonSuggestionStore;
  projectStore: JsonProjectStore;
};

function suggestionBody(suggestion: Suggestion, projectLabel: string): string {
  return `${suggestion.reason}\n\n**プロジェクト**: ${projectLabel}\n\n**実行する指示文**\n\n${suggestion.prompt}`;
}

// 終わった実行（アーカイブ済みを除く）と未対応の提案を新しい順に並べる。
// 失敗や、エージェントが done と申告していないものは要確認にする。提案を作った実行は、失敗したときだけ出す
export async function listInbox({
  taskStore,
  runStore,
  suggestionStore,
  projectStore,
}: InboxDeps): Promise<InboxEntry[]> {
  const tasks = await taskStore.list();
  const projects = await projectStore.list();
  const entries: InboxEntry[] = [];
  for (const run of await runStore.list()) {
    if (run.status === "running" || !run.finishedAt || run.archivedAt) {
      continue;
    }
    const isSuggestRun = run.taskId === SUGGEST_TASK_ID;
    if (isSuggestRun && run.status === "succeeded") {
      continue;
    }
    const task = tasks.find((t) => t.id === run.taskId);
    entries.push({
      id: run.id,
      kind: "run",
      title: isSuggestRun ? "次の一手の提案" : (task?.title ?? "削除されたタスク"),
      status: run.status === "succeeded" ? outcomeOf(run) : "needs-review",
      body: runBody(run),
      canContinue: !isCommand(task?.agent),
      ...(run.memoryUpdated && { memoryUpdated: true as const }),
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
    });
  }
  for (const suggestion of await suggestionStore.list()) {
    if (suggestion.archivedAt) {
      continue;
    }
    const project = projects.find((p) => p.id === suggestion.projectId);
    entries.push({
      id: suggestion.id,
      kind: "suggestion",
      title: suggestion.title,
      status: "suggestion",
      body: suggestionBody(suggestion, project ? `${project.name}（${project.path}）` : "削除されたプロジェクト"),
      canContinue: true,
      startedAt: suggestion.createdAt,
      finishedAt: suggestion.createdAt,
    });
  }
  return entries.sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));
}
