import type { Project } from "../projects/projectStore";

export type SuggestionDraft = {
  projectId: string;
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

// エージェントの出力は形が崩れることがあるので、登録済みプロジェクトへの、項目がそろった提案だけを使う
export function parseSuggestions(output: string, projects: Project[]): SuggestionDraft[] {
  const parsed = lastJsonBlock(output);
  if (!Array.isArray(parsed)) {
    return [];
  }
  const drafts: SuggestionDraft[] = [];
  for (const item of parsed) {
    const { projectId, title, reason, prompt } = (item ?? {}) as Record<string, unknown>;
    const known = projects.some((project) => project.id === projectId);
    if (known && isFilled(projectId) && isFilled(title) && isFilled(reason) && isFilled(prompt)) {
      drafts.push({ projectId, title, reason, prompt });
    }
  }
  return drafts.slice(0, maxSuggestions);
}
