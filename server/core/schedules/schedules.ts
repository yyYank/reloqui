import { stat } from "node:fs/promises";
import { type Outcome, outcomeOf, stripStatusLine } from "../runs/outcome";
import type { Project } from "../projects/projectStore";
import { projectIdOf } from "../projects/taskProject";
import type { JsonRunStore, Run } from "../runs/runStore";
import { defaultOllamaSettings, parseOllamaSettings } from "./ollamaSettings";
import { parseAllowedTools } from "./allowedTools";
import { parseVariables } from "./variables";
import type { Repeat } from "./schedule";
import type { AgentName, JsonTaskStore, NewTask, Task } from "./taskStore";

const agentNames: AgentName[] = ["claude", "codex", "ollama", "command"];

export type ScheduleEntry = Task & {
  agent: AgentName;
  repeat: Repeat;
  projectId: string | null;
  lastRun?: Pick<Run, "status" | "startedAt"> & { outcome?: Outcome; body?: string };
};

export async function listSchedules(
  taskStore: JsonTaskStore,
  runStore: JsonRunStore,
  projects: Project[],
): Promise<ScheduleEntry[]> {
  const entries: ScheduleEntry[] = [];
  for (const task of await taskStore.list()) {
    if (!task.schedule) {
      continue;
    }
    const latest = await runStore.latestByTask(task.id);
    entries.push({
      ...task,
      agent: task.agent ?? "claude",
      repeat: task.repeat ?? { type: "daily" },
      projectId: projectIdOf(task, projects),
      ...(task.agent === "ollama" && { ollama: task.ollama ?? defaultOllamaSettings }),
      ...(latest && { lastRun: toLastRun(latest) }),
    });
  }
  return entries;
}

export function toLastRun(run: Run): ScheduleEntry["lastRun"] {
  if (run.status === "succeeded") {
    const output = run.output ?? "";
    return {
      status: run.status,
      outcome: outcomeOf(run),
      startedAt: run.startedAt,
      body: stripStatusLine(output),
    };
  }
  return { status: run.status, startedAt: run.startedAt, body: run.error };
}

export function isTime(value: unknown): value is string {
  const match = typeof value === "string" ? /^(\d{2}):(\d{2})$/.exec(value) : null;
  return match !== null && Number(match[1]) < 24 && Number(match[2]) < 60;
}

function isFilled(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isIntegerIn(value: unknown, min: number, max: number): value is number {
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
}

// 未指定なら毎日。曜日は 0（日曜）〜6（土曜）、日にちは 1〜31
function parseRepeat(value: unknown): Repeat | undefined {
  if (value === undefined) {
    return { type: "daily" };
  }
  const repeat = value as Record<string, unknown>;
  if (repeat?.type === "daily") {
    return { type: "daily" };
  }
  if (repeat?.type === "weekdays") {
    return { type: "weekdays" };
  }
  if (repeat?.type === "weekly" && isIntegerIn(repeat.weekday, 0, 6)) {
    return { type: "weekly", weekday: repeat.weekday };
  }
  if (repeat?.type === "monthly" && isIntegerIn(repeat.day, 1, 31)) {
    return { type: "monthly", day: repeat.day };
  }
  return undefined;
}

export function parseNewSchedule(body: unknown): NewTask | undefined {
  const { schedule, repeat } = (body ?? {}) as Record<string, unknown>;
  if (!isTime(schedule)) {
    return undefined;
  }
  const parsedRepeat = parseRepeat(repeat);
  if (!parsedRepeat) {
    return undefined;
  }
  const fields = parseTaskFields(body);
  return fields && { ...fields, schedule, repeat: parsedRepeat };
}

// 定期実行と手動実行に共通する項目。時刻と繰り返しは持たない
export function parseTaskFields(body: unknown): NewTask | undefined {
  const { title, prompt, agent, cwd, projectId, worktree, variables, allowedTools } = (body ?? {}) as Record<
    string,
    unknown
  >;
  if (!isFilled(title) || !isFilled(prompt) || !isFilled(cwd)) {
    return undefined;
  }
  if (!agentNames.includes(agent as AgentName)) {
    return undefined;
  }
  // 指定がなければ未分類。登録のある Project かどうかは、呼ぶ側が確かめる
  if (projectId !== undefined && projectId !== null && !isFilled(projectId)) {
    return undefined;
  }
  // 環境変数は AI のランナーだけ。command は持たない
  const parsedVariables = agent === "command" ? {} : parseVariables(agent as AgentName, variables);
  if (!parsedVariables) {
    return undefined;
  }
  // 許可するツールは claude だけの仕組み。ほかのランナーでは持たない
  const parsedTools = agent === "claude" ? parseAllowedTools(allowedTools) : [];
  if (!parsedTools) {
    return undefined;
  }
  const task: NewTask = {
    title,
    prompt,
    agent: agent as AgentName,
    cwd,
    projectId: projectId ?? null,
    // worktree で動かすのは AI のランナーだけ。command は作業フォルダで動かす
    ...(worktree === true && agent !== "command" && { worktree: true }),
    ...(Object.keys(parsedVariables).length > 0 && { variables: parsedVariables }),
    ...(parsedTools.length > 0 && { allowedTools: parsedTools }),
  };
  if (agent !== "ollama") {
    return task;
  }
  const ollama = parseOllamaSettings((body as Record<string, unknown>).ollama);
  return ollama && { ...task, ollama };
}

export async function isDirectory(path: string | undefined): Promise<boolean> {
  return path !== undefined && (await stat(path).catch(() => undefined))?.isDirectory() === true;
}
