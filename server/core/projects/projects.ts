import { type JsonProjectStore, type NewProject, type Project, projectPath } from "./projectStore";
import type { JsonTaskStore } from "../schedules/taskStore";

// いまの画面と API は、Project を名前とパス 1 つとして受け渡す
export type ProjectResponse = { id: string; name: string; path: string };

export type ProjectEntry = ProjectResponse & { scheduleCount: number };

export function toProjectResponse(project: Project): ProjectResponse {
  return { id: project.id, name: project.name, path: projectPath(project) };
}

export async function listProjects(projectStore: JsonProjectStore, taskStore: JsonTaskStore): Promise<ProjectEntry[]> {
  const tasks = await taskStore.list();
  return (await projectStore.list()).map((project) => ({
    ...toProjectResponse(project),
    scheduleCount: tasks.filter((task) => task.schedule && task.cwd === projectPath(project)).length,
  }));
}

export function parseNewProject(body: unknown): NewProject | undefined {
  const { name, path } = (body ?? {}) as Record<string, unknown>;
  if (typeof name !== "string" || name.trim() === "" || typeof path !== "string" || path.trim() === "") {
    return undefined;
  }
  return { name: name.trim(), folders: [{ name: name.trim(), path: path.trim() }] };
}
