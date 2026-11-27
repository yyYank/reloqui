export type ProjectOption = { id: string; name: string; path: string };

// 作業フォルダが登録済みプロジェクトのパスならそのプロジェクトを、それ以外は直接入力を選んだ状態にする
export function folderChoice(cwd: string, projects: ProjectOption[]): string {
  return projects.find((project) => project.path === cwd)?.id ?? "custom";
}
