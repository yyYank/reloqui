import type { Project } from "../projects/projectStore";
import { projectIdOf } from "../projects/taskProject";
import type { JsonRunStore } from "../runs/runStore";
import { defaultOllamaSettings } from "../schedules/ollamaSettings";
import { parseTaskFields, type ScheduleEntry, toLastRun } from "../schedules/schedules";
import type { AgentName, JsonTaskStore, NewTask, Task } from "../schedules/taskStore";

// 手動実行。時刻と繰り返しを持たず、人が「実行」を押したときだけ動く
export type ManualEntry = Task & {
  agent: AgentName;
  projectId: string | null;
  lastRun?: ScheduleEntry["lastRun"];
};

export async function listManual(
  taskStore: JsonTaskStore,
  runStore: JsonRunStore,
  projects: Project[],
): Promise<ManualEntry[]> {
  const entries: ManualEntry[] = [];
  for (const task of await taskStore.list()) {
    if (!task.manual) {
      continue;
    }
    const latest = await runStore.latestByTask(task.id);
    entries.push({
      ...task,
      agent: task.agent ?? "claude",
      projectId: projectIdOf(task, projects),
      ...(task.agent === "ollama" && { ollama: task.ollama ?? defaultOllamaSettings }),
      ...(latest && { lastRun: toLastRun(latest) }),
    });
  }
  return entries;
}

// 時刻と繰り返しは受け取らない。印の manual を付けて、定期実行と見分ける
export function parseNewManual(body: unknown): NewTask | undefined {
  const fields = parseTaskFields(body);
  return fields && { ...fields, manual: true };
}
