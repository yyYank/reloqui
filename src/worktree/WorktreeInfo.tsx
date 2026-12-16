import { GitBranch } from "lucide-react";

export type WorktreeView = { path: string; branch: string };

// worktree で動いた実行の、ブランチと場所。変更は git log や git diff でこのブランチから受け取る
export function WorktreeInfo({ worktree }: { worktree: WorktreeView }) {
  return (
    <div className="worktree-info">
      <GitBranch size={16} />
      <span>
        ブランチ <code>{worktree.branch}</code>（場所 <code>{worktree.path}</code>）
      </span>
    </div>
  );
}
