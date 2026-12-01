import type { LastRun } from "./lastRunLabel";
import type { Repeat } from "./repeatLabel";

export type AgentName = "claude" | "codex" | "ollama" | "command";

export type ScheduleEntry = {
  id: string;
  title: string;
  prompt: string;
  schedule: string;
  agent: AgentName;
  cwd?: string;
  repeat: Repeat;
  lastRun?: LastRun;
};

export type ScheduleForm = {
  title: string;
  prompt: string;
  schedule: string;
  agent: AgentName;
  cwd: string;
  repeat: Repeat;
};

export const emptyForm: ScheduleForm = {
  title: "",
  prompt: "",
  schedule: "09:00",
  agent: "codex",
  cwd: "",
  repeat: { type: "daily" },
};

export function toForm(entry: ScheduleEntry): ScheduleForm {
  return {
    title: entry.title,
    prompt: entry.prompt,
    schedule: entry.schedule,
    agent: entry.agent,
    cwd: entry.cwd ?? "",
    repeat: entry.repeat,
  };
}

export function duplicateForm(form: ScheduleForm): ScheduleForm {
  return { ...form, title: `${form.title}（コピー）` };
}

export function isCommand(agent: AgentName): boolean {
  return agent === "command";
}

// command を選んだときは AI への指示文ではなく、そのまま動かすコマンドを書く
export function promptLabel(agent: AgentName): string {
  return isCommand(agent) ? "コマンド" : "指示文";
}
