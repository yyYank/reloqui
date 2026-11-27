export function addTime(times: string[], time: string): string[] {
  return [...new Set([...times, time])].sort();
}

export function removeTime(times: string[], time: string): string[] {
  return times.filter((t) => t !== time);
}
