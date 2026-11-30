import { randomUUID } from "node:crypto";
import { readJsonArray, writeJson } from "./jsonFile";
import type { Repeat } from "./schedule";

export type AgentName = "claude" | "codex" | "sh" | "bash" | "zsh";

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
};

export type NewTask = Omit<Task, "id">;

export class JsonTaskStore {
  constructor(private readonly filePath: string) {}

  async create(input: NewTask): Promise<Task> {
    const tasks = await this.list();
    const task: Task = { id: randomUUID(), ...input };
    await writeJson(this.filePath, [...tasks, task]);
    return task;
  }

  async list(): Promise<Task[]> {
    return readJsonArray<Task>(this.filePath);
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

  async get(id: string): Promise<Task | undefined> {
    return (await this.list()).find((task) => task.id === id);
  }
}
