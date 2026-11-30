import { describe, expect, it } from "vitest";
import { addCommand, removeCommand } from "./commands";

describe("許可するコマンドの編集", () => {
  // コマンドを足すと前後の空白を除いて末尾に並び、重複や空のものは足さないことを検証する
  it("前後の空白を除いて重複なく末尾に足す", () => {
    expect(addCommand(["git pull"], "  npm ci ")).toEqual(["git pull", "npm ci"]);
    expect(addCommand(["git pull"], "git pull")).toEqual(["git pull"]);
    expect(addCommand(["git pull"], "   ")).toEqual(["git pull"]);
  });

  // コマンドを取り除けることを検証する
  it("コマンドを取り除く", () => {
    expect(removeCommand(["git pull", "ls"], "git pull")).toEqual(["ls"]);
  });
});
