import type { Activity, FinishedRun, FinishedState, PlannedRun, RunningRun } from "./activity";

// waiting は、予定の時刻から始まるまで（まだ始まっていなければ現在まで）の待った時間
export type BandState = "planned" | "waiting" | "running" | FinishedState;

export type BandBar = {
  id: string;
  state: BandState;
  // 帯の横幅に対する百分率
  left: number;
  width: number;
  startedAt: Date;
  // 実行中は現在の時刻
  endedAt: Date;
};

export type BandRow = { taskId: string; title: string; projectId: string | null; bars: BandBar[] };

export type Band = { rows: BandRow[]; nowLeft: number; ticks: { label: string; left: number }[] };

const minute = 60_000;
// 最初の実行の少し前から、現在か最後の予定の少し先まで見せる
const marginMs = 10 * minute;
const minSpanMs = 120 * minute;
// 数秒で終わった実行も見えるようにする
const minBarPercent = 0.5;
const plannedPercent = 1.5;
// 巡回は 1 分ごとなので、1 分に満たない差は待ちとして扱わない
const minWaitMs = minute;
const tickStepMinutes = [30, 60, 120, 180, 240];
const maxTicks = 8;

function midnightOf(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function clockLabel(date: Date): string {
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function ticksIn(from: number, span: number, midnight: number): number[] {
  const step = (tickStepMinutes.find((minutes) => span / (minutes * minute) <= maxTicks - 1) ?? 240) * minute;
  const first = midnight + Math.ceil((from - midnight) / step) * step;
  return Array.from({ length: Math.floor((from + span - first) / step) + 1 }, (_, i) => first + i * step);
}

type Item = {
  id: string;
  taskId: string;
  title: string;
  projectId: string | null;
  state: BandState;
  start: Date;
  end: Date;
};

const base = ({ taskId, title, projectId }: Pick<Item, "taskId" | "title" | "projectId">) => ({
  taskId,
  title,
  projectId,
});

// 実行の棒。予定の時刻から 1 分以上待って始まったものは、前に待った時間を付ける
function runItems(run: RunningRun | FinishedRun, state: BandState, end: Date): Item[] {
  const start = new Date(run.startedAt);
  const item = { ...base(run), id: run.id, state, start, end };
  const scheduledAt = run.scheduledAt && new Date(run.scheduledAt);
  return scheduledAt && start.getTime() - scheduledAt.getTime() >= minWaitMs
    ? [{ ...item, id: `${run.id}:wait`, state: "waiting", start: scheduledAt, end: start }, item]
    : [item];
}

function planItem(plan: PlannedRun, state: "planned" | "waiting", now: Date): Item {
  const start = new Date(plan.scheduledAt);
  return { ...base(plan), id: `${state}:${plan.scheduledAt}`, state, start, end: state === "planned" ? start : now };
}

// 今日の予定と実行を、仕事（タスク）ごとに 1 行の帯にする。行は、予定も含めて早い順に並べる
export function todayBand({ planned, queued, running, today }: Omit<Activity, "timeoutMinutes">, now: Date): Band {
  const midnight = midnightOf(now).getTime();
  const items = [
    ...today.flatMap((run) => runItems(run, run.state, new Date(run.finishedAt))),
    ...running.flatMap((run) => runItems(run, "running", now)),
    ...queued.map((plan) => planItem(plan, "waiting", now)),
    ...planned.map((plan) => planItem(plan, "planned", now)),
  ].sort((a, b) => a.start.getTime() - b.start.getTime());

  const firstStart = Math.min(now.getTime(), ...items.map((item) => item.start.getTime()));
  const lastEnd = Math.max(now.getTime(), ...items.map((item) => item.end.getTime()));
  const from = Math.max(midnight, firstStart - marginMs);
  const span = Math.max(minSpanMs, lastEnd + marginMs - from);
  const percent = (time: number) => ((time - from) / span) * 100;

  const rows: BandRow[] = [];
  for (const { id, state, start, end, ...task } of items) {
    const left = percent(Math.max(from, start.getTime()));
    // かかる時間は分からないので、予定の枠は決まった幅にする
    const width = state === "planned" ? plannedPercent : Math.max(minBarPercent, percent(end.getTime()) - left);
    const bar: BandBar = { id, state, left, width, startedAt: start, endedAt: end };
    const row = rows.find((r) => r.taskId === task.taskId);
    if (row) {
      row.bars.push(bar);
    } else {
      rows.push({ ...task, bars: [bar] });
    }
  }
  return {
    rows,
    nowLeft: percent(now.getTime()),
    ticks: ticksIn(from, span, midnight).map((time) => ({ label: clockLabel(new Date(time)), left: percent(time) })),
  };
}
