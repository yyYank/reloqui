import { type Agent, createCliAgent } from "./agent";
import { type Exec, execWithStdin } from "../exec";

export function createClaudeAgent(exec: Exec = execWithStdin): Agent {
  return createCliAgent("claude", ["-p"], exec);
}
