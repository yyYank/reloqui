export type ProjectFolder = { name: string; path: string };

export type ProjectForm = { name: string; folders: ProjectFolder[] };

// 前後の空白を除き、名前もパスも空のフォルダの行（足しただけで書いていない行）は送らない
export function toProjectBody(form: ProjectForm): ProjectForm {
  return {
    name: form.name.trim(),
    folders: form.folders
      .map((folder) => ({ name: folder.name.trim(), path: folder.path.trim() }))
      .filter((folder) => folder.name !== "" || folder.path !== ""),
  };
}

export function deleteConfirmMessage(name: string, scheduleCount: number): string {
  return `「${name}」を削除しますか？属する定期実行 ${scheduleCount} 件は未分類に戻ります。`;
}
