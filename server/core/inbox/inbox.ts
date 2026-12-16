import { outcomeOf, stripStatusLine } from "../runs/outcome";
import { type JsonProjectStore, projectPath } from "../projects/projectStore";
import { runProjectId, suggestionProjectId } from "../projects/taskProject";
import type { JsonRunStore, Run } from "../runs/runStore";
import { isCommand } from "../runs/commandRunner";
import type { TaskMemoryStore } from "../schedules/taskMemory";
import {
  type JsonSuggestionStore,
  SUGGEST_TASK_ID,
  SUGGEST_TITLE,
  type Suggestion,
} from "../suggestions/suggestionStore";
import type { JsonTaskStore } from "../schedules/taskStore";

// 画面に見せる worktree。元のリポジトリは見せず、片付けたかどうかを添える
export type WorktreeView = { path: string; branch: string; removed?: true };

export function worktreeView(run: Run): { worktree: WorktreeView } | undefined {
  return (
    run.worktree && {
      worktree: {
        path: run.worktree.path,
        branch: run.worktree.branch,
        ...(run.worktreeRemovedAt && { removed: true as const }),
      },
    }
  );
}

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
  // この実行による記憶の変更。履歴から消えた（元に戻した・古くなった）ときは持たない
  memoryChange?: { before: string; after: string };
  // 属する Project。null は未分類
  projectId: string | null;
  // worktree で動いた実行の、ブランチと場所
  worktree?: WorktreeView;
  startedAt: string;
  finishedAt: string;
};

export type InboxDeps = {
  taskStore: JsonTaskStore;
  runStore: JsonRunStore;
  suggestionStore: JsonSuggestionStore;
  projectStore: JsonProjectStore;
  memoryStore?: TaskMemoryStore;
};

function suggestionBody(suggestion: Suggestion, projectLabel: string): string {
  return `${suggestion.reason}\n\n**プロジェクト**: ${projectLabel}\n\n**実行する指示文**\n\n${suggestion.prompt}`;
}

// 実行による記憶の前後を履歴から引く。元に戻した・古くなって履歴から消えたときは、印だけにする
async function memoryChangeOf(
  memoryStore: TaskMemoryStore | undefined,
  run: Run,
): Promise<{ memoryChange: { before: string; after: string } } | undefined> {
  const change = (await memoryStore?.changes(run.taskId))?.find((c) => c.by.kind === "run" && c.by.runId === run.id);
  return change && { memoryChange: { before: change.before, after: change.after } };
}

// 終わった実行（アーカイブ済みを除く）と未対応の提案を新しい順に並べる。
// 失敗や、エージェントが done と申告していないものは要確認にする。提案を作った実行は、失敗したときだけ出す
export async function listInbox({
  taskStore,
  runStore,
  suggestionStore,
  projectStore,
  memoryStore,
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
      title: isSuggestRun ? SUGGEST_TITLE : (task?.title ?? "削除されたタスク"),
      status: run.status === "succeeded" ? outcomeOf(run) : "needs-review",
      body: runBody(run),
      canContinue: !isCommand(task?.agent),
      projectId: runProjectId(run.taskId, tasks, projects),
      ...(run.memoryUpdated && { memoryUpdated: true as const }),
      ...(run.memoryUpdated && (await memoryChangeOf(memoryStore, run))),
      ...worktreeView(run),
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
      body: suggestionBody(
        suggestion,
        project ? `${project.name}（${suggestion.cwd ?? projectPath(project)}）` : "削除されたプロジェクト",
      ),
      canContinue: true,
      projectId: suggestionProjectId(suggestion.projectId, projects),
      startedAt: suggestion.createdAt,
      finishedAt: suggestion.createdAt,
    });
  }
  return entries.sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));
}
