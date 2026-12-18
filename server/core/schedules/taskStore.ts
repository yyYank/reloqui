import { randomUUID } from "node:crypto";
import { readJsonArray, writeJson } from "../jsonFile";
import { type OllamaSettings, withDefaultTools } from "./ollamaSettings";
import type { Repeat } from "./schedule";

export type AgentName = "claude" | "codex" | "ollama" | "command";

export type Task = {
  id: string;
  title: string;
  prompt: string;
  // "HH:MM"。指定があれば毎日その時刻以降に実行する
  schedule?: string;
  // 未指定なら毎日
  repeat?: Repeat;
  agent?: AgentName;
  // エージェントを動かす作業フォルダ。未指定ならホーム
  cwd?: string;
  // agent が ollama のときだけ持つ。未指定なら既定値
  ollama?: OllamaSettings;
  // 属する Project。null は未分類。項目がないのは、Project を持たせる前に登録したタスク
  projectId?: string | null;
  // true なら、実行のたびに作業フォルダのリポジトリから worktree を作り、その中で動かす。AI のランナーだけ
  worktree?: boolean;
  // CLI を動かすときに足す環境変数。AI のランナーだけ。平文で保存するので秘密情報は入れない
  variables?: Record<string, string>;
  // claude で確認なしに使ってよいツール。claude -p の --settings の permissions.allow に渡す。claude だけ
  allowedTools?: string[];
};

export type NewTask = Omit<Task, "id">;

const legacyShells = ["sh", "bash", "zsh"];

// シェルを通して動かしていた頃の sh / bash / zsh は、許可リストで照らし合わせる command として扱う
function withCurrentAgent(task: Task): Task {
  return legacyShells.includes(task.agent ?? "") ? { ...task, agent: "command" } : task;
}

// ツールの一覧を足す前に登録した ollama のタスクも、Notion を起票のツールだけで使う
function withCurrentTools(task: Task): Task {
  return task.ollama ? { ...task, ollama: withDefaultTools(task.ollama) } : task;
}

export class JsonTaskStore {
  constructor(private readonly filePath: string) {}

  async create(input: NewTask): Promise<Task> {
    const tasks = await this.list();
    const task: Task = { id: randomUUID(), ...input };
    await writeJson(this.filePath, [...tasks, task]);
    return task;
  }

  async list(): Promise<Task[]> {
    return (await readJsonArray<Task>(this.filePath)).map(withCurrentAgent).map(withCurrentTools);
  }

  async update(id: string, input: NewTask): Promise<Task | undefined> {
    const tasks = await this.list();
    if (!tasks.some((task) => task.id === id)) {
      return undefined;
    }
    const updated: Task = { id, ...input };
    await writeJson(
      this.filePath,
      tasks.map((task) => (task.id === id ? updated : task)),
    );
    return updated;
  }

  async delete(id: string): Promise<boolean> {
    const tasks = await this.list();
    const rest = tasks.filter((task) => task.id !== id);
    if (rest.length === tasks.length) {
      return false;
    }
    await writeJson(this.filePath, rest);
    return true;
  }

  // 指定したタスクの属する Project を、まとめて 1 回の書き込みで変える
  async assignProject(ids: string[], projectId: string | null): Promise<void> {
    const tasks = await this.list();
    await writeJson(
      this.filePath,
      tasks.map((task) => (ids.includes(task.id) ? { ...task, projectId } : task)),
    );
  }

  async get(id: string): Promise<Task | undefined> {
    return (await this.list()).find((task) => task.id === id);
  }
}
