import { describe, expect, it } from "vitest";
import { archiveUrl, menuPosition, unarchiveUrl } from "./contextMenu";

describe("archiveUrl", () => {
  // 提案は提案の、実行結果は Inbox のアーカイブ先になることを検証する
  it("項目の種類ごとにアーカイブ先を返す", () => {
    expect(archiveUrl({ id: "s-1", kind: "suggestion" })).toBe("/api/suggestions/s-1/archive");
    expect(archiveUrl({ id: "run-1", kind: "report" })).toBe("/api/inbox/run-1/archive");
  });
});

describe("unarchiveUrl", () => {
  // 元に戻すときは、項目の種類ごとにアーカイブを取り消す先を返すことを検証する
  it("項目の種類ごとにアーカイブの取り消し先を返す", () => {
    expect(unarchiveUrl({ id: "s-1", kind: "suggestion" })).toBe("/api/suggestions/s-1/unarchive");
    expect(unarchiveUrl({ id: "run-1", kind: "report" })).toBe("/api/inbox/run-1/unarchive");
  });
});

describe("menuPosition", () => {
  const menu = { width: 180, height: 60 };
  const viewport = { width: 1000, height: 800 };

  // 画面に収まるときは、カーソルの位置を左上にしてメニューを出すことを検証する
  it("収まるときはカーソルの位置に出す", () => {
    expect(menuPosition({ x: 100, y: 200 }, menu, viewport)).toEqual({ x: 100, y: 200 });
  });

  // 右端や下端からはみ出すときは、端から余白を残して画面の内側にずらすことを検証する
  it("はみ出すときは画面の内側にずらす", () => {
    expect(menuPosition({ x: 950, y: 780 }, menu, viewport)).toEqual({ x: 812, y: 732 });
  });

  // 左端や上端より外に出ないことを検証する
  it("左端や上端より外には出さない", () => {
    expect(menuPosition({ x: -20, y: -5 }, menu, viewport)).toEqual({ x: 8, y: 8 });
  });
});
