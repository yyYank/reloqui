// schedule は "HH:MM"（ローカル時刻）で、毎日その時刻以降に1回だけ実行する
export function isDue(schedule: string, lastRunAt: Date | undefined, now: Date): boolean {
  const [hours, minutes] = schedule.split(":").map(Number);
  const scheduledAt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes);
  if (now < scheduledAt) {
    return false;
  }
  return lastRunAt === undefined || lastRunAt < scheduledAt;
}
