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

  // 許可するツールは、区切り方の解釈に左右されないよう、--settings の JSON 1 つにまとめて渡すことを検証する
  it("許可するツールを --settings の permissions.allow で渡す", async () => {
    const calls: { args: string[] }[] = [];
    const agent = createClaudeAgent(
      async (_command, args) => {
        calls.push({ args });
        return { stdout: "" };
      },
      { allowedTools: ["Bash(gh issue create:*)", "Read"] },
    );

    await agent.ask("起票して", {});

    expect(calls[0].args).toEqual([
      "-p",
      "--settings",
      JSON.stringify({ permissions: { allow: ["Bash(gh issue create:*)", "Read"] } }),
    ]);
  });
});
