import { randomUUID } from "node:crypto";
import { readJsonArray, serialize, writeJson } from "../jsonFile";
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
  // worktree のフォルダを片付けた時刻。ブランチは残っている
  worktreeRemovedAt?: string;
};

export class JsonRunStore {
  constructor(private readonly filePath: string) {}

  async start(taskId: string, now = new Date(), scheduledAt?: Date): Promise<Run> {
    const run: Run = {
      id: randomUUID(),
      taskId,
      status: "running",
      startedAt: now.toISOString(),
      ...(scheduledAt && { scheduledAt: scheduledAt.toISOString() }),
    };
    await this.modify((runs) => [...runs, run]);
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

  // 「進める」で同じ worktree を使った実行がまとめて片付いたことになるよう、場所の同じ実行すべてに付ける
  async markWorktreeRemoved(path: string, now = new Date()): Promise<void> {
    await this.modify((runs) =>
      runs.map((run) => (run.worktree?.path === path ? { ...run, worktreeRemovedAt: now.toISOString() } : run)),
    );
  }

  // 片付けたあとに作り直したら、片付けた印を外す
  async markWorktreeRestored(path: string): Promise<void> {
    await this.modify((runs) =>
      runs.map((run) => (run.worktree?.path === path ? { ...run, worktreeRemovedAt: undefined } : run)),
    );
  }

  async fail(id: string, error: string, now = new Date()): Promise<void> {
    await this.update(id, { status: "failed", finishedAt: now.toISOString(), error });
  }

  // サーバーが止まると実行中の結果を受け取れないので、起動時に中断として片付ける
  async failRunning(error: string, now = new Date()): Promise<number> {
    let count = 0;
    await this.modify((runs) => {
      count = runs.filter((run) => run.status === "running").length;
      return count > 0
        ? runs.map((run) =>
            run.status === "running" ? { ...run, status: "failed", finishedAt: now.toISOString(), error } : run,
          )
        : undefined;
    });
    return count;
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
    await this.modify((runs) => {
      if (!runs.some((run) => run.id === id)) {
        throw new Error(`run not found: ${id}`);
      }
      return runs.map((run) => (run.id === id ? { ...run, ...patch } : run));
    });
  }

  // 読んでから書くまでを、同じファイルへのほかの書き換えと重ねずに通す。undefined を返せば書かない
  private async modify(change: (runs: Run[]) => Run[] | undefined): Promise<void> {
    await serialize(this.filePath, async () => {
      const next = change(await this.list());
      if (next) {
        await writeJson(this.filePath, next);
      }
    });
  }
}
