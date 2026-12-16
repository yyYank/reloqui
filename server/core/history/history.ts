import { runBody } from "../inbox/inbox";
import { outcomeOf } from "../runs/outcome";
import type { JsonRunStore, Run } from "../runs/runStore";
import type { JsonProjectStore } from "../projects/projectStore";
import { runProjectId } from "../projects/taskProject";
import type { JsonTaskStore } from "../schedules/taskStore";
import type { Worktree } from "../runs/worktree";

export type HistoryState = "running" | "done" | "needs-review" | "failed";

export type HistoryEntry = {
  id: string;
  title: string;
  state: HistoryState;
  archived: boolean;
  body: string;
  // 属する Project。null は未分類（Inbox と同じく、実行のタスクからたどる）
  projectId: string | null;
  // worktree で動いた実行の、ブランチと場所
  worktree?: Worktree;
  startedAt: string;
  finishedAt?: string;
};

export function stateOf(run: Run): HistoryState {
  if (run.status === "succeeded") {
    return outcomeOf(run);
  }
  return run.status;
}

// Inbox と違い、アーカイブ済みや実行中も含めたすべての実行を返す
export async function listHistory(
  taskStore: JsonTaskStore,
  runStore: JsonRunStore,
  projectStore: JsonProjectStore,
): Promise<HistoryEntry[]> {
  const tasks = await taskStore.list();
  const projects = await projectStore.list();
  const entries = (await runStore.list()).map(
    (run): HistoryEntry => ({
      id: run.id,
      title: tasks.find((task) => task.id === run.taskId)?.title ?? "削除されたタスク",
      state: stateOf(run),
      archived: run.archivedAt !== undefined,
      body: run.status === "running" ? "" : runBody(run),
      projectId: runProjectId(run.taskId, tasks, projects),
      ...(run.worktree && { worktree: run.worktree }),
      startedAt: run.startedAt,
      ...(run.finishedAt && { finishedAt: run.finishedAt }),
    }),
  );
  return entries.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}
