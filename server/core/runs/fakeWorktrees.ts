import type { Worktrees } from "./worktree";

// テスト用。git を動かさず、渡した操作だけを差し替える。既定では変更なしの worktree を /wt/<実行ID> に作る
export function fakeWorktrees(overrides: Partial<Worktrees> = {}): Worktrees {
  return {
    create: async (repoDir, runId) => ({ path: `/wt/${runId}`, branch: `reloqui/${runId}`, repoDir }),
    pending: async () => ({ uncommitted: [], commits: [] }),
    remove: async () => {},
    restore: async () => {},
    ...overrides,
  };
}
