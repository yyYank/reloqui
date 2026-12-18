import { describe, expect, it } from "vitest";
import { parseAllowedTools } from "./allowedTools";

describe("parseAllowedTools", () => {
  // claude の --allowedTools に渡す書き方をそのまま受け付け、前後の空白と重複を除き、未指定なら空にすることを検証する
  it("許可するツールを受け付ける", () => {
    expect(parseAllowedTools([" Bash(gh issue create:*) ", "Read", "Read", "mcp__pencil__execute"])).toEqual([
      "Bash(gh issue create:*)",
      "Read",
      "mcp__pencil__execute",
    ]);
    expect(parseAllowedTools(undefined)).toEqual([]);
  });

  // オプションと取り違えられる - 始まり、空、改行を含むもの、文字列でないものは断ることを検証する
  it("形の合わないものは断る", () => {
    expect(parseAllowedTools(["--dangerously-skip-permissions"])).toBeUndefined();
    expect(parseAllowedTools(["  "])).toBeUndefined();
    expect(parseAllowedTools(["Bash(gh:*)\nRead"])).toBeUndefined();
    expect(parseAllowedTools([1])).toBeUndefined();
    // ツール名か ツール名(…) の形でないものは断る
    expect(parseAllowedTools(["gh label create:*"])).toBeUndefined();
    expect(parseAllowedTools(["Bash(gh issue list:*"])).toBeUndefined();
    expect(parseAllowedTools("Read")).toBeUndefined();
  });
});
