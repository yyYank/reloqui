export type Repeat =
  | { type: "daily" }
  | { type: "weekdays" }
  | { type: "weekly"; weekday: number }
  | { type: "monthly"; day: number };

export const weekdayNames = ["日曜", "月曜", "火曜", "水曜", "木曜", "金曜", "土曜"];

export function repeatLabel(repeat: Repeat, schedule: string): string {
  if (repeat.type === "weekdays") {
    return `平日 ${schedule}`;
  }
  if (repeat.type === "weekly") {
    return `毎週 ${weekdayNames[repeat.weekday]} ${schedule}`;
  }
  if (repeat.type === "monthly") {
    return `毎月 ${repeat.day}日 ${schedule}`;
  }
  return `毎日 ${schedule}`;
}
