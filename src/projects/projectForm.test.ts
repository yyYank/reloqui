import { describe, expect, it } from "vitest";
import { deleteConfirmMessage, toProjectBody } from "./projectForm";

describe("toProjectBody", () => {
  // 名前とフォルダの前後の空白を除き、名前もパスも空のフォルダの行は送らないことを検証する
  it("空のフォルダの行を除いて送る形にする", () => {
    expect(
      toProjectBody({
        name: " xxx 開発 ",
        folders: [
          { name: " apps ", path: " /work/apps " },
          { name: "", path: "" },
          { name: "api", path: "/work/api" },
        ],
      }),
    ).toEqual({
      name: "xxx 開発",
      folders: [
        { name: "apps", path: "/work/apps" },
        { name: "api", path: "/work/api" },
      ],
    });
  });

  // フォルダが 1 つもない Project は、フォルダを空の配列にして送ることを検証する
  it("フォルダのない Project は空の配列で送る", () => {
    expect(toProjectBody({ name: "採用", folders: [{ name: "", path: " " }] })).toEqual({ name: "採用", folders: [] });
  });
});

describe("deleteConfirmMessage", () => {
  // 削除するとき、属する定期実行の件数と、それらが未分類に戻ることを知らせることを検証する
  it("属する定期実行が未分類に戻ることを知らせる", () => {
    expect(deleteConfirmMessage("採用", 2)).toBe("「採用」を削除しますか？属する定期実行 2 件は未分類に戻ります。");
  });
});
