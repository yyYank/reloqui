import { randomUUID } from "node:crypto";
import { readJsonArray, writeJson } from "../jsonFile";
import type { SuggestionDraft } from "./suggestions";

// 提案を作る実行は、ふつうのタスクと区別するためにこの ID で記録する
export const SUGGEST_TASK_ID = "reloqui:suggest";
// 提案を作る実行にはタスクがないので、画面に出す題をここで決める
export const SUGGEST_TITLE = "次の一手の提案";

export type Suggestion = SuggestionDraft & {
  id: string;
  // 提案を作った実行
  runId: string;
  createdAt: string;
  archivedAt?: string;
  // 「進める」で作ったタスク
  acceptedTaskId?: string;
};

export class JsonSuggestionStore {
  constructor(private readonly filePath: string) {}

  async addMany(drafts: SuggestionDraft[], runId: string, now = new Date()): Promise<Suggestion[]> {
    const created = drafts.map((draft) => ({ id: randomUUID(), runId, createdAt: now.toISOString(), ...draft }));
    await writeJson(this.filePath, [...(await this.list()), ...created]);
    return created;
  }

  async list(): Promise<Suggestion[]> {
    return readJsonArray<Suggestion>(this.filePath);
  }

  async get(id: string): Promise<Suggestion | undefined> {
    return (await this.list()).find((suggestion) => suggestion.id === id);
  }

  async update(id: string, patch: Partial<Pick<Suggestion, "archivedAt" | "acceptedTaskId">>): Promise<void> {
    const suggestions = await this.list();
    if (!suggestions.some((suggestion) => suggestion.id === id)) {
      throw new Error(`suggestion not found: ${id}`);
    }
    await writeJson(
      this.filePath,
      suggestions.map((suggestion) => (suggestion.id === id ? { ...suggestion, ...patch } : suggestion)),
    );
  }
}
