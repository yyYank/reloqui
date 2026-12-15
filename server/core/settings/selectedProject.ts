import type { Project } from "../projects/projectStore";

// 切り替えで選べるのは「すべて」「未分類」と、登録した Project
export const ALL_PROJECTS = "all";
export const UNCLASSIFIED = "unclassified";

export function isSelectableProject(value: unknown, projects: Project[]): value is string {
  return value === ALL_PROJECTS || value === UNCLASSIFIED || projects.some((project) => project.id === value);
}

// 一度も選んでいないときと、選んでいた Project が削除されたときは「すべて」にする
export function resolveSelectedProject(stored: string | undefined, projects: Project[]): string {
  return isSelectableProject(stored, projects) ? stored : ALL_PROJECTS;
}
