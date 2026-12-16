import { GitBranch, Trash2 } from "lucide-react";
import { useState } from "react";
import { type PendingChanges, removeWorktree } from "./removeWorktree";

export type WorktreeView = { path: string; branch: string; removed?: true };

// worktree で動いた実行の、ブランチと場所。変更は git log や git diff でこのブランチから受け取る。
// 片付けはフォルダだけを消し、ブランチは残す。受け取っていない変更があれば、中身を見せて確かめてから消す
export function WorktreeInfo({ runId, worktree }: { runId: string; worktree: WorktreeView }) {
  const [removed, setRemoved] = useState(worktree.removed === true);
  const [pending, setPending] = useState<PendingChanges>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const remove = async (confirmed: boolean) => {
    setBusy(true);
    setError(undefined);
    const result = await removeWorktree(runId, confirmed);
    setBusy(false);
    if (result.kind === "removed") {
      setRemoved(true);
      setPending(undefined);
    } else if (result.kind === "pending") {
      setPending(result.pending);
    } else {
      setError(result.message);
    }
  };

  return (
    <div className="worktree-info">
      <div className="worktree-head">
        <GitBranch size={16} />
        <span>
          ブランチ <code>{worktree.branch}</code>（場所 <code>{worktree.path}</code>）
        </span>
        {removed ? (
          <span className="status archived">片付け済み（ブランチは残っています）</span>
        ) : (
          !pending && (
            <button type="button" className="secondary" disabled={busy} onClick={() => remove(false)}>
              <Trash2 size={16} />
              片付ける
            </button>
          )
        )}
      </div>
      {pending && (
        <div className="worktree-pending">
          <p>受け取っていない変更があります。片付けると、commit していない変更は戻せません。</p>
          {pending.uncommitted.length > 0 && (
            <>
              <span className="field-label">commit していない変更</span>
              <pre>{pending.uncommitted.join("\n")}</pre>
            </>
          )}
          {pending.commits.length > 0 && (
            <>
              <span className="field-label">どのリモートにもないコミット（ブランチには残ります）</span>
              <pre>{pending.commits.join("\n")}</pre>
            </>
          )}
          <div className="actions">
            <button type="button" className="secondary" disabled={busy} onClick={() => remove(true)}>
              <Trash2 size={16} />
              確かめたので片付ける
            </button>
            <button type="button" className="secondary" disabled={busy} onClick={() => setPending(undefined)}>
              やめる
            </button>
          </div>
        </div>
      )}
      {error && <p className="form-error">{error}</p>}
    </div>
  );
}
