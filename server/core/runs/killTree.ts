import { type ChildProcess, execFile } from "node:child_process";

// ps の「pid ppid」の一覧から、root の子孫を親から順に並べる
export function descendantsOf(root: number, psOutput: string): number[] {
  const processes = psOutput
    .trim()
    .split("\n")
    .map((line) => line.trim().split(/\s+/).map(Number));
  const found = [root];
  // 見つけた子も found の後ろに足すので、孫より下までたどる
  for (const parent of found) {
    found.push(...processes.filter(([, ppid]) => ppid === parent).map(([pid]) => pid));
  }
  return found.slice(1);
}

function listDescendants(root: number): Promise<number[]> {
  return new Promise((resolve) => {
    execFile("ps", ["-axo", "pid=,ppid="], (error, stdout) => resolve(error ? [] : descendantsOf(root, stdout)));
  });
}

function signalAll(child: ChildProcess, descendants: number[], signal: NodeJS.Signals): void {
  child.kill(signal);
  for (const pid of descendants) {
    try {
      process.kill(pid, signal);
    } catch {
      // すでに終わっている
    }
  }
}

// CLI はコマンドを別のプロセスで動かすので、CLI だけを止めると残る。子孫ごと終了を頼み、graceMs 待っても残れば強制終了する
export async function killTree(child: ChildProcess, graceMs: number): Promise<void> {
  // 親が終わると子孫をたどれなくなるので、終了を頼む前に調べる
  const descendants = child.pid === undefined ? [] : await listDescendants(child.pid);
  signalAll(child, descendants, "SIGTERM");
  setTimeout(() => {
    signalAll(child, descendants, "SIGKILL");
    // たどれなかった子孫が出力をつかんだままでも、実行を終わらせる
    child.stdout?.destroy();
    child.stderr?.destroy();
  }, graceMs).unref();
}
