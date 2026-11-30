import type { JsonProjectStore, NewProject, Project } from "./projectStore";
import type { JsonTaskStore } from "../schedules/taskStore";

export type ProjectEntry = Project & { scheduleCount: number };

export async function listProjects(projectStore: JsonProjectStore, taskStore: JsonTaskStore): Promise<ProjectEntry[]> {
  const tasks = await taskStore.list();
  return (await projectStore.list()).map((project) => ({
    ...project,
    scheduleCount: tasks.filter((task) => task.schedule && task.cwd === project.path).length,
  }));
}

export function parseNewProject(body: unknown): NewProject | undefined {
  const { name, path } = (body ?? {}) as Record<string, unknown>;
  if (typeof name !== "string" || name.trim() === "" || typeof path !== "string" || path.trim() === "") {
    return undefined;
  }
  return { name: name.trim(), path: path.trim() };
}
