import { type HistoryState, stateOf } from "../history/history";
import type { JsonProjectStore } from "../projects/projectStore";
import { runProjectId } from "../projects/taskProject";
import { defaultTimeoutMs } from "../runs/exec";
import type { JsonRunStore, Run } from "../runs/runStore";
import type { AgentName, JsonTaskStore, Task } from "../schedules/taskStore";
import { SUGGEST_TASK_ID, SUGGEST_TITLE } from "../suggestions/suggestionStore";

type ActivityRun = {
  id: string;
  // 今日の帯で、同じ仕事の実行を 1 行にまとめるために使う
  taskId: string;
  title: string;
  // 属する Project。null は未分類（Inbox・History と同じく、実行のタスクからたどる）
  projectId: string | null;
  startedAt: string;
};

// agent は、実行中にタスクを削除したときだけ null
export type RunningRun = ActivityRun & { agent: AgentName | null };
export type FinishedRun = ActivityRun & { state: Exclude<HistoryState, "running">; finishedAt: string };

export type Activity = {
  running: RunningRun[];
  today: FinishedRun[];
  timeoutMinutes: number;
};

export type ActivityDeps = {
  taskStore: JsonTaskStore;
  runStore: JsonRunStore;
  projectStore: JsonProjectStore;
};

function titleOf(taskId: string, tasks: Task[]): string {
  return taskId === SUGGEST_TASK_ID
    ? SUGGEST_TITLE
    : (tasks.find((task) => task.id === taskId)?.title ?? "削除されたタスク");
}

// 提案を作る実行は、タスクを持たず、いつも codex で動く
function agentOf(taskId: string, tasks: Task[]): AgentName | null {
  if (taskId === SUGGEST_TASK_ID) {
    return "codex";
  }
  const task = tasks.find((t) => t.id === taskId);
  return task ? (task.agent ?? "claude") : null;
}

function isSameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

// 画面が数秒ごとに取り直すので、実行の本文は返さない。どちらも始まった順に並べる
export async function getActivity(
  { taskStore, runStore, projectStore }: ActivityDeps,
  now = new Date(),
): Promise<Activity> {
  const tasks = await taskStore.list();
  const projects = await projectStore.list();
  const runs = (await runStore.list()).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const common = (run: Run): ActivityRun => ({
    id: run.id,
    taskId: run.taskId,
    title: titleOf(run.taskId, tasks),
    projectId: runProjectId(run.taskId, tasks, projects),
    startedAt: run.startedAt,
  });
  return {
    running: runs
      .filter((run) => run.status === "running")
      .map((run) => ({ ...common(run), agent: agentOf(run.taskId, tasks) })),
    today: runs.flatMap((run) => {
      const state = stateOf(run);
      return state !== "running" && run.finishedAt && isSameDay(new Date(run.startedAt), now)
        ? [{ ...common(run), state, finishedAt: run.finishedAt }]
        : [];
    }),
    // どのランナーも打ち切りの時間を変えていないので、実行ごとには返さない
    timeoutMinutes: defaultTimeoutMs / 60_000,
  };
}
