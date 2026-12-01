import { type Agent, createCliAgent } from "./agent";
import { type Exec, execWithStdin } from "../exec";

// 個人情報を外のサーバーへ送らないよう、codex の考える役を手元の ollama のモデルに替える。
// ollama-launch は `ollama launch codex --config` が ~/.codex に作る設定で、送信先を手元の ollama に向ける
const localModelArgs = ["--profile", "ollama-launch"];
// codex の web 検索は ollama のサーバーで動くので、指示文が外へ出ないように止める
const noWebSearchArgs = ["-c", 'web_search="disabled"'];
// slack などの CLI を動かせるように、作業フォルダへの書き込みと通信を許可する
const writableSandboxArgs = ["-s", "workspace-write", "-c", "sandbox_workspace_write.network_access=true"];

// "-" を渡すと codex exec は指示文を stdin から読む
export function createOllamaAgent(exec: Exec = execWithStdin): Agent {
  return createCliAgent("codex", ["exec", ...localModelArgs, ...noWebSearchArgs, ...writableSandboxArgs, "-"], exec);
}
