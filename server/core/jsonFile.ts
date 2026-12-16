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

const queues = new Map<string, Promise<unknown>>();

// 同じファイルを読んでから書くまでを、1 件ずつ順番に通す。並べて動く実行が同時に書くと、片方の更新が消えるため。
// 前の処理が失敗しても、後ろの処理は動かす
export function serialize<T>(filePath: string, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(filePath) ?? Promise.resolve();
  const next = previous.then(task, task);
  const settled = next.catch(() => {});
  queues.set(filePath, settled);
  settled.then(() => {
    if (queues.get(filePath) === settled) {
      queues.delete(filePath);
    }
  });
  return next;
}
