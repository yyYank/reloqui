import { type Exec, type ExecOptions, execWithStdin } from "../exec";
import type { Script } from "./parser";

export interface Interpreter {
  run(script: Script, options: ExecOptions): Promise<string>;
}

// 各コマンドはシェルを通さず、コマンドと引数に分けたまま execFile で順に実行する。失敗したらそこで止める
export function createInterpreter(exec: Exec = execWithStdin): Interpreter {
  return {
    async run(script, options) {
      const outputs: string[] = [];
      for (const { argv } of script.commands) {
        const [command, ...args] = argv;
        const header = `$ ${argv.join(" ")}`;
        try {
          const { stdout } = await exec(command, args, "", options);
          outputs.push(`${header}\n${stdout.trimEnd()}`);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          // 途中で失敗しても、それまでに動いたコマンドの出力を残す
          throw new Error([...outputs, `${header}\n${message}`].join("\n\n"));
        }
      }
      return outputs.join("\n\n");
    },
  };
}
