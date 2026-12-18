import { type Agent, createCliAgent } from "./agent";
import { type Exec, execWithStdin } from "../exec";

// --allowedTools は後ろの引数をまとめて受け取るので、最後に置く。指示文は stdin で渡すので後ろに何も続かない
export function createClaudeAgent(
  exec: Exec = execWithStdin,
  { allowedTools = [] }: { allowedTools?: string[] } = {},
): Agent {
  const toolArgs = allowedTools.length > 0 ? ["--allowedTools", ...allowedTools] : [];
  return createCliAgent("claude", ["-p", ...toolArgs], exec);
}
