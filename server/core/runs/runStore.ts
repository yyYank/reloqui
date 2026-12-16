import { randomUUID } from "node:crypto";
import { readJsonArray, writeJson } from "../jsonFile";
import type { Outcome } from "./outcome";
import type { Worktree } from "./worktree";

export type RunStatus = "running" | "succeeded" | "failed";

export type Run = {
  id: string;
  taskId: string;
  status: RunStatus;
  startedAt: string;
  // 巡回が始めた実行の、予定の時刻。手動の実行と、残すようになる前の実行には無い
  scheduledAt?: string;
  finishedAt?: string;
  archivedAt?: string;
  output?: string;
  // 実行した時点で判定した結果。古い実行には無い
  outcome?: Outcome;
  // この実行の出力から、タスクの記憶を置き換えた
  memoryUpdated?: true;
  error?: string;
  // worktree で動かした実行の、ブランチと場所
  worktree?: Worktree;
};

export class JsonRunStore {
  constructor(private readonly filePath: string) {}

  async start(taskId: string, now = new Date(), scheduledAt?: Date): Promise<Run> {
    const runs = await this.list();
    const run: Run = {
      id: randomUUID(),
      taskId,
      status: "running",
      startedAt: now.toISOString(),
      ...(scheduledAt && { scheduledAt: scheduledAt.toISOString() }),
    };
    await this.save([...runs, run]);
    return run;
  }

  async succeed(id: string, output: string, now = new Date(), outcome?: Outcome, memoryUpdated = false): Promise<void> {
    await this.update(id, {
      status: "succeeded",
      finishedAt: now.toISOString(),
      output,
      ...(outcome && { outcome }),
      ...(memoryUpdated && { memoryUpdated: true as const }),
    });
  }

  async setWorktree(id: string, worktree: Worktree): Promise<void> {
    await this.update(id, { worktree });
  }

  async fail(id: string, error: string, now = new Date()): Promise<void> {
    await this.update(id, { status: "failed", finishedAt: now.toISOString(), error });
  }

  // サーバーが止まると実行中の結果を受け取れないので、起動時に中断として片付ける
  async failRunning(error: string, now = new Date()): Promise<number> {
    const runs = await this.list();
    const running = runs.filter((run) => run.status === "running");
    if (running.length > 0) {
      await this.save(
        runs.map((run) =>
          run.status === "running" ? { ...run, status: "failed", finishedAt: now.toISOString(), error } : run,
        ),
      );
    }
    return running.length;
  }

  async archive(id: string, now = new Date()): Promise<void> {
    await this.update(id, { archivedAt: now.toISOString() });
  }

  async unarchive(id: string): Promise<void> {
    await this.update(id, { archivedAt: undefined });
  }

  async get(id: string): Promise<Run | undefined> {
    return (await this.list()).find((run) => run.id === id);
  }

  async latestByTask(taskId: string): Promise<Run | undefined> {
    return (await this.list()).filter((run) => run.taskId === taskId).at(-1);
  }

  async list(): Promise<Run[]> {
    return readJsonArray<Run>(this.filePath);
  }

  private async update(id: string, patch: Partial<Omit<Run, "id" | "taskId">>): Promise<void> {
    const runs = await this.list();
    if (!runs.some((run) => run.id === id)) {
      throw new Error(`run not found: ${id}`);
    }
    await this.save(runs.map((run) => (run.id === id ? { ...run, ...patch } : run)));
  }

  private async save(runs: Run[]): Promise<void> {
    await writeJson(this.filePath, runs);
  }
}
