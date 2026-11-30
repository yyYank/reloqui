import { describe, expect, it } from "vitest";
import { createCodexAgent } from "./codexAgent";

describe("createCodexAgent", () => {
  // 書き込みと通信を許可したsandboxで、指示文をstdinでcodex exec -に渡し、標準出力を返すことを検証する
  it("codex exec - に指示文をstdinで渡し標準出力を返す", async () => {
    const calls: unknown[] = [];
    const agent = createCodexAgent(async (command, args, input, options) => {
      calls.push({ command, args, input, options });
      return { stdout: "同期しました" };
    });

    const output = await agent.ask("Notionを同期して", { cwd: "/work" });

    expect(output).toBe("同期しました");
    expect(calls).toEqual([
      {
        command: "codex",
        args: ["exec", "-s", "workspace-write", "-c", "sandbox_workspace_write.network_access=true", "-"],
        input: "Notionを同期して",
        options: { cwd: "/work" },
      },
    ]);
  });

  // 提案用は読み取り専用の sandbox で動かすことを検証する
  it("読み取り専用を指定すると -s read-only で動かす", async () => {
    const calls: unknown[] = [];
    const agent = createCodexAgent(
      async (_command, args) => {
        calls.push(args);
        return { stdout: "" };
      },
      { readOnly: true },
    );

    await agent.ask("提案して", { cwd: "/work" });

    expect(calls).toEqual([["exec", "-s", "read-only", "-"]]);
  });
});
