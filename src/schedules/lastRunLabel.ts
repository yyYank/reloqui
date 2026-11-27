import { formatInboxTime } from "../inbox/formatInboxTime";

export type LastRun = {
  status: "running" | "succeeded" | "failed";
  outcome?: "done" | "needs-review";
  startedAt: string;
  body?: string;
};

const statusLabels: Record<LastRun["status"], string> = {
  running: "実行中",
  succeeded: "要確認",
  failed: "失敗",
};

export function lastRunLabel(lastRun: LastRun | undefined, now: Date): string {
  if (!lastRun) {
    return "未実行";
  }
  // 正常終了でも、エージェントが done と申告したときだけ完了にする
  const label = lastRun.outcome === "done" ? "完了" : statusLabels[lastRun.status];
  return `${formatInboxTime(new Date(lastRun.startedAt), now)} ${label}`;
}
