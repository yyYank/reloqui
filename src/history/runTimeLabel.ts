import { formatInboxTime } from "../inbox/formatInboxTime";

function formatClock(date: Date): string {
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function runTimeLabel(startedAt: string, finishedAt: string | undefined, now: Date): string {
  const start = new Date(startedAt);
  if (!finishedAt) {
    return `${formatInboxTime(start, now)} – 実行中`;
  }
  const end = new Date(finishedAt);
  const minutes = Math.round((end.getTime() - start.getTime()) / 60_000);
  return `${formatInboxTime(start, now)} – ${formatClock(end)}（${minutes}分）`;
}
