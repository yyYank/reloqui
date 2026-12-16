// 受け取っていない変更。中身は server/core/runs/worktree.ts と同じ
export type PendingChanges = { uncommitted: string[]; commits: string[] };

export type RemoveResult =
  | { kind: "removed" }
  | { kind: "pending"; pending: PendingChanges }
  | { kind: "error"; message: string };

// 実行の worktree を片付ける。受け取っていない変更があれば、確かめてもらうために中身を返す
export async function removeWorktree(
  runId: string,
  confirmed: boolean,
  fetchFn: typeof fetch = fetch,
): Promise<RemoveResult> {
  try {
    const res = await fetchFn(`/api/runs/${runId}/worktree/remove`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmed }),
    });
    if (res.ok) {
      return { kind: "removed" };
    }
    const body = (await res.json().catch(() => ({}))) as { error?: string; pending?: PendingChanges };
    if (res.status === 409 && body.pending) {
      return { kind: "pending", pending: body.pending };
    }
    return { kind: "error", message: body.error ?? `片付けられませんでした（${res.status}）` };
  } catch (error) {
    return { kind: "error", message: error instanceof Error ? error.message : String(error) };
  }
}
