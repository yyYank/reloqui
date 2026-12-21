import type { LastRun } from "./lastRunLabel";
import type { Repeat } from "./repeatLabel";

export type AgentName = "claude" | "codex" | "ollama" | "command";

export type McpServer = { name: string; url: string };

// ollama ランナーの設定。中身は server/core/schedules/ollamaSettings.ts と同じ
export type OllamaSettings = {
  model: string;
  baseUrl: string;
  mcpServers: McpServer[];
  blockOutbound: boolean;
  // codex を動かす前に reloqui が動かすコマンド。出力を指示文に添える
  readFirst?: string;
};

// server/core/schedules/ollamaSettings.ts の既定値と揃える
export const defaultOllamaSettings: OllamaSettings = {
  model: "gpt-oss:20b",
  baseUrl: "http://127.0.0.1:11434",
  mcpServers: [{ name: "notion", url: "https://mcp.notion.com/mcp" }],
  blockOutbound: true,
};

export type ScheduleEntry = {
  id: string;
  title: string;
  prompt: string;
  schedule: string;
  agent: AgentName;
  cwd?: string;
  repeat: Repeat;
  ollama?: OllamaSettings;
  // 属する Project。null は未分類
  projectId?: string | null;
  // 実行のたびに worktree を作り、その中で動かす
  worktree?: boolean;
  // CLI を動かすときに足す環境変数。AI のランナーだけ
  variables?: Record<string, string>;
  // claude で確認なしに使ってよいツール
  allowedTools?: string[];
  // 停止中。時刻が来ても動かない
  paused?: boolean;
  lastRun?: LastRun;
};

// 環境変数の入力欄の 1 行
export type VariableRow = { name: string; value: string };

export type ScheduleForm = {
  title: string;
  prompt: string;
  schedule: string;
  agent: AgentName;
  cwd: string;
  repeat: Repeat;
  // ランナーを切り替えても入力した値を失わないよう、ollama 以外でも持っておく
  ollama: OllamaSettings;
  // 属する Project。null は未分類
  projectId: string | null;
  // 実行のたびに worktree を作り、その中で動かす。command では使わない
  worktree: boolean;
  // 環境変数。ランナーを切り替えても入力した値を失わないよう、command でも持っておく
  variables: VariableRow[];
  // claude の許可するツール。1 行に 1 つ。ランナーを切り替えても入力した値を失わないよう、ほかのランナーでも持っておく
  allowedTools: string;
};

export const emptyForm: ScheduleForm = {
  title: "",
  prompt: "",
  schedule: "09:00",
  agent: "codex",
  cwd: "",
  repeat: { type: "daily" },
  ollama: defaultOllamaSettings,
  projectId: null,
  worktree: false,
  variables: [],
  allowedTools: "",
};

export function toForm(entry: ScheduleEntry): ScheduleForm {
  return {
    title: entry.title,
    prompt: entry.prompt,
    schedule: entry.schedule,
    agent: entry.agent,
    cwd: entry.cwd ?? "",
    repeat: entry.repeat,
    ollama: entry.ollama ?? defaultOllamaSettings,
    projectId: entry.projectId ?? null,
    worktree: entry.worktree === true,
    variables: Object.entries(entry.variables ?? {}).map(([name, value]) => ({ name, value })),
    allowedTools: (entry.allowedTools ?? []).join("\n"),
  };
}

// サーバーへは環境変数を名前と値の組にして送る。名前が空の行は送らない。名前が使えるかはサーバーで確かめる
export function toRequest(
  form: ScheduleForm,
): Omit<ScheduleForm, "variables" | "allowedTools"> & { variables: Record<string, string>; allowedTools: string[] } {
  const variables = Object.fromEntries(
    form.variables.map(({ name, value }) => [name.trim(), value] as const).filter(([name]) => name !== ""),
  );
  // 許可するツールは 1 行に 1 つ。空の行は送らない
  const allowedTools = form.allowedTools
    .split("\n")
    .map((tool) => tool.trim())
    .filter((tool) => tool !== "");
  return { ...form, variables, allowedTools };
}

export function addVariable(rows: VariableRow[]): VariableRow[] {
  return [...rows, { name: "", value: "" }];
}

export function updateVariable(rows: VariableRow[], index: number, patch: Partial<VariableRow>): VariableRow[] {
  return rows.map((row, i) => (i === index ? { ...row, ...patch } : row));
}

export function removeVariable(rows: VariableRow[], index: number): VariableRow[] {
  return rows.filter((_, i) => i !== index);
}

export function addMcpServer(servers: McpServer[]): McpServer[] {
  return [...servers, { name: "", url: "" }];
}

export function updateMcpServer(servers: McpServer[], index: number, patch: Partial<McpServer>): McpServer[] {
  return servers.map((server, i) => (i === index ? { ...server, ...patch } : server));
}

export function removeMcpServer(servers: McpServer[], index: number): McpServer[] {
  return servers.filter((_, i) => i !== index);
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
