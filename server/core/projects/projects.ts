import type { JsonProjectStore, NewProject, Project, ProjectFolder } from "./projectStore";
import type { JsonTaskStore } from "../schedules/taskStore";
import { projectIdOf } from "./taskProject";

export type ProjectEntry = Project & { scheduleCount: number };

export async function listProjects(projectStore: JsonProjectStore, taskStore: JsonTaskStore): Promise<ProjectEntry[]> {
  const tasks = await taskStore.list();
  const projects = await projectStore.list();
  return projects.map((project) => ({
    ...project,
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

function isFilled(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

// フォルダの名前は空でもよい。パスは必須
function parseFolder(value: unknown): ProjectFolder | undefined {
  const { name, path } = (value ?? {}) as Record<string, unknown>;
  if ((name !== undefined && typeof name !== "string") || !isFilled(path)) {
    return undefined;
  }
  return { name: (name ?? "").trim(), path: path.trim() };
}

export function parseNewProject(body: unknown): NewProject | undefined {
  const { name, folders } = (body ?? {}) as Record<string, unknown>;
  if (!isFilled(name) || !Array.isArray(folders)) {
    return undefined;
  }
  const parsed = folders.map(parseFolder);
  if (parsed.some((folder) => folder === undefined)) {
    return undefined;
  }
  return { name: name.trim(), folders: parsed as ProjectFolder[] };
}
