export type Repeat =
  | { type: "daily" }
  | { type: "weekdays" }
  | { type: "weekly"; weekday: number }
  | { type: "monthly"; day: number };

// 月にない日にち（例: 11月31日）は月末として扱う
function isScheduledDay(repeat: Repeat, now: Date): boolean {
  // 祝日は見ない。月曜から金曜なら祝日でも予定の日として扱う
  if (repeat.type === "weekdays") {
    return now.getDay() >= 1 && now.getDay() <= 5;
  }
  if (repeat.type === "weekly") {
    return now.getDay() === repeat.weekday;
  }
  if (repeat.type === "monthly") {
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    return now.getDate() === Math.min(repeat.day, lastDay);
  }
  return true;
}

// schedule（"HH:MM"、ローカル時刻）の今日の予定の時刻。今日が予定の日でなければ undefined
export function scheduledTimeToday(schedule: string, now: Date, repeat: Repeat = { type: "daily" }): Date | undefined {
  if (!isScheduledDay(repeat, now)) {
    return undefined;
  }
  const [hours, minutes] = schedule.split(":").map(Number);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes);
}

// 予定の日のその時刻以降に1回だけ実行する。予定の日に実行できなかった分は、翌日以降に持ち越さない
export function isDue(
  schedule: string,
  lastRunAt: Date | undefined,
  now: Date,
  repeat: Repeat = { type: "daily" },
): boolean {
  const scheduledAt = scheduledTimeToday(schedule, now, repeat);
  if (!scheduledAt || now < scheduledAt) {
    return false;
  }
  return lastRunAt === undefined || lastRunAt < scheduledAt;
}

type PausableSchedule = { schedule?: string; repeat?: Repeat; paused?: boolean; resumedAt?: string };

// 停止中のタスクと、再開した時刻までに過ぎた予定は動かさない
export function isTaskDue(task: PausableSchedule, lastRunAt: Date | undefined, now: Date): boolean {
  if (!task.schedule || task.paused) {
    return false;
  }
  const scheduledAt = scheduledTimeToday(task.schedule, now, task.repeat);
  if (task.resumedAt && scheduledAt && scheduledAt <= new Date(task.resumedAt)) {
    return false;
  }
  return isDue(task.schedule, lastRunAt, now, task.repeat);
}

// 1 日に何度かある時刻のうち、過ぎていてまだ動かしていない、いちばん早いもの。過ぎた分は 1 回の実行でまとめて済ませる
export function earliestDue(times: string[], lastRunAt: Date | undefined, now: Date): Date | undefined {
  return times
    .filter((time) => isDue(time, lastRunAt, now))
    .flatMap((time) => scheduledTimeToday(time, now) ?? [])
    .sort((a, b) => a.getTime() - b.getTime())[0];
}
