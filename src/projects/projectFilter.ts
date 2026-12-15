// 切り替えで選べるのは「すべて」「未分類」と、登録した Project。中身は server/core/settings/selectedProject.ts と同じ
export const ALL_PROJECTS = "all";
export const UNCLASSIFIED = "unclassified";

export function matchesProject(projectId: string | null | undefined, selected: string): boolean {
  if (selected === ALL_PROJECTS) {
    return true;
  }
  if (selected === UNCLASSIFIED) {
    return projectId == null;
  }
  return projectId === selected;
}

// 新しく登録するときは、選んでいる Project に入れる。「すべて」「未分類」のときは未分類
export function defaultProjectId(selected: string): string | null {
  return selected === ALL_PROJECTS || selected === UNCLASSIFIED ? null : selected;
}
