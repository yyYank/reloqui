import { describe, expect, it } from "vitest";
import { isAllowed } from "./validator";

describe("isAllowed", () => {
  const allowed = ["git pull", "git fetch", "ls", "mkdir -p", "mv"];

  // 先頭が許可した語の並びと一致すれば、後ろに続く引数ごと許可することを検証する
  it("許可した語の並びで始まるコマンドを許可する", () => {
    expect(isAllowed(["git", "pull"], allowed)).toBe(true);
    expect(isAllowed(["git", "pull", "origin", "main"], allowed)).toBe(true);
    expect(isAllowed(["mkdir", "-p", "logs/2026"], allowed)).toBe(true);
    expect(isAllowed(["mv", "a.txt", "archive/"], allowed)).toBe(true);
  });

  // 許可していないコマンド・サブコマンド・パスでの指定は断ることを検証する
  it("許可していないコマンドを断る", () => {
    expect(isAllowed(["git", "push"], allowed)).toBe(false);
    expect(isAllowed(["git"], allowed)).toBe(false);
    expect(isAllowed(["rm", "-rf", "/"], allowed)).toBe(false);
    expect(isAllowed(["/bin/ls"], allowed)).toBe(false);
    expect(isAllowed(["mkdir", "logs"], allowed)).toBe(false);
    expect(isAllowed([], allowed)).toBe(false);
  });

  // 許可した並びの後ろに - で始まる引数があれば、オプション経由で別のコマンドを動かされないように断ることを検証する
  it("許可した並びの後ろのオプションを断る", () => {
    expect(isAllowed(["git", "pull", "--upload-pack=touch /tmp/x"], allowed)).toBe(false);
    expect(isAllowed(["ls", "-la"], allowed)).toBe(false);
    expect(isAllowed(["mkdir", "-p", "-m", "777", "x"], allowed)).toBe(false);
  });
});
