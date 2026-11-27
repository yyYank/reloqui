import type { LastRun } from "./lastRunLabel";

export type AgentName = "claude" | "codex";

export type ScheduleEntry = {
  id: string;
  title: string;
  prompt: string;
  schedule: string;
  agent: AgentName;
  cwd?: string;
  lastRun?: LastRun;
};

export type ScheduleForm = {
  title: string;
  prompt: string;
  schedule: string;
  agent: AgentName;
  cwd: string;
};

export const emptyForm: ScheduleForm = { title: "", prompt: "", schedule: "09:00", agent: "codex", cwd: "" };

export function toForm(entry: ScheduleEntry): ScheduleForm {
  return {
    title: entry.title,
    prompt: entry.prompt,
    schedule: entry.schedule,
    agent: entry.agent,
    cwd: entry.cwd ?? "",
  };
}

export function duplicateForm(form: ScheduleForm): ScheduleForm {
  return { ...form, title: `${form.title}（コピー）` };
}
