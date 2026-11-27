import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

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
    await writeFile(this.filePath, JSON.stringify([...tasks, task], null, 2));
    return task;
  }

  async list(): Promise<Task[]> {
    try {
      return JSON.parse(await readFile(this.filePath, "utf8")) as Task[];
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return [];
      }
      throw error;
    }
  }

  async get(id: string): Promise<Task | undefined> {
    return (await this.list()).find((task) => task.id === id);
  }
}
