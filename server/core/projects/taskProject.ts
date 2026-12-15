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
