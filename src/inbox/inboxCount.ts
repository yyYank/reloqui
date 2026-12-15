import { matchesProject } from "../projects/projectFilter";
import type { InboxItem } from "./types";

// メニューの Inbox の件数は、選んだ Project の要確認の数
export function needsReviewCount(items: Pick<InboxItem, "status" | "projectId">[], selected: string): number {
  return items.filter((item) => item.status === "needs-review" && matchesProject(item.projectId, selected)).length;
}
