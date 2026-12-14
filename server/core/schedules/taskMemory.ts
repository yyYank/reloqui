import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { writeText } from "../jsonFile";

// 前回までに分かったことを次の実行へ引き継ぐ、タスクごとの記憶。人間が読んで直せる Markdown で持つ
export interface TaskMemoryReader {
  read(taskId: string): Promise<string | undefined>;
}

export interface TaskMemoryStore extends TaskMemoryReader {
  write(taskId: string, memory: string): Promise<void>;
}

// タスクの ID をファイルのパスに使うので、../ などで保存先の外に出られない形だけを受け付ける
const taskIdPattern = /^[A-Za-z0-9_-]+$/;

export class FileTaskMemoryStore implements TaskMemoryStore {
  constructor(private readonly dir: string) {}

  private pathOf(taskId: string): string {
    if (!taskIdPattern.test(taskId)) {
      throw new Error(`タスクの ID が正しくありません: ${taskId}`);
    }
    return join(this.dir, `${taskId}.md`);
  }

  async read(taskId: string): Promise<string | undefined> {
    const path = this.pathOf(taskId);
    try {
      return await readFile(path, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return undefined;
      }
      throw error;
    }
  }

  // 空の記憶も書く。空白だけの記憶は withMemory が記憶なしとして扱う
  async write(taskId: string, memory: string): Promise<void> {
    const path = this.pathOf(taskId);
    await mkdir(this.dir, { recursive: true });
    await writeText(path, memory);
  }
}

// 記憶は前提として先に読ませる。記憶がなければ、いままでと同じ指示文にする
export function withMemory(prompt: string, memory: string | undefined): string {
  if (memory === undefined || memory.trim() === "") {
    return prompt;
  }
  return `タスクの記憶（前回までに分かったこと・決めごと）:\n${memory.trimEnd()}\n\n---\n${prompt}`;
}

export const memoryBegin = "RELOQUI_MEMORY_BEGIN";
export const memoryEnd = "RELOQUI_MEMORY_END";

export type ExtractedMemory = { body: string; memory?: string };

// 目印の行がちょうど 1 組そろっているときだけ、記憶を取り出す。崩れた出力では、記憶を変えないように何も取り出さない
export function extractMemory(output: string): ExtractedMemory {
  const lines = output.split("\n");
  const begins = lines.flatMap((line, index) => (line.trim() === memoryBegin ? [index] : []));
  const ends = lines.flatMap((line, index) => (line.trim() === memoryEnd ? [index] : []));
  if (begins.length !== 1 || ends.length !== 1 || begins[0] > ends[0]) {
    return { body: output };
  }
  const [begin, end] = [begins[0], ends[0]];
  return {
    body: [...lines.slice(0, begin), ...lines.slice(end + 1)].join("\n"),
    memory: lines.slice(begin + 1, end).join("\n"),
  };
}
