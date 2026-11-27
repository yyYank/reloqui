import { execFile } from "node:child_process";
import type { Agent } from "./runTask";

export type Exec = (command: string, args: string[], input: string) => Promise<{ stdout: string }>;

// 指示文は stdin で渡す。argv に入れると - 始まりの指示文がオプションとして解釈される
export function createClaudeAgent(exec: Exec = execWithStdin): Agent {
  return async (prompt) => (await exec("claude", ["-p"], prompt)).stdout;
}

function execWithStdin(command: string, args: string[], input: string): Promise<{ stdout: string }> {
  return new Promise((resolve, reject) => {
    const child = execFile(command, args, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(`${error.message}\n${stderr}`));
        return;
      }
      resolve({ stdout });
    });
    child.stdin?.end(input);
  });
}
