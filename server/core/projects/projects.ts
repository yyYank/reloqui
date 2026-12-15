import { type JsonProjectStore, type NewProject, type Project, projectPath } from "./projectStore";
import type { JsonTaskStore } from "../schedules/taskStore";
import { projectIdOf } from "./taskProject";

// いまの画面と API は、Project を名前とパス 1 つとして受け渡す
export type ProjectResponse = { id: string; name: string; path: string };

export type ProjectEntry = ProjectResponse & { scheduleCount: number };

export function toProjectResponse(project: Project): ProjectResponse {
  return { id: project.id, name: project.name, path: projectPath(project) };
}

export async function listProjects(projectStore: JsonProjectStore, taskStore: JsonTaskStore): Promise<ProjectEntry[]> {
  const tasks = await taskStore.list();
  const projects = await projectStore.list();
  return projects.map((project) => ({
    ...toProjectResponse(project),
    scheduleCount: tasks.filter((task) => task.schedule && projectIdOf(task, projects) === project.id).length,
  }));
}

// Project を消しても、属していたタスクは消さずに未分類へ戻す
export async function deleteProject(
  projectStore: JsonProjectStore,
  taskStore: JsonTaskStore,
  id: string,
): Promise<boolean> {
  const projects = await projectStore.list();
  if (!projects.some((project) => project.id === id)) {
    return false;
  }
  const belonging = (await taskStore.list()).filter((task) => projectIdOf(task, projects) === id);
  await taskStore.assignProject(
    belonging.map((task) => task.id),
    null,
  );
  return projectStore.delete(id);
}

export function parseNewProject(body: unknown): NewProject | undefined {
  const { name, path } = (body ?? {}) as Record<string, unknown>;
  if (typeof name !== "string" || name.trim() === "" || typeof path !== "string" || path.trim() === "") {
    return undefined;
  }
  return { name: name.trim(), folders: [{ name: name.trim(), path: path.trim() }] };
}
