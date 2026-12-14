import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { readJsonArray, writeJson, writeText } from "../jsonFile";

// 前回までに分かったことを次の実行へ引き継ぐ、タスクごとの記憶。人間が読んで直せる Markdown で持つ
export interface TaskMemoryReader {
  read(taskId: string): Promise<string | undefined>;
}

// 誰が記憶を変えたか。画面から人間が保存したか、どの実行の出力か
export type MemoryAuthor = { kind: "human" } | { kind: "run"; runId: string };

export type MemoryChange = { before: string; after: string; by: MemoryAuthor; at: string };

export interface TaskMemoryStore extends TaskMemoryReader {
  write(taskId: string, memory: string, by: MemoryAuthor, now?: Date): Promise<void>;
  // 古い順
  changes(taskId: string): Promise<MemoryChange[]>;
  undo(taskId: string): Promise<boolean>;
}

// 何世代も戻す画面は持たないので、直近の分だけ残す
const maxChanges = 10;

// タスクの ID をファイルのパスに使うので、../ などで保存先の外に出られない形だけを受け付ける
const taskIdPattern = /^[A-Za-z0-9_-]+$/;

export class FileTaskMemoryStore implements TaskMemoryStore {
  constructor(private readonly dir: string) {}

  private pathOf(taskId: string, suffix = ".md"): string {
    if (!taskIdPattern.test(taskId)) {
      throw new Error(`タスクの ID が正しくありません: ${taskId}`);
    }
    return join(this.dir, `${taskId}${suffix}`);
  }

  private historyPathOf(taskId: string): string {
    return this.pathOf(taskId, ".history.json");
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

  // 空の記憶も書く。空白だけの記憶は withMemory が記憶なしとして扱う。
  // 元に戻せるように、置き換える前の内容を先に履歴へ残してから書く
  async write(taskId: string, memory: string, by: MemoryAuthor, now = new Date()): Promise<void> {
    const path = this.pathOf(taskId);
    const before = (await this.read(taskId)) ?? "";
    if (before === memory) {
      return;
    }
    await mkdir(this.dir, { recursive: true });
    const changes = [...(await this.changes(taskId)), { before, after: memory, by, at: now.toISOString() }];
    await writeJson(this.historyPathOf(taskId), changes.slice(-maxChanges));
    await writeText(path, memory);
  }

  async changes(taskId: string): Promise<MemoryChange[]> {
    return readJsonArray<MemoryChange>(this.historyPathOf(taskId));
  }

  // 直前の変更を履歴から取り除き、その変更の前の内容に戻す。戻す変更がなければ何もしない
  async undo(taskId: string): Promise<boolean> {
    const changes = await this.changes(taskId);
    const last = changes.at(-1);
    if (!last) {
      return false;
    }
    await writeText(this.pathOf(taskId), last.before);
    await writeJson(this.historyPathOf(taskId), changes.slice(0, -1));
    return true;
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
