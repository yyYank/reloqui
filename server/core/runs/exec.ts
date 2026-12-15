import { spawn } from "node:child_process";
import { homedir } from "node:os";

export type ExecOptions = { cwd?: string; timeoutMs?: number; env?: Record<string, string> };

export type Exec = (
  command: string,
  args: string[],
  input: string,
  options: ExecOptions,
) => Promise<{ stdout: string }>;

// CLI が止まったままだと後の定期実行もすべて待たされるので、既定で 30 分で打ち切る
export const defaultTimeoutMs = 30 * 60_000;

function formatDuration(ms: number): string {
  return ms >= 60_000 ? `${Math.round(ms / 60_000)}分` : `${ms / 1000}秒`;
}

// codex は作業のログを stderr に大量に出す。全部を抱えるとメモリを使い切るので、エラーの表示に使う末尾だけを残す
const stderrTailBytes = 64 * 1024;

export function execWithStdin(
  command: string,
  args: string[],
  input: string,
  options: ExecOptions,
): Promise<{ stdout: string }> {
  return new Promise((resolve, reject) => {
    const timeout = options.timeoutMs ?? defaultTimeoutMs;
    // PATH などを失わないよう、今の環境変数に足す
    const env = options.env && { ...process.env, ...options.env };
    const child = spawn(command, args, { cwd: options.cwd || homedir(), env });
    const stdoutChunks: Buffer[] = [];
    let stderrTail = Buffer.alloc(0);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeout);

    child.stdout.on("data", (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => {
      stderrTail = Buffer.concat([stderrTail, chunk]).subarray(-stderrTailBytes);
    });
    // 入力を読まずに終わるコマンドへ書き込むと EPIPE になる。結果は終了コードで判定するので無視する
    child.stdin.on("error", () => {});

    child.on("error", (error) => {
      clearTimeout(timer);
      reject(new Error(`${error.message}\n${stderrTail.toString()}`));
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      const stdout = Buffer.concat(stdoutChunks).toString();
      const stderr = stderrTail.toString();
      if (timedOut) {
        reject(new Error(`タイムアウトしました（${formatDuration(timeout)}）\n${stdout}\n${stderr}`));
        return;
      }
      if (code !== 0) {
        const reason = signal ? `signal ${signal}` : `exit code ${code}`;
        reject(new Error(`Command failed: ${[command, ...args].join(" ")} (${reason})\n${stderr}`));
        return;
      }
      resolve({ stdout });
    });
    child.stdin.end(input);
  });
}
