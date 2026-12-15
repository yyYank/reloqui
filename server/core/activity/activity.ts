import { type HistoryState, stateOf } from "../history/history";
import type { JsonProjectStore, Project } from "../projects/projectStore";
import { projectIdOf, runProjectId } from "../projects/taskProject";
import { defaultTimeoutMs } from "../runs/exec";
import type { JsonRunStore, Run } from "../runs/runStore";
import { isDue, scheduledTimeToday } from "../schedules/schedule";
import type { AgentName, JsonTaskStore, Task } from "../schedules/taskStore";
import type { JsonSettingsStore } from "../settings/settingsStore";
import { suggestionFolder } from "../suggestions/runSuggestions";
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

// 今日これから動く、または時刻が来て順番を待っている定期実行
export type PlannedRun = { taskId: string; title: string; projectId: string | null; scheduledAt: string };

export type Activity = {
  planned: PlannedRun[];
  queued: PlannedRun[];
  running: RunningRun[];
  today: FinishedRun[];
  timeoutMinutes: number;
};

export type ActivityDeps = {
  taskStore: JsonTaskStore;
  runStore: JsonRunStore;
  projectStore: JsonProjectStore;
  settingsStore: JsonSettingsStore;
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

function lastRunAt(taskId: string, runs: Run[]): Date | undefined {
  const latest = runs.filter((run) => run.taskId === taskId).at(-1);
  return latest && new Date(latest.startedAt);
}

type Schedules = { planned: PlannedRun[]; queued: PlannedRun[] };

// 時刻の前なら予定、過ぎていて巡回がまだ動かしていなければ順番待ち。動かすかどうかの判定は巡回と同じ isDue を使う
function taskSchedules(tasks: Task[], projects: Project[], runs: Run[], now: Date): Schedules {
  const planned: PlannedRun[] = [];
  const queued: PlannedRun[] = [];
  for (const task of tasks) {
    const scheduledAt = task.schedule && scheduledTimeToday(task.schedule, now, task.repeat);
    if (!task.schedule || !scheduledAt) {
      continue;
    }
    const entry = {
      taskId: task.id,
      title: task.title,
      projectId: projectIdOf(task, projects),
      scheduledAt: scheduledAt.toISOString(),
    };
    if (now < scheduledAt) {
      planned.push(entry);
    } else if (isDue(task.schedule, lastRunAt(task.id, runs), now, task.repeat)) {
      queued.push(entry);
    }
  }
  return { planned, queued };
}

// 提案を作る実行の予定。過ぎた時刻の分は 1 回の実行でまとめて済むので、順番待ちはいちばん早い時刻の 1 件にする
function suggestionSchedules(times: string[], runs: Run[], now: Date): Schedules {
  const entries = (selected: string[]): PlannedRun[] =>
    selected
      .flatMap((time) => scheduledTimeToday(time, now) ?? [])
      .sort((a, b) => a.getTime() - b.getTime())
      .map((scheduledAt) => ({
        taskId: SUGGEST_TASK_ID,
        title: SUGGEST_TITLE,
        projectId: null,
        scheduledAt: scheduledAt.toISOString(),
      }));
  const lastRun = lastRunAt(SUGGEST_TASK_ID, runs);
  return {
    planned: entries(times).filter((entry) => now < new Date(entry.scheduledAt)),
    queued: entries(times.filter((time) => isDue(time, lastRun, now))).slice(0, 1),
  };
}

function isSameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

// 画面が数秒ごとに取り直すので、実行の本文は返さない。どちらも始まった順に並べる
export async function getActivity(
  { taskStore, runStore, projectStore, settingsStore }: ActivityDeps,
  now = new Date(),
): Promise<Activity> {
  const tasks = await taskStore.list();
  const projects = await projectStore.list();
  const recorded = await runStore.list();
  const runs = [...recorded].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const { suggestions } = await settingsStore.get();
  const scheduled = taskSchedules(tasks, projects, recorded, now);
  const suggesting = suggestionSchedules(
    suggestions.enabled && suggestionFolder(projects, tasks) !== undefined ? suggestions.times : [],
    recorded,
    now,
  );
  const common = (run: Run): ActivityRun => ({
    id: run.id,
    taskId: run.taskId,
    title: titleOf(run.taskId, tasks),
    projectId: runProjectId(run.taskId, tasks, projects),
    startedAt: run.startedAt,
  });
  return {
    planned: [...scheduled.planned, ...suggesting.planned].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)),
    // 巡回は定期実行を登録した順に動かし、そのあとに提案を作る
    queued: [...scheduled.queued, ...suggesting.queued],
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
