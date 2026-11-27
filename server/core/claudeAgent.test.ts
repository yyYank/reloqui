import { describe, expect, it } from "vitest";
import { createClaudeAgent } from "./claudeAgent";

describe("createClaudeAgent", () => {
  // 指示文をstdinでclaude -pに渡し、標準出力を結果として返すことを検証する
  it("claude -p に指示文をstdinで渡し標準出力を返す", async () => {
    const calls: { command: string; args: string[]; input: string }[] = [];
    const agent = createClaudeAgent(async (command, args, input) => {
      calls.push({ command, args, input });
      return { stdout: "棚卸し結果" };
    });

    const output = await agent("-IssueとPRを確認して");

    expect(output).toBe("棚卸し結果");
    expect(calls).toEqual([{ command: "claude", args: ["-p"], input: "-IssueとPRを確認して" }]);
  });
});
