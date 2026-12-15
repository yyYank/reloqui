import { randomUUID } from "node:crypto";
import { readJsonArray, writeJson } from "../jsonFile";

export type ProjectFolder = {
  name: string;
  path: string;
};

export type Project = {
  id: string;
  name: string;
  folders: ProjectFolder[];
};

export type NewProject = Omit<Project, "id">;

type LegacyProject = { id: string; name: string; path: string };

// フォルダを 1 つだけ持っていた頃の Project は、そのフォルダを 1 個持つ形として読む
function withFolders(project: Project | LegacyProject): Project {
  if ("folders" in project) {
    return project;
  }
  const { path, ...rest } = project;
  return { ...rest, folders: [{ name: project.name, path }] };
}

// いまの画面と API は、Project のフォルダを 1 つのパスとして受け渡す
export function projectPath(project: Pick<Project, "folders">): string {
  return project.folders[0]?.path ?? "";
}

export class JsonProjectStore {
  constructor(private readonly filePath: string) {}

  async create(input: NewProject): Promise<Project> {
    const projects = await this.list();
    const project: Project = { id: randomUUID(), ...input };
    await writeJson(this.filePath, [...projects, project]);
    return project;
  }

  async list(): Promise<Project[]> {
    return (await readJsonArray<Project | LegacyProject>(this.filePath)).map(withFolders);
  }

  async update(id: string, input: NewProject): Promise<Project | undefined> {
    const projects = await this.list();
    if (!projects.some((project) => project.id === id)) {
      return undefined;
    }
    const updated: Project = { id, ...input };
    await writeJson(
      this.filePath,
      projects.map((project) => (project.id === id ? updated : project)),
    );
    return updated;
  }

  async delete(id: string): Promise<boolean> {
    const projects = await this.list();
    const rest = projects.filter((project) => project.id !== id);
    if (rest.length === projects.length) {
      return false;
    }
    await writeJson(this.filePath, rest);
    return true;
  }
}
