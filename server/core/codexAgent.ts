import { type Exec, execWithStdin } from "./exec";
import type { Agent } from "./runTask";

// "-" を渡すと codex exec は指示文を stdin から読む
export function createCodexAgent(exec: Exec = execWithStdin): Agent {
  return async (prompt, options) => (await exec("codex", ["exec", "-"], prompt, options)).stdout;
}
