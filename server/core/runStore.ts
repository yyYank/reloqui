import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

export type RunStatus = "running" | "succeeded";

export type Run = {
  id: string;
  taskId: string;
  status: RunStatus;
  output?: string;
};

export class JsonRunStore {
  constructor(private readonly filePath: string) {}

  async start(taskId: string): Promise<Run> {
    const runs = await this.list();
    const run: Run = { id: randomUUID(), taskId, status: "running" };
    await this.save([...runs, run]);
    return run;
  }

  async succeed(id: string, output: string): Promise<void> {
    const runs = await this.list();
    if (!runs.some((run) => run.id === id)) {
      throw new Error(`run not found: ${id}`);
    }
    await this.save(runs.map((run) => (run.id === id ? { ...run, status: "succeeded", output } : run)));
  }

  async get(id: string): Promise<Run | undefined> {
    return (await this.list()).find((run) => run.id === id);
  }

  private async list(): Promise<Run[]> {
    try {
      return JSON.parse(await readFile(this.filePath, "utf8")) as Run[];
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return [];
      }
      throw error;
    }
  }

  private async save(runs: Run[]): Promise<void> {
    await writeFile(this.filePath, JSON.stringify(runs, null, 2));
  }
}
