import type { InboxItem } from "./types";

export function archiveUrl(item: Pick<InboxItem, "id" | "kind">): string {
  return item.kind === "suggestion" ? `/api/suggestions/${item.id}/archive` : `/api/inbox/${item.id}/archive`;
}

export function unarchiveUrl(item: Pick<InboxItem, "id" | "kind">): string {
  return archiveUrl(item).replace(/\/archive$/, "/unarchive");
}

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

// カーソルの位置を左上にして出し、画面からはみ出す分だけ内側にずらす
export function menuPosition(cursor: Point, menu: Size, viewport: Size, margin = 8): Point {
  const clamp = (value: number, size: number, limit: number) =>
    Math.max(margin, Math.min(value, limit - size - margin));
  return { x: clamp(cursor.x, menu.width, viewport.width), y: clamp(cursor.y, menu.height, viewport.height) };
}
