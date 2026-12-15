import { stat } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { type Exec, type ExecOptions, execWithStdin } from "../exec";
import type { Script } from "./parser";

export interface Interpreter {
  run(script: Script, options: ExecOptions): Promise<string>;
}

async function isDirectory(path: string): Promise<boolean> {
  return (await stat(path).catch(() => undefined))?.isDirectory() === true;
}

// 各コマンドはシェルを通さず、コマンドと引数に分けたまま execFile で順に実行する。失敗したらそこで止める。
// cd は builtin として作業フォルダを変え、後のコマンドはそのフォルダで動かす
// onOutput には、何番目のどのコマンドを動かしているかだけを知らせる。コマンド自体の出力は渡さない
// formatOutput は各コマンドの stdout を出力に残す前に整える。例外を投げたら、そのコマンドの失敗として扱う
export function createInterpreter(
  exec: Exec = execWithStdin,
  formatOutput: (stdout: string) => string = (stdout) => stdout,
): Interpreter {
  return {
    async run(script, options) {
      const outputs: string[] = [];
      let cwd = options.cwd || homedir();
      for (const [index, { argv }] of script.commands.entries()) {
        const [command, ...args] = argv;
        const header = `$ ${argv.join(" ")}`;
        options.onOutput?.(`${index + 1}/${script.commands.length} ${header}\n`);
        try {
          if (command === "cd") {
            const target = resolve(cwd, args[0]);
            if (!(await isDirectory(target))) {
              throw new Error(`フォルダがありません: ${target}`);
            }
            cwd = target;
            outputs.push(header);
            continue;
          }
          const { stdout } = await exec(command, args, "", { ...options, cwd, onOutput: undefined });
          outputs.push(`${header}\n${formatOutput(stdout).trimEnd()}`);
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
