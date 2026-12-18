import { describe, expect, it } from "vitest";
import { createOllamaAgent } from "./ollamaAgent";

// Slack などは reloqui が先に読むので、codex のコマンドの通信は止める。設定ファイルによらず引数で必ず付く
const sandboxArgs = ["-s", "workspace-write", "-c", "sandbox_workspace_write.network_access=false"];

function recordingExec(calls: unknown[]) {
  return async (command: string, args: string[], input: string, options: unknown) => {
    calls.push({ command, args, input, options });
    return { stdout: "投稿しました" };
  };
}

describe("createOllamaAgent", () => {
  // 指示文を外のサーバーへ送らないよう、設定フォルダを CODEX_HOME に渡し、
  // 送信先を手元の ollama に固定して外への送信を止める設定を付けて、codex exec - に stdin で渡すことを検証する
  it("送信を止める設定がオンなら、送信先の固定と止める設定を付けて codex exec - に渡す", async () => {
    const calls: unknown[] = [];
    const agent = createOllamaAgent(recordingExec(calls), { codexHome: "/data/codex-ollama/t1", blockOutbound: true });

    const output = await agent.ask("Slackに投稿して", { cwd: "/work" });

    expect(output).toBe("投稿しました");
    expect(calls).toEqual([
      {
        command: "codex",
        args: [
          "exec",
          "-c",
          'model_provider="ollama-local"',
          "-c",
          'web_search="disabled"',
          "-c",
          "check_for_update_on_startup=false",
          "-c",
          "analytics.enabled=false",
          "-c",
          "feedback.enabled=false",
          "-c",
          'otel.exporter="none"',
          "-c",
          'otel.trace_exporter="none"',
          "-c",
          'otel.metrics_exporter="none"',
          "-c",
          "features.remote_plugin=false",
          "-c",
          "features.apps=false",
          ...sandboxArgs,
          "-",
        ],
        input: "Slackに投稿して",
        options: { cwd: "/work", env: { CODEX_HOME: "/data/codex-ollama/t1" } },
      },
    ]);
  });

  // 送信を止める設定をオフにしても、送信先は手元の ollama に固定したままにすることを検証する
  it("送信を止める設定がオフでも、送信先の固定は付ける", async () => {
    const calls: unknown[] = [];
    const agent = createOllamaAgent(recordingExec(calls), { codexHome: "/h", blockOutbound: false });

    await agent.ask("確認して", { cwd: "/work" });

    expect(calls).toMatchObject([{ args: ["exec", "-c", 'model_provider="ollama-local"', ...sandboxArgs, "-"] }]);
  });
});
