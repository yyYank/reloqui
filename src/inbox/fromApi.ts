import type { InboxItem } from "./types";

export type ApiInboxEntry = {
  id: string;
  kind: "run" | "suggestion";
  title: string;
  status: "needs-review" | "done" | "suggestion";
  body: string;
  canContinue: boolean;
  memoryUpdated?: true;
  memoryChange?: { before: string; after: string };
  // 属する Project。null は未分類
  projectId: string | null;
  worktree?: { path: string; branch: string; removed?: true };
  startedAt: string;
  finishedAt: string;
};

export function fromApi(entry: ApiInboxEntry): InboxItem {
  const finishedAt = new Date(entry.finishedAt);
  return {
    id: entry.id,
    kind: entry.kind === "suggestion" ? "suggestion" : "report",
    title: entry.title,
    excerpt: entry.body.split("\n").find((line) => line.trim() !== "") ?? "",
    status: entry.status,
    receivedAt: finishedAt,
    run: { startedAt: new Date(entry.startedAt), finishedAt },
    summary: entry.body,
    sections: [],
    canContinue: entry.canContinue,
    memoryUpdated: entry.memoryUpdated === true,
    projectId: entry.projectId ?? null,
    ...(entry.memoryChange && { memoryChange: entry.memoryChange }),
    ...(entry.worktree && { worktree: entry.worktree }),
  };
}
