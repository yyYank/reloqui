import { type Exec, execWithStdin } from "./exec";
import type { Agent } from "./runTask";

// 指示文は stdin で渡す。argv に入れると - 始まりの指示文がオプションとして解釈される
export function createClaudeAgent(exec: Exec = execWithStdin): Agent {
  return async (prompt, options) => (await exec("claude", ["-p"], prompt, options)).stdout;
}
