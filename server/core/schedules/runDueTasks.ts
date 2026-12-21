import type { LiveOutput } from "../runs/liveOutput";
import type { JsonRunStore } from "../runs/runStore";
import type { RunStops } from "../runs/runStops";
import { type Runner, runTask } from "../runs/runTask";
import type { TaskMemoryStore } from "./taskMemory";
import type { Worktrees } from "../runs/worktree";
import { isTaskDue, scheduledTimeToday } from "./schedule";
import type { AgentName, JsonTaskStore, Task } from "./taskStore";

export type RunDueTasksDeps = {
  taskStore: JsonTaskStore;
  runStore: JsonRunStore;
  runners: Record<AgentName, Runner>;
  memoryStore?: TaskMemoryStore;
  liveOutput?: LiveOutput;
  runStops?: RunStops;
  // worktree で動かすタスクの worktree を作る
  worktrees?: Worktrees;
  // worktree で動かす実行を、同時にいくつまで動かすか。省略すると 3
  maxParallel?: () => Promise<number>;
};

const defaultMaxParallel = 3;

// worktree に分かれた実行は作業フォルダがぶつからないので並べる。手元の ollama は並べると遅くなるので並べない
function canRunInParallel(task: Task): boolean {
  return task.worktree === true && task.agent !== "ollama" && task.agent !== "command";
}

// 巡回のたびに、時刻が来たタスクを動かし始める。終わるのは待たないので、1 件が止まってもほかの実行は進む。
// worktree で動かすタスクは上限まで並べ、それ以外はいままでどおり 1 件ずつ順に動かす。動かし始めた実行は idle() で待てる
export class TaskScheduler {
  // 動かすと決めてから終わるまでのタスク。同じタスクを重ねて動かさないために持つ
  private readonly inFlight = new Set<string>();
  private readonly pending = new Set<Promise<void>>();
  private parallelCount = 0;
  private serialBusy = false;
  // 巡回が重なると、同じタスクを両方が「時刻が来た」と見て二重に動かすので、重ねない
  private ticking = false;

  constructor(
    private readonly deps: RunDueTasksDeps,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  // 時刻が来たかどうかは巡回を始めた時刻（now）で決める
  async tick(now: Date): Promise<void> {
    if (this.ticking) {
      return;
    }
    this.ticking = true;
    try {
      await this.launch(now);
    } finally {
      this.ticking = false;
    }
  }

  private async launch(now: Date): Promise<void> {
    const due = await this.dueTasks(now);
    const max = (await this.deps.maxParallel?.()) ?? defaultMaxParallel;
    // 上限を超えた分は、時刻が来たまま残るので、空きができたあとの巡回で動かす
    for (const task of due.filter(canRunInParallel)) {
      if (this.parallelCount >= max) {
        break;
      }
      this.parallelCount++;
      this.inFlight.add(task.id);
      this.track(
        this.runOne(task, now).finally(() => {
          this.parallelCount--;
        }),
      );
    }
    const serial = due.filter((task) => !canRunInParallel(task));
    if (serial.length > 0 && !this.serialBusy) {
      this.serialBusy = true;
      this.track(
        this.runInOrder(serial, now).finally(() => {
          this.serialBusy = false;
        }),
      );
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
      if (this.inFlight.has(task.id)) {
        continue;
      }
      if (await this.isDueNow(task, now)) {
        due.push(task);
      }
    }
    return due;
  }

  private async isDueNow(task: Task, now: Date): Promise<boolean> {
    const latest = await this.deps.runStore.latestByTask(task.id);
    return isTaskDue(task, latest && new Date(latest.startedAt), now);
  }

  // 順番を待つあいだに停止したか。待つあいだに再開していても、過ぎた分は飛ばす
  private async pausedWhileWaiting(task: Task, now: Date): Promise<boolean> {
    const current = await this.deps.taskStore.get(task.id);
    if (!current?.paused && current?.resumedAt === task.resumedAt) {
      return false;
    }
    return current !== undefined && !(await this.isDueNow(current, now));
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
      if (await this.pausedWhileWaiting(task, now)) {
        this.inFlight.delete(task.id);
        continue;
      }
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
          runStops: this.deps.runStops,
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
