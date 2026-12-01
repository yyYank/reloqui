import { describe, expect, it } from "vitest";
import { createOllamaAgent } from "./ollamaAgent";

describe("createOllamaAgent", () => {
  // 指示文を外のサーバーへ送らないよう、手元の ollama を向く設定と web 検索の無効化をつけて codex exec - に stdin で渡すことを検証する
  it("手元の ollama 用の設定で codex exec - に指示文をstdinで渡し標準出力を返す", async () => {
    const calls: unknown[] = [];
    const agent = createOllamaAgent(async (command, args, input, options) => {
      calls.push({ command, args, input, options });
      return { stdout: "投稿しました" };
    });

    const output = await agent.ask("Slackに投稿して", { cwd: "/work" });

    expect(output).toBe("投稿しました");
    expect(calls).toEqual([
      {
        command: "codex",
        args: [
          "exec",
          "--profile",
          "ollama-launch",
          "-c",
          'web_search="disabled"',
          "-s",
          "workspace-write",
          "-c",
          "sandbox_workspace_write.network_access=true",
          "-",
        ],
        input: "Slackに投稿して",
        options: { cwd: "/work" },
      },
    ]);
  });
});
