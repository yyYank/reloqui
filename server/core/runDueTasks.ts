import type { JsonRunStore } from "./runStore";
import { type Agent, runTask } from "./runTask";
import { isDue } from "./schedule";
import type { AgentName, JsonTaskStore } from "./taskStore";

export type RunDueTasksDeps = {
  taskStore: JsonTaskStore;
  runStore: JsonRunStore;
  agents: Record<AgentName, Agent>;
};

export async function runDueTasks(deps: RunDueTasksDeps, now: Date): Promise<void> {
  for (const task of await deps.taskStore.list()) {
    if (!task.schedule) {
      continue;
    }
    const latest = await deps.runStore.latestByTask(task.id);
    const lastRunAt = latest ? new Date(latest.startedAt) : undefined;
    if (isDue(task.schedule, lastRunAt, now, task.repeat)) {
      await runTask(task, { runStore: deps.runStore, agent: deps.agents[task.agent ?? "claude"] }, now);
    }
  }
}
