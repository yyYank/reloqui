import { type Agent, createCliAgent } from "./agent";
import { type Exec, execWithStdin } from "../exec";

// --allowedTools は値を区切って読むので、書き方しだいで指示文と取り違えられる。--settings の JSON 1 つにまとめて渡す
export function createClaudeAgent(
  exec: Exec = execWithStdin,
  { allowedTools = [] }: { allowedTools?: string[] } = {},
): Agent {
  const toolArgs =
    allowedTools.length > 0 ? ["--settings", JSON.stringify({ permissions: { allow: allowedTools } })] : [];
  return createCliAgent("claude", ["-p", ...toolArgs], exec);
}
