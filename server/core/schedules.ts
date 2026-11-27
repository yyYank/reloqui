import { stat } from "node:fs/promises";
import { type Outcome, parseOutcome, stripStatusLine } from "./outcome";
import type { JsonRunStore, Run } from "./runStore";
import type { AgentName, JsonTaskStore, NewTask, Task } from "./taskStore";

const agentNames: AgentName[] = ["claude", "codex"];

export type ScheduleEntry = Task & {
  agent: AgentName;
  lastRun?: Pick<Run, "status" | "startedAt"> & { outcome?: Outcome; body?: string };
};

export async function listSchedules(taskStore: JsonTaskStore, runStore: JsonRunStore): Promise<ScheduleEntry[]> {
  const entries: ScheduleEntry[] = [];
  for (const task of await taskStore.list()) {
    if (!task.schedule) {
      continue;
    }
    const latest = await runStore.latestByTask(task.id);
    entries.push({
      ...task,
      agent: task.agent ?? "claude",
      ...(latest && { lastRun: toLastRun(latest) }),
    });
  }
  return entries;
}

function toLastRun(run: Run): ScheduleEntry["lastRun"] {
  if (run.status === "succeeded") {
    const output = run.output ?? "";
    return {
      status: run.status,
      outcome: parseOutcome(output),
      startedAt: run.startedAt,
      body: stripStatusLine(output),
    };
  }
  return { status: run.status, startedAt: run.startedAt, body: run.error };
}

function isTime(value: unknown): value is string {
  const match = typeof value === "string" ? /^(\d{2}):(\d{2})$/.exec(value) : null;
  return match !== null && Number(match[1]) < 24 && Number(match[2]) < 60;
}

function isFilled(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

export function parseNewSchedule(body: unknown): NewTask | undefined {
  const { title, prompt, schedule, agent, cwd } = (body ?? {}) as Record<string, unknown>;
  if (!isFilled(title) || !isFilled(prompt) || !isTime(schedule) || !isFilled(cwd)) {
    return undefined;
  }
  if (!agentNames.includes(agent as AgentName)) {
    return undefined;
  }
  return {
    title,
    prompt,
    schedule,
    agent: agent as AgentName,
    cwd,
  };
}

export async function isDirectory(path: string | undefined): Promise<boolean> {
  return path !== undefined && (await stat(path).catch(() => undefined))?.isDirectory() === true;
}
