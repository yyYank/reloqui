import { readFile } from "node:fs/promises";
import { join } from "node:path";

// 前回までに分かったことを次の実行へ引き継ぐ、タスクごとの記憶。人間が読んで直せる Markdown で持つ
export interface TaskMemoryReader {
  read(taskId: string): Promise<string | undefined>;
}

export class FileTaskMemoryStore implements TaskMemoryReader {
  constructor(private readonly dir: string) {}

  async read(taskId: string): Promise<string | undefined> {
    try {
      return await readFile(join(this.dir, `${taskId}.md`), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return undefined;
      }
      throw error;
    }
  }
}

// 記憶は前提として先に読ませる。記憶がなければ、いままでと同じ指示文にする
export function withMemory(prompt: string, memory: string | undefined): string {
  if (memory === undefined || memory.trim() === "") {
    return prompt;
  }
  return `タスクの記憶（前回までに分かったこと・決めごと）:\n${memory.trimEnd()}\n\n---\n${prompt}`;
}
