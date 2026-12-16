import type { LiveOutput } from "../runs/liveOutput";
import type { JsonRunStore } from "../runs/runStore";
import { type Runner, runTask } from "../runs/runTask";
import type { TaskMemoryStore } from "./taskMemory";
import type { Worktrees } from "../runs/worktree";
import { isDue, scheduledTimeToday } from "./schedule";
import type { AgentName, JsonTaskStore } from "./taskStore";

export type RunDueTasksDeps = {
  taskStore: JsonTaskStore;
  runStore: JsonRunStore;
  runners: Record<AgentName, Runner>;
  memoryStore?: TaskMemoryStore;
  liveOutput?: LiveOutput;
  // worktree で動かすタスクの worktree を作る
  worktrees?: Worktrees;
};

// 時刻が来たかどうかは巡回を始めた時刻（now）で決める。前の実行を待つあいだに時間が過ぎるので、開始時刻は始めるときの時計で残す
export async function runDueTasks(
  deps: RunDueTasksDeps,
  now: Date,
  clock: () => Date = () => new Date(),
): Promise<void> {
  for (const task of await deps.taskStore.list()) {
    if (!task.schedule) {
      continue;
    }
    const latest = await deps.runStore.latestByTask(task.id);
    const lastRunAt = latest ? new Date(latest.startedAt) : undefined;
    if (isDue(task.schedule, lastRunAt, now, task.repeat)) {
      await runTask(
        task,
        {
          runStore: deps.runStore,
          runner: deps.runners[task.agent ?? "claude"],
          memoryStore: deps.memoryStore,
          liveOutput: deps.liveOutput,
          worktrees: deps.worktrees,
        },
        clock(),
        scheduledTimeToday(task.schedule, now, task.repeat),
      );
    }
  }
}
