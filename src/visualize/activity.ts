// GET /api/activity の応答。中身は server/core/activity/activity.ts と同じ
export type RunningRun = {
  id: string;
  taskId: string;
  title: string;
  projectId: string | null;
  agent: string | null;
  startedAt: string;
};

export type FinishedState = "done" | "needs-review" | "failed";

export type FinishedRun = {
  id: string;
  taskId: string;
  title: string;
  projectId: string | null;
  state: FinishedState;
  startedAt: string;
  finishedAt: string;
};

export type Activity = {
  running: RunningRun[];
  today: FinishedRun[];
  timeoutMinutes: number;
};
