import { type Exec, execWithStdin } from "./exec";
import type { Runner } from "./runTask";

export type ShellName = "sh" | "bash" | "zsh";

// AI を介さずにコマンドを動かす。-s でコマンドを stdin から読ませ、正常終了なら完了とする
// 異常終了は exec が失敗として返すので、そのまま実行の失敗になる
export function createShellRunner(shell: ShellName, exec: Exec = execWithStdin): Runner {
  return {
    run: async (prompt, options) => ({ output: (await exec(shell, ["-s"], prompt, options)).stdout, outcome: "done" }),
  };
}
