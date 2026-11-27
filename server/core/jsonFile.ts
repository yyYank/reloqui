import { readFile, writeFile } from "node:fs/promises";

export async function readJsonArray<T>(filePath: string): Promise<T[]> {
  try {
    return JSON.parse(await readFile(filePath, "utf8")) as T[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

export async function writeJson(filePath: string, value: unknown): Promise<void> {
  await writeFile(filePath, JSON.stringify(value, null, 2));
}
