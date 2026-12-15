import type { Task } from "../schedules/taskStore";
import type { Project } from "./projectStore";

// タスクが属する Project の ID。null は未分類。
// Project を持たせる前に登録したタスク（projectId の項目がない）は、作業フォルダが Project のフォルダと同じならその Project に属するものとして扱う
export function projectIdOf(task: Pick<Task, "projectId" | "cwd">, projects: Project[]): string | null {
  if (task.projectId !== undefined) {
    return task.projectId !== null && projects.some((project) => project.id === task.projectId) ? task.projectId : null;
  }
  return projects.find((project) => project.folders.some((folder) => folder.path === task.cwd))?.id ?? null;
}

// 実行が属する Project は、その実行のタスクからたどる。タスクが削除済み（提案を作った実行を含む）なら未分類
export function runProjectId(taskId: string, tasks: Task[], projects: Project[]): string | null {
  const task = tasks.find((t) => t.id === taskId);
  return task ? projectIdOf(task, projects) : null;
}

// 提案が属する Project。その Project が削除済みなら未分類
export function suggestionProjectId(projectId: string, projects: Project[]): string | null {
  return projects.some((project) => project.id === projectId) ? projectId : null;
}
