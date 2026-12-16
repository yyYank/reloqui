export type InboxStatus = "needs-review" | "done" | "suggestion";

export type InboxKind = "report" | "pull-request" | "document" | "suggestion";

export type InboxSection = {
  heading: string;
  items: string[];
};

export type InboxItem = {
  id: string;
  kind: InboxKind;
  title: string;
  excerpt: string;
  status: InboxStatus;
  receivedAt: Date;
  run: { startedAt: Date; finishedAt: Date };
  summary: string;
  sections: InboxSection[];
  // 前回の結果を添えて続きを頼めるか。シェルの実行では頼めない
  canContinue: boolean;
  // この実行がタスクの記憶を置き換えたか
  memoryUpdated: boolean;
  // この実行による記憶の前後。履歴から消えたときは持たない
  memoryChange?: { before: string; after: string };
  // 属する Project。null は未分類
  projectId: string | null;
  // worktree で動いた実行の、ブランチと場所
  worktree?: { path: string; branch: string; removed?: true };
};
