import type { Activity, FinishedState } from "./activity";

export type BandBar = {
  id: string;
  state: "running" | FinishedState;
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
// 最初の実行の少し前から、現在の少し先まで見せる
const marginMs = 10 * minute;
const minSpanMs = 120 * minute;
// 数秒で終わった実行も見えるようにする
const minBarPercent = 0.5;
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

// 今日の実行を、仕事（タスク）ごとに 1 行の帯にする。行は最初に動いた順に並べる
export function todayBand({ running, today }: Pick<Activity, "running" | "today">, now: Date): Band {
  const midnight = midnightOf(now).getTime();
  const runs = [
    ...today.map((run) => ({ ...run, endedAt: new Date(run.finishedAt) })),
    ...running.map((run) => ({ ...run, state: "running" as const, endedAt: now })),
  ].sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  const firstStart = Math.min(now.getTime(), ...runs.map((run) => new Date(run.startedAt).getTime()));
  const from = Math.max(midnight, firstStart - marginMs);
  const span = Math.max(minSpanMs, now.getTime() + marginMs - from);
  const percent = (time: number) => ((time - from) / span) * 100;

  const rows: BandRow[] = [];
  for (const { id, taskId, title, projectId, state, startedAt, endedAt } of runs) {
    const start = new Date(startedAt);
    const left = percent(Math.max(from, start.getTime()));
    const width = Math.max(minBarPercent, percent(endedAt.getTime()) - left);
    const bar: BandBar = { id, state, left, width, startedAt: start, endedAt };
    const row = rows.find((r) => r.taskId === taskId);
    if (row) {
      row.bars.push(bar);
    } else {
      rows.push({ taskId, title, projectId, bars: [bar] });
    }
  }
  return {
    rows,
    nowLeft: percent(now.getTime()),
    ticks: ticksIn(from, span, midnight).map((time) => ({ label: clockLabel(new Date(time)), left: percent(time) })),
  };
}
