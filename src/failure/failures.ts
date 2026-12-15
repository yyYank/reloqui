export type FailureCandidate = { state: string; archived: boolean };

// Failure に出して数えるのは、アーカイブしていない失敗の実行。Inbox でアーカイブすると数えなくなる
export function isActiveFailure(entry: FailureCandidate): boolean {
  return entry.state === "failed" && !entry.archived;
}
