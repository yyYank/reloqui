import { execFile } from "node:child_process";
import { homedir } from "node:os";

export type ExecOptions = { cwd?: string; timeoutMs?: number };

export type Exec = (
  command: string,
  args: string[],
  input: string,
  options: ExecOptions,
) => Promise<{ stdout: string }>;

// CLI が止まったままだと後の定期実行もすべて待たされるので、既定で 30 分で打ち切る
const defaultTimeoutMs = 30 * 60_000;

function formatDuration(ms: number): string {
  return ms >= 60_000 ? `${Math.round(ms / 60_000)}分` : `${ms / 1000}秒`;
}

export function execWithStdin(
  command: string,
  args: string[],
  input: string,
  options: ExecOptions,
): Promise<{ stdout: string }> {
  return new Promise((resolve, reject) => {
    const timeout = options.timeoutMs ?? defaultTimeoutMs;
    const child = execFile(command, args, { cwd: options.cwd || homedir(), timeout }, (error, stdout, stderr) => {
      // 出力が maxBuffer を超えたときも killed になるので、タイムアウトとは区別する
      if (error?.killed && error.code !== "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") {
        reject(new Error(`タイムアウトしました（${formatDuration(timeout)}）\n${stdout}\n${stderr}`));
        return;
      }
      if (error) {
        reject(new Error(`${error.message}\n${stderr}`));
        return;
      }
      resolve({ stdout });
    });
    child.stdin?.end(input);
  });
}
