import { describe, expect, it } from "vitest";
import { createCodexAgent } from "./codexAgent";

describe("createCodexAgent", () => {
  // 指示文をstdinでcodex exec -に渡し、作業フォルダを指定して標準出力を返すことを検証する
  it("codex exec - に指示文をstdinで渡し標準出力を返す", async () => {
    const calls: unknown[] = [];
    const agent = createCodexAgent(async (command, args, input, options) => {
      calls.push({ command, args, input, options });
      return { stdout: "同期しました" };
    });

    const output = await agent("Notionを同期して", { cwd: "/work" });

    expect(output).toBe("同期しました");
    expect(calls).toEqual([
      { command: "codex", args: ["exec", "-"], input: "Notionを同期して", options: { cwd: "/work" } },
    ]);
  });
});
