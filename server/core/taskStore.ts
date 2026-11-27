import { randomUUID } from "node:crypto";
import { readJsonArray, writeJson } from "./jsonFile";

export type Task = {
  id: string;
  title: string;
  prompt: string;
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

  async get(id: string): Promise<Task | undefined> {
    return (await this.list()).find((task) => task.id === id);
  }
}
