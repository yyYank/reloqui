import type { LiveOutput } from "../runs/liveOutput";
import type { JsonRunStore } from "../runs/runStore";
import { type Runner, runTask } from "../runs/runTask";
import type { TaskMemoryStore } from "./taskMemory";
import type { Worktrees } from "../runs/worktree";
import { isDue, scheduledTimeToday } from "./schedule";
import type { AgentName, JsonTaskStore, Task } from "./taskStore";

export type RunDueTasksDeps = {
  taskStore: JsonTaskStore;
  runStore: JsonRunStore;
  runners: Record<AgentName, Runner>;
  memoryStore?: TaskMemoryStore;
  liveOutput?: LiveOutput;
  // worktree で動かすタスクの worktree を作る
  worktrees?: Worktrees;
};

// 巡回のたびに、時刻が来たタスクを動かす。動かし始めた実行は idle() で待てる
export class TaskScheduler {
  // 動かすと決めてから終わるまでのタスク。同じタスクを重ねて動かさないために持つ
  private readonly inFlight = new Set<string>();
  private readonly pending = new Set<Promise<void>>();

  constructor(
    private readonly deps: RunDueTasksDeps,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  // 時刻が来たかどうかは巡回を始めた時刻（now）で決める
  async tick(now: Date): Promise<void> {
    const due = await this.dueTasks(now);
    if (due.length > 0) {
      this.track(this.runInOrder(due, now));
    }
  }

  async idle(): Promise<void> {
    while (this.pending.size > 0) {
      await Promise.all([...this.pending]);
    }
  }

  private async dueTasks(now: Date): Promise<Task[]> {
    const due: Task[] = [];
    for (const task of await this.deps.taskStore.list()) {
      if (!task.schedule || this.inFlight.has(task.id)) {
        continue;
      }
      const latest = await this.deps.runStore.latestByTask(task.id);
      const lastRunAt = latest ? new Date(latest.startedAt) : undefined;
      if (isDue(task.schedule, lastRunAt, now, task.repeat)) {
        due.push(task);
      }
    }
    return due;
  }

  private track(work: Promise<void>): void {
    this.pending.add(work);
    work.finally(() => this.pending.delete(work));
  }

  private async runInOrder(tasks: Task[], now: Date): Promise<void> {
    for (const task of tasks) {
      this.inFlight.add(task.id);
    }
    for (const task of tasks) {
      await this.runOne(task, now);
    }
  }

  // 前の実行を待つあいだに時間が過ぎるので、開始時刻は始めるときの時計で残す
  private async runOne(task: Task, now: Date): Promise<void> {
    try {
      await runTask(
        task,
        {
          runStore: this.deps.runStore,
          runner: this.deps.runners[task.agent ?? "claude"],
          memoryStore: this.deps.memoryStore,
          liveOutput: this.deps.liveOutput,
          worktrees: this.deps.worktrees,
        },
        this.clock(),
        scheduledTimeToday(task.schedule ?? "", now, task.repeat),
      );
    } finally {
      this.inFlight.delete(task.id);
    }
  }
}

// 時刻が来たタスクを動かし、すべて終わるまで待つ
export async function runDueTasks(
  deps: RunDueTasksDeps,
  now: Date,
  clock: () => Date = () => new Date(),
): Promise<void> {
  const scheduler = new TaskScheduler(deps, clock);
  await scheduler.tick(now);
  await scheduler.idle();
}
