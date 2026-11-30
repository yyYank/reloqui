import { planCommands } from "./commandLine";
import { type Exec, execWithStdin } from "./exec";
import type { Runner } from "./runTask";

// AI もシェルも介さずにコマンドを動かす。実行のたびに許可リストを読み直し、1行でも合わなければ何も動かさない。
// 各行はコマンドと引数に分けて execFile で直接実行するので、; や $() などがシェルに解釈されることはない
export function createCommandRunner(allowedCommands: () => Promise<string[]>, exec: Exec = execWithStdin): Runner {
  return {
    run: async (prompt, options) => {
      const plan = planCommands(prompt, await allowedCommands());
      if (!plan.ok) {
        throw new Error(plan.reason);
      }
      const outputs: string[] = [];
      for (const [command, ...args] of plan.commands) {
        const header = `$ ${[command, ...args].join(" ")}`;
        try {
          const { stdout } = await exec(command, args, "", options);
          outputs.push(`${header}\n${stdout.trimEnd()}`);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          // 途中で失敗しても、それまでに動いたコマンドの出力を残す
          throw new Error([...outputs, `${header}\n${message}`].join("\n\n"));
        }
      }
      return { output: outputs.join("\n\n"), outcome: "done" };
    },
  };
}

// AI を介さない実行は続きを頼めないので、「続きを進める」を出さない
export function isCommand(agent: string | undefined): boolean {
  return agent === "command";
}
