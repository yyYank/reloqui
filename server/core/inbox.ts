import { parseOutcome, stripStatusLine } from "./outcome";
import type { JsonRunStore } from "./runStore";
import type { JsonTaskStore } from "./taskStore";

export type InboxEntry = {
  id: string;
  title: string;
  status: "needs-review" | "done";
  body: string;
  startedAt: string;
  finishedAt: string;
};

// 終わった実行（アーカイブ済みを除く）を新しい順に並べる。失敗や、エージェントが done と申告していないものは要確認にする
export async function listInbox(taskStore: JsonTaskStore, runStore: JsonRunStore): Promise<InboxEntry[]> {
  const tasks = await taskStore.list();
  const entries: InboxEntry[] = [];
  for (const run of await runStore.list()) {
    if (run.status === "running" || !run.finishedAt || run.archivedAt) {
      continue;
    }
    entries.push({
      id: run.id,
      title: tasks.find((task) => task.id === run.taskId)?.title ?? "削除されたタスク",
      status: run.status === "succeeded" ? parseOutcome(run.output ?? "") : "needs-review",
      body: run.status === "succeeded" ? stripStatusLine(run.output ?? "") : (run.error ?? ""),
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
    });
  }
  return entries.sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));
}
