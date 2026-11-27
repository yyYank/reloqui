import { formatInboxTime } from "../inbox/formatInboxTime";

export type LastRun = { status: "running" | "succeeded" | "failed"; startedAt: string; body?: string };

const statusLabels: Record<LastRun["status"], string> = {
  running: "実行中",
  succeeded: "成功",
  failed: "失敗",
};

export function lastRunLabel(lastRun: LastRun | undefined, now: Date): string {
  if (!lastRun) {
    return "未実行";
  }
  return `${formatInboxTime(new Date(lastRun.startedAt), now)} ${statusLabels[lastRun.status]}`;
}
