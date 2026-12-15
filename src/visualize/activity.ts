// GET /api/activity の応答。中身は server/core/activity/activity.ts と同じ
export type RunningRun = {
  id: string;
  taskId: string;
  title: string;
  projectId: string | null;
  agent: string | null;
  startedAt: string;
  // 巡回が始めた実行だけが持つ
  scheduledAt?: string;
};

export type FinishedState = "done" | "needs-review" | "failed";

export type FinishedRun = {
  id: string;
  taskId: string;
  title: string;
  projectId: string | null;
  state: FinishedState;
  startedAt: string;
  // 巡回が始めた実行だけが持つ
  scheduledAt?: string;
  finishedAt: string;
};

// 今日これから動く、または時刻が来て順番を待っている定期実行
export type PlannedRun = { taskId: string; title: string; projectId: string | null; scheduledAt: string };

export type Activity = {
  planned: PlannedRun[];
  queued: PlannedRun[];
  running: RunningRun[];
  today: FinishedRun[];
  timeoutMinutes: number;
};
