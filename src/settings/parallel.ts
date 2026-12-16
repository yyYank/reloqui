// server/core/settings/settingsStore.ts の既定値と揃える
export const defaultMaxParallelRuns = 3;

// 入力欄の文字を、同時に動かす数の上限にする。1〜10 の整数でなければ undefined
export function parseMaxParallelRuns(value: string): number | undefined {
  if (!/^\d+$/.test(value.trim())) {
    return undefined;
  }
  const parsed = Number(value);
  return parsed >= 1 && parsed <= 10 ? parsed : undefined;
}
