import { describe, expect, it } from "vitest";
import { createClaudeRunner } from "./claudeRunner";
import { withStatusInstruction } from "./outcome";

describe("createClaudeRunner", () => {
  // スケジュールの許可するツールを claude -p の --allowedTools に渡し、結果の申告ルールを添えて頼むことを検証する
  it("スケジュールの許可するツールを付けて claude を動かす", async () => {
    const calls: unknown[] = [];
    const runner = createClaudeRunner(async (command, args, input) => {
      calls.push({ command, args, input });
      return { stdout: "起票しました\nRELOQUI_STATUS: done" };
    });

    const result = await runner.run(
      "起票して",
      {},
      {
        id: "t1",
        title: "起票",
        prompt: "起票して",
        allowedTools: ["Bash(gh issue create:*)"],
      },
    );

    expect(result).toEqual({ output: "起票しました\nRELOQUI_STATUS: done", outcome: "done" });
    expect(calls).toEqual([
      {
        command: "claude",
        args: ["-p", "--settings", JSON.stringify({ permissions: { allow: ["Bash(gh issue create:*)"] } })],
        input: withStatusInstruction("起票して"),
      },
    ]);
  });

  // 許可するツールがなければ、これまでどおり claude -p だけで動かすことを検証する
  it("許可するツールがなければ claude -p だけで動かす", async () => {
    const args: string[][] = [];
    const runner = createClaudeRunner(async (_command, a) => {
      args.push(a);
      return { stdout: "" };
    });

    await runner.run("確認して", {}, { id: "t1", title: "確認", prompt: "確認して" });

    expect(args).toEqual([["-p"]]);
  });
});
