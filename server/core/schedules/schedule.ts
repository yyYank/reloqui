export type Repeat = { type: "daily" } | { type: "weekly"; weekday: number } | { type: "monthly"; day: number };

// 月にない日にち（例: 11月31日）は月末として扱う
function isScheduledDay(repeat: Repeat, now: Date): boolean {
  if (repeat.type === "weekly") {
    return now.getDay() === repeat.weekday;
  }
  if (repeat.type === "monthly") {
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    return now.getDate() === Math.min(repeat.day, lastDay);
  }
  return true;
}

// schedule は "HH:MM"（ローカル時刻）で、予定の日のその時刻以降に1回だけ実行する。
// 予定の日に実行できなかった分は、翌日以降に持ち越さない
export function isDue(
  schedule: string,
  lastRunAt: Date | undefined,
  now: Date,
  repeat: Repeat = { type: "daily" },
): boolean {
  if (!isScheduledDay(repeat, now)) {
    return false;
  }
  const [hours, minutes] = schedule.split(":").map(Number);
  const scheduledAt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes);
  if (now < scheduledAt) {
    return false;
  }
  return lastRunAt === undefined || lastRunAt < scheduledAt;
}
