import type { JsonRunStore } from "../runs/runStore";
import { type Runner, runTask } from "../runs/runTask";
import type { TaskMemoryReader } from "../runs/taskMemory";
import { isDue } from "./schedule";
import type { AgentName, JsonTaskStore } from "./taskStore";

export type RunDueTasksDeps = {
  taskStore: JsonTaskStore;
  runStore: JsonRunStore;
  runners: Record<AgentName, Runner>;
  memoryStore?: TaskMemoryReader;
};

export async function runDueTasks(deps: RunDueTasksDeps, now: Date): Promise<void> {
  for (const task of await deps.taskStore.list()) {
    if (!task.schedule) {
      continue;
    }
    const latest = await deps.runStore.latestByTask(task.id);
    const lastRunAt = latest ? new Date(latest.startedAt) : undefined;
    if (isDue(task.schedule, lastRunAt, now, task.repeat)) {
      await runTask(
        task,
        { runStore: deps.runStore, runner: deps.runners[task.agent ?? "claude"], memoryStore: deps.memoryStore },
        now,
      );
    }
  }
}
