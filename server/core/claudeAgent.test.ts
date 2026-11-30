import { describe, expect, it } from "vitest";
import { createClaudeAgent } from "./claudeAgent";

describe("createClaudeAgent", () => {
  // 指示文をstdinでclaude -pに渡し、標準出力を結果として返すことを検証する
  it("claude -p に指示文をstdinで渡し標準出力を返す", async () => {
    const calls: unknown[] = [];
    const agent = createClaudeAgent(async (command, args, input, options) => {
      calls.push({ command, args, input, options });
      return { stdout: "棚卸し結果" };
    });

    const output = await agent.ask("-IssueとPRを確認して", { cwd: "/work" });

    expect(output).toBe("棚卸し結果");
    expect(calls).toEqual([
      { command: "claude", args: ["-p"], input: "-IssueとPRを確認して", options: { cwd: "/work" } },
    ]);
  });
});
