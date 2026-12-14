import { formatInboxTime } from "../inbox/formatInboxTime";

export type MemoryAuthor = { kind: "human" } | { kind: "run"; runId: string };

export type MemoryChange = { before: string; after: string; by: MemoryAuthor; at: string };

// 実行 ID は UUID で長いので、見分けられる先頭 8 文字だけ出す
export function memoryChangeLabel(change: MemoryChange, now: Date): string {
  const who = change.by.kind === "human" ? "あなた" : `実行（${change.by.runId.slice(0, 8)}）`;
  return `${formatInboxTime(new Date(change.at), now)} に${who}が変更`;
}
