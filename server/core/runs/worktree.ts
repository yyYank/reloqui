import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Exec } from "./exec";
import { execWithStdin } from "./exec";

// 実行ごとに作る worktree。ブランチ名は reloqui が決める。repoDir は作った元のリポジトリ（片付けに使う）
export type Worktree = { path: string; branch: string; repoDir?: string };

// 受け取っていない変更。uncommitted は commit していない変更、commits はどのリモートにもないコミット
export type PendingChanges = { uncommitted: string[]; commits: string[] };

export interface Worktrees {
  create(repoDir: string, runId: string): Promise<Worktree>;
  // フォルダがもうなければ、変更なしとして返す
  pending(worktree: Worktree): Promise<PendingChanges>;
  // フォルダと git worktree の登録を消す。ブランチは残す。フォルダがもうなくても失敗しない
  remove(worktree: Worktree): Promise<void>;
  // 片付けたあとに続きを頼まれたら、残したブランチから同じ場所に作り直す。フォルダがあれば何もしない
  restore(worktree: Worktree): Promise<void>;
}

// git の準備は数秒で終わる。通信が止まったときに実行全体の 60 分を待たないよう、短く打ち切る
const gitTimeoutMs = 2 * 60_000;

// 失敗の理由に、人間がする直し方を添える
async function step<T>(run: () => Promise<T>, howToFix: string): Promise<T> {
  try {
    return await run();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`${howToFix}\n${detail}`);
  }
}

// 実行の記録の ID からブランチと置き場所を決める。指示文やタスク名の文字は使わない
export function createGitWorktrees(baseDir: string, exec: Exec = execWithStdin): Worktrees {
  // シェルを通さず、コマンドと引数を分けて動かす
  const gitRaw = async (cwd: string, ...args: string[]) =>
    (await exec("git", args, "", { cwd, timeoutMs: gitTimeoutMs })).stdout;
  const git = async (cwd: string, ...args: string[]) => (await gitRaw(cwd, ...args)).trim();
  const lines = (text: string) => text.split("\n").filter((line) => line.trim() !== "");
  const repoOf = (worktree: Worktree): string => {
    if (!worktree.repoDir) {
      throw new Error(`worktree の元のリポジトリが分かりません（${worktree.path}）`);
    }
    return worktree.repoDir;
  };

  return {
    create: async (repoDir, runId) => {
      await step(
        () => git(repoDir, "rev-parse", "--show-toplevel"),
        `作業フォルダが git リポジトリではありません（${repoDir}）。git リポジトリを作業フォルダにするか、worktree で動かす設定をオフにしてください`,
      );
      await step(
        () => git(repoDir, "fetch", "origin"),
        "origin から取得できませんでした。作業フォルダで git fetch origin が通るか確かめてください",
      );
      const base = await step(
        () => git(repoDir, "symbolic-ref", "--short", "refs/remotes/origin/HEAD"),
        "リモートのデフォルトブランチが分かりません。作業フォルダで git remote set-head origin --auto を実行してください",
      );
      const worktree = { path: join(baseDir, runId), branch: `reloqui/${runId}`, repoDir };
      await step(
        () => git(repoDir, "worktree", "add", "-b", worktree.branch, worktree.path, base),
        "worktree を作れませんでした",
      );
      return worktree;
    },
    pending: async (worktree) => {
      if (!existsSync(worktree.path)) {
        return { uncommitted: [], commits: [] };
      }
      // 行の先頭の空白も状態を表すので、全体を trim しない
      const uncommitted = lines(await gitRaw(worktree.path, "status", "--porcelain"));
      const commits = lines(await git(worktree.path, "log", "--oneline", "HEAD", "--not", "--remotes"));
      return { uncommitted, commits };
    },
    remove: async (worktree) => {
      const repoDir = repoOf(worktree);
      if (existsSync(worktree.path)) {
        await git(repoDir, "worktree", "remove", "--force", worktree.path);
        return;
      }
      // フォルダだけ先に消えたときは、残った登録を片付ける
      await git(repoDir, "worktree", "prune");
    },
    restore: async (worktree) => {
      if (existsSync(worktree.path)) {
        return;
      }
      const repoDir = repoOf(worktree);
      await git(repoDir, "worktree", "prune");
      await step(
        () => git(repoDir, "worktree", "add", worktree.path, worktree.branch),
        `片付けた worktree を、ブランチ ${worktree.branch} から作り直せませんでした`,
      );
    },
  };
}
