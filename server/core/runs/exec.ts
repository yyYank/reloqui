import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { StringDecoder } from "node:string_decoder";
import { childPath, defaultChildPathOptions } from "./childPath";
import { killTree } from "./killTree";

export type ExecOptions = {
  cwd?: string;
  timeoutMs?: number;
  env?: Record<string, string>;
  // 出力（stdout と stderr）が届くたびに呼ぶ。渡さなければ、終わってからまとめて返すだけ
  onOutput?: (text: string) => void;
  // 人が止めたときの合図。届いたら、動かしているコマンドを子孫のプロセスごと止める
  signal?: AbortSignal;
  // 終了を頼んでから、強制終了するまで待つ時間
  killGraceMs?: number;
};

export type Exec = (
  command: string,
  args: string[],
  input: string,
  options: ExecOptions,
) => Promise<{ stdout: string }>;

// CLI が止まったままだと後の定期実行もすべて待たされるので、既定で 60 分で打ち切る
export const defaultTimeoutMs = 60 * 60_000;

const defaultKillGraceMs = 5_000;
const stoppedMessage = "人が停止しました";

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
  const { signal: stopSignal } = options;
  if (stopSignal?.aborted) {
    return Promise.reject(new Error(stoppedMessage));
  }
  return new Promise((resolve, reject) => {
    const timeout = options.timeoutMs ?? defaultTimeoutMs;
    // 今の環境変数に足す。PATH は作業フォルダの mise.toml に合う版で動くよう作り直す。env で PATH を渡したらそれを使う
    const env = {
      ...process.env,
      PATH: childPath(process.env.PATH, defaultChildPathOptions()),
      ...options.env,
    };
    const child = spawn(command, args, { cwd: options.cwd || homedir(), env });
    const stdoutChunks: Buffer[] = [];
    let stderrTail = Buffer.alloc(0);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeout);
    const stop = () => {
      clearTimeout(timer);
      void killTree(child, options.killGraceMs ?? defaultKillGraceMs);
    };
    stopSignal?.addEventListener("abort", stop, { once: true });
    const finish = () => {
      clearTimeout(timer);
      stopSignal?.removeEventListener("abort", stop);
    };

    // 文字の途中で分かれて届くことがあるので、stdout と stderr を別々につないで文字に直す
    const notifier = () => {
      const decoder = new StringDecoder("utf8");
      return (chunk: Buffer) => {
        const text = options.onOutput && decoder.write(chunk);
        if (text) {
          options.onOutput?.(text);
        }
      };
    };
    const notifyStdout = notifier();
    const notifyStderr = notifier();

    child.stdout.on("data", (chunk: Buffer) => {
      notifyStdout(chunk);
      stdoutChunks.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      notifyStderr(chunk);
      stderrTail = Buffer.concat([stderrTail, chunk]).subarray(-stderrTailBytes);
    });
    // 入力を読まずに終わるコマンドへ書き込むと EPIPE になる。結果は終了コードで判定するので無視する
    child.stdin.on("error", () => {});

    child.on("error", (error) => {
      finish();
      reject(new Error(`${error.message}\n${stderrTail.toString()}`));
    });
    child.on("close", (code, signal) => {
      finish();
      const stdout = Buffer.concat(stdoutChunks).toString();
      const stderr = stderrTail.toString();
      if (stopSignal?.aborted) {
        reject(new Error(`${stoppedMessage}\n${stdout}\n${stderr}`));
        return;
      }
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
