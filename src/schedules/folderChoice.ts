export type ProjectFolder = { name: string; path: string };

export type ProjectOption = { id: string; name: string; folders: ProjectFolder[] };

// 作業フォルダの選択肢は、選んだ Project のフォルダ。未分類とフォルダのない Project は直接入力だけ
export function projectFolders(projectId: string | null, projects: ProjectOption[]): ProjectFolder[] {
  return projects.find((project) => project.id === projectId)?.folders ?? [];
}

// 作業フォルダが選択肢のパスならその並び順を、それ以外は直接入力を選んだ状態にする
export function folderChoice(cwd: string, folders: ProjectFolder[]): string {
  const index = folders.findIndex((folder) => folder.path === cwd);
  return index === -1 ? "custom" : String(index);
}

export function projectLabel(projectId: string | null, projects: Pick<ProjectOption, "id" | "name">[]): string {
  return projects.find((project) => project.id === projectId)?.name ?? "未分類";
}
