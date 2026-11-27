import type { InboxItem } from "./types";

export type ApiInboxEntry = {
  id: string;
  title: string;
  status: "needs-review" | "done";
  body: string;
  startedAt: string;
  finishedAt: string;
};

export function fromApi(entry: ApiInboxEntry): InboxItem {
  const finishedAt = new Date(entry.finishedAt);
  return {
    id: entry.id,
    kind: "report",
    title: entry.title,
    excerpt: entry.body.split("\n").find((line) => line.trim() !== "") ?? "",
    status: entry.status,
    receivedAt: finishedAt,
    run: { startedAt: new Date(entry.startedAt), finishedAt },
    summary: entry.body,
    sections: [],
  };
}
