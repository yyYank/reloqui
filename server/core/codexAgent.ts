import { type Exec, execWithStdin } from "./exec";
import type { Agent } from "./runTask";

// 既定の読み取り専用 sandbox では gh などの通信や認証が使えないので、作業フォルダへの書き込みと通信を許可する
const writableSandboxArgs = ["-s", "workspace-write", "-c", "sandbox_workspace_write.network_access=true"];
// 提案のように何も変更させたくない依頼は、読み取り専用で動かす
const readOnlySandboxArgs = ["-s", "read-only"];

// "-" を渡すと codex exec は指示文を stdin から読む
export function createCodexAgent(exec: Exec = execWithStdin, { readOnly = false } = {}): Agent {
  const sandboxArgs = readOnly ? readOnlySandboxArgs : writableSandboxArgs;
  return async (prompt, options) => (await exec("codex", ["exec", ...sandboxArgs, "-"], prompt, options)).stdout;
}
