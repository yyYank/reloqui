import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { type Agent, createCliAgent } from "./agent";
import { type Exec, execWithStdin } from "../exec";

// 個人情報を外のサーバーへ送らないよう、codex の考える役を手元の ollama のモデルに替える。事情は docs/ollama-runner.md
// ふだんの ~/.codex には ChatGPT のログイン情報があるので使わず、scripts/setup-codex-ollama.sh が作る専用の設定フォルダで動かす
export const defaultCodexHome = join(homedir(), ".reloqui", "codex-ollama");

// 設定ファイルに頼らず、送信先を手元の ollama に固定し、外への送信を止める設定を必ず付ける。
// 設定フォルダに ollama-local がなければ codex は起動に失敗するので、ほかの送信先へは流れない
const localOnlyArgs = [
  ["model_provider", '"ollama-local"'],
  // web 検索は ollama のサーバーで動く
  ["web_search", '"disabled"'],
  ["check_for_update_on_startup", "false"],
  // 利用状況の数値を chatgpt.com へ送らない
  ["analytics.enabled", "false"],
  ["feedback.enabled", "false"],
  ["otel.exporter", '"none"'],
  ["otel.trace_exporter", '"none"'],
  ["otel.metrics_exporter", '"none"'],
  // chatgpt.com のプラグインやアプリ連携を使わない
  ["features.remote_plugin", "false"],
  ["features.apps", "false"],
].flatMap(([key, value]) => ["-c", `${key}=${value}`]);

// slack などの CLI を動かせるように、作業フォルダへの書き込みと通信を許可する
const writableSandboxArgs = ["-s", "workspace-write", "-c", "sandbox_workspace_write.network_access=true"];

async function hasConfig(codexHome: string): Promise<boolean> {
  return (await stat(join(codexHome, "config.toml")).catch(() => undefined))?.isFile() === true;
}

// "-" を渡すと codex exec は指示文を stdin から読む
export function createOllamaAgent(
  exec: Exec = execWithStdin,
  { codexHome = defaultCodexHome }: { codexHome?: string } = {},
): Agent {
  const agent = createCliAgent("codex", ["exec", ...localOnlyArgs, ...writableSandboxArgs, "-"], exec, {
    CODEX_HOME: codexHome,
  });
  return {
    ask: async (prompt, options) => {
      if (!(await hasConfig(codexHome))) {
        throw new Error(`${codexHome}/config.toml がありません。scripts/setup-codex-ollama.sh で作ってください`);
      }
      return agent.ask(prompt, options);
    },
  };
}
