import { createClaudeAgent } from "./agents/claudeAgent";
import { type Exec, execWithStdin } from "./exec";
import { createAgentRunner, type Runner } from "./runTask";

// スケジュールごとの許可するツールを読むので、実行のたびに claude の Agent を作る
export function createClaudeRunner(exec: Exec = execWithStdin): Runner {
  return {
    run: (prompt, options, task) =>
      createAgentRunner(createClaudeAgent(exec, { allowedTools: task?.allowedTools })).run(prompt, options),
  };
}
