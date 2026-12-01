import { randomUUID } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";

export async function readJson<T>(filePath: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(filePath, "utf8")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return fallback;
    }
    throw error;
  }
}

export async function readJsonArray<T>(filePath: string): Promise<T[]> {
  return readJson<T[]>(filePath, []);
}

// 書いている途中のファイルを別の処理が読むと壊れた JSON になるので、一時ファイルに書き切ってから置き換える。
// 同じフォルダ内の rename は置き換えが一度に起きるので、読む側は前か後の中身のどちらかを読む
export async function writeText(filePath: string, text: string): Promise<void> {
  const tempPath = `${filePath}.${randomUUID()}.tmp`;
  await writeFile(tempPath, text);
  await rename(tempPath, filePath);
}

export async function writeJson(filePath: string, value: unknown): Promise<void> {
  await writeText(filePath, JSON.stringify(value, null, 2));
}
