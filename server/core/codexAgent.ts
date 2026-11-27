import { type Exec, execWithStdin } from "./exec";
import type { Agent } from "./runTask";

// 既定の読み取り専用 sandbox では gh などの通信や認証が使えないので、作業フォルダへの書き込みと通信を許可する
const sandboxArgs = ["-s", "workspace-write", "-c", "sandbox_workspace_write.network_access=true"];

// "-" を渡すと codex exec は指示文を stdin から読む
export function createCodexAgent(exec: Exec = execWithStdin): Agent {
  return async (prompt, options) => (await exec("codex", ["exec", ...sandboxArgs, "-"], prompt, options)).stdout;
}
