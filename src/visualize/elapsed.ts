export function elapsedMs(startedAt: string, now: Date): number {
  return Math.max(0, now.getTime() - new Date(startedAt).getTime());
}

export function elapsedLabel(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 60) {
    return `${Math.floor(minutes / 60)}時間${minutes % 60}分`;
  }
  return minutes > 0 ? `${minutes}分${seconds % 60}秒` : `${seconds}秒`;
}

// 打ち切りに向けて輪がどこまで埋まるか（0〜1）。作業の進み具合ではない
export function ringRatio(ms: number, timeoutMinutes: number): number {
  return Math.min(1, ms / (timeoutMinutes * 60_000));
}
