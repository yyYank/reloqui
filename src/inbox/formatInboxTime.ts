export function formatInboxTime(date: Date, now: Date): string {
  const time = `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date >= today) {
    return `今日 ${time}`;
  }
  if (date >= yesterday) {
    return `昨日 ${time}`;
  }
  return `${date.getMonth() + 1}/${date.getDate()} ${time}`;
}
