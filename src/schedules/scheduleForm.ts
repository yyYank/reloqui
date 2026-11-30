import type { LastRun } from "./lastRunLabel";
import type { Repeat } from "./repeatLabel";

export type AgentName = "claude" | "codex" | "sh" | "bash" | "zsh";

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

const shellNames: AgentName[] = ["sh", "bash", "zsh"];

export function isShell(agent: AgentName): boolean {
  return shellNames.includes(agent);
}

// シェルを選んだときは AI への指示文ではなく、そのまま動かすコマンドを書く
export function promptLabel(agent: AgentName): string {
  return isShell(agent) ? "コマンド" : "指示文";
}
