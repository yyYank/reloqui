import { type Exec, execWithStdin } from "./exec";
import type { Runner } from "./runTask";
import { compile } from "./sh";
import { createInterpreter } from "./sh/interpreter";

// AI もシェルも介さずにコマンドを動かす。実行のたびに許可リストを読み直し、1つでも合わなければ何も動かさない
export function createCommandRunner(allowedCommands: () => Promise<string[]>, exec: Exec = execWithStdin): Runner {
  const interpreter = createInterpreter(exec);
  return {
    run: async (prompt, options) => {
      const compiled = compile(prompt, await allowedCommands());
      if (!compiled.ok) {
        throw new Error(compiled.reason);
      }
      return { output: await interpreter.run(compiled.script, options), outcome: "done" };
    },
  };
}

// AI を介さない実行は続きを頼めないので、「続きを進める」を出さない
export function isCommand(agent: string | undefined): boolean {
  return agent === "command";
}
