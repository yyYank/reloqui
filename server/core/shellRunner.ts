import { type Exec, execWithStdin } from "./exec";
import type { Runner } from "./runTask";

export type ShellName = "sh" | "bash" | "zsh";

const shellNames: string[] = ["sh", "bash", "zsh"] satisfies ShellName[];

// AI を介さずにコマンドを動かす。-s でコマンドを stdin から読ませ、正常終了なら完了とする
// 異常終了は exec が失敗として返すので、そのまま実行の失敗になる
export function createShellRunner(shell: ShellName, exec: Exec = execWithStdin): Runner {
  return {
    run: async (prompt, options) => ({ output: (await exec(shell, ["-s"], prompt, options)).stdout, outcome: "done" }),
  };
}

// シェルの実行は AI に続きを頼めないので、「続きを進める」を出さない
export function isShell(agent: string | undefined): boolean {
  return agent !== undefined && shellNames.includes(agent);
}
