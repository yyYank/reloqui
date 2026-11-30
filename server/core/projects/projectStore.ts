import { randomUUID } from "node:crypto";
import { readJsonArray, writeJson } from "../jsonFile";

export type Project = {
  id: string;
  name: string;
  path: string;
};

export type NewProject = Omit<Project, "id">;

export class JsonProjectStore {
  constructor(private readonly filePath: string) {}

  async create(input: NewProject): Promise<Project> {
    const projects = await this.list();
    const project: Project = { id: randomUUID(), ...input };
    await writeJson(this.filePath, [...projects, project]);
    return project;
  }

  async list(): Promise<Project[]> {
    return readJsonArray<Project>(this.filePath);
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
