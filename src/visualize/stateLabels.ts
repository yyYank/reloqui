import type { FinishedState } from "./activity";

export const stateLabels: Record<"running" | FinishedState, string> = {
  running: "実行中",
  done: "完了",
  "needs-review": "要確認",
  failed: "失敗",
};
