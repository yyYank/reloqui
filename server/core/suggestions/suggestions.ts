export type SuggestionDraft = {
  projectId: string;
  // 「進める」で動かすフォルダ。cwd を持たせる前に作った提案にはない
  cwd?: string;
  title: string;
  reason: string;
  prompt: string;
};

const maxSuggestions = 5;

function isFilled(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function lastJsonBlock(output: string): unknown {
  const blocks = [...output.matchAll(/```json\s*\n([\s\S]*?)```/g)];
  const last = blocks.at(-1)?.[1];
  if (last === undefined) {
    return undefined;
  }
  try {
    return JSON.parse(last);
  } catch {
    return undefined;
  }
}

// エージェントの出力は形が崩れることがあるので、登録済みプロジェクトへの、そのプロジェクトで動かせるフォルダを指した、項目がそろった提案だけを使う
// 提案を受け付ける Project と、その Project で動かせるフォルダ
export type SuggestionTarget = { projectId: string; folders: string[] };

export function parseSuggestions(output: string, targets: SuggestionTarget[]): SuggestionDraft[] {
  const parsed = lastJsonBlock(output);
  if (!Array.isArray(parsed)) {
    return [];
  }
  const drafts: SuggestionDraft[] = [];
  for (const item of parsed) {
    const { projectId, cwd, title, reason, prompt } = (item ?? {}) as Record<string, unknown>;
    const target = targets.find((t) => t.projectId === projectId);
    const runnable = target !== undefined && typeof cwd === "string" && target.folders.includes(cwd);
    if (runnable && isFilled(projectId) && isFilled(title) && isFilled(reason) && isFilled(prompt)) {
      drafts.push({ projectId, cwd, title, reason, prompt });
    }
  }
  return drafts.slice(0, maxSuggestions);
}
