import { join } from "node:path";
import type { Exec } from "./exec";
import { execWithStdin } from "./exec";

// 実行ごとに作る worktree。ブランチ名は reloqui が決める
export type Worktree = { path: string; branch: string };

export interface Worktrees {
  create(repoDir: string, runId: string): Promise<Worktree>;
}

// git の準備は数秒で終わる。通信が止まったときに実行全体の 30 分を待たないよう、短く打ち切る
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
  const git = async (cwd: string, ...args: string[]) =>
    (await exec("git", args, "", { cwd, timeoutMs: gitTimeoutMs })).stdout.trim();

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
      const worktree = { path: join(baseDir, runId), branch: `reloqui/${runId}` };
      await step(
        () => git(repoDir, "worktree", "add", "-b", worktree.branch, worktree.path, base),
        "worktree を作れませんでした",
      );
      return worktree;
    },
  };
}
