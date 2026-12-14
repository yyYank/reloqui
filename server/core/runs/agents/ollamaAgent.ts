import { type Agent, createCliAgent } from "./agent";
import { type Exec, execWithStdin } from "../exec";

// 個人情報を外のサーバーへ送らないよう、codex の考える役を手元の ollama のモデルに替える。事情は docs/ollama-runner.md
// ふだんの ~/.codex には ChatGPT のログイン情報があるので使わず、reloqui が作る専用の設定フォルダ（codexHome）で動かす

// 送信先は設定ファイルに頼らず、手元の ollama に必ず固定する。
// 設定フォルダに ollama-local がなければ codex は起動に失敗するので、ほかの送信先へは流れない
const localProviderArgs = ["-c", 'model_provider="ollama-local"'];

// ollama 以外への送信を止める設定。設定ファイルにも書くが、書き漏れても効くように引数でも付ける
const blockOutboundArgs = [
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

// Slack などは reloqui が先に読んで指示文に添えるので、codex のコマンドには通信を許さない。
// 文中の指示にモデルが従っても、読んだ内容をコマンドで外へ送れないようにする。設定ファイルに頼らず引数で必ず付ける
const writableSandboxArgs = ["-s", "workspace-write", "-c", "sandbox_workspace_write.network_access=false"];

// "-" を渡すと codex exec は指示文を stdin から読む
export function createOllamaAgent(
  exec: Exec = execWithStdin,
  { codexHome, blockOutbound }: { codexHome: string; blockOutbound: boolean },
): Agent {
  const args = ["exec", ...localProviderArgs, ...(blockOutbound ? blockOutboundArgs : []), ...writableSandboxArgs, "-"];
  return createCliAgent("codex", args, exec, { CODEX_HOME: codexHome });
}
