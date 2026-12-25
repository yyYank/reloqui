import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { extractMemory } from "../schedules/taskMemory";
import { stripStatusLine } from "./outcome";
import type { Run } from "./runStore";

export type PastAnswer = { body: string; at: string };

// answer が null なら、それより前の回答はない。hasMore は、さらに前の回答があるか
export type PastAnswerPage = { answer: PastAnswer | null; hasMore: boolean };

export interface PastAnswers {
  // before は、すでに見た回答の数。1 なら最新の 1 つ前を返す
  get(run: Run, before: number): Promise<PastAnswerPage>;
}

// 実行を始めてから codex が記録を作るまでに、worktree の用意などで空く時間
const startWindowMs = 5 * 60_000;
const fileNamePattern = /^rollout-(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})-.+\.jsonl$/;

// 記録の名前は、手元の時刻の秒までで付いている
function sessionStart(fileName: string): number | undefined {
  const match = fileNamePattern.exec(fileName);
  if (!match) {
    return undefined;
  }
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
  return new Date(year, month - 1, day, hour, minute, second).getTime();
}

function dayDir(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return join(String(date.getFullYear()), pad(date.getMonth() + 1), pad(date.getDate()));
}

async function ignoreMissing<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return fallback;
    }
    throw error;
  }
}

type SessionLine = {
  timestamp?: string;
  type?: string;
  payload?: { type?: string; role?: string; phase?: string; content?: { text?: string }[] };
};

// 途中経過の発言（commentary）は除き、回答として書いた発言だけを古い順に取り出す
function finalAnswers(jsonl: string): { text: string; at: string }[] {
  return jsonl.split("\n").flatMap((line) => {
    let entry: SessionLine | null;
    try {
      entry = JSON.parse(line);
    } catch {
      return [];
    }
    const payload = entry?.payload;
    if (entry?.type !== "response_item" || payload?.type !== "message") {
      return [];
    }
    if (payload.role !== "assistant" || payload.phase !== "final_answer") {
      return [];
    }
    return [{ text: (payload.content ?? []).map((c) => c.text ?? "").join(""), at: entry.timestamp ?? "" }];
  });
}

// codex exec は最後の回答しか出力しない。Stop フックの差し戻しなどで書き直すと前の回答が結果から消えるので、
// codex が残すセッションの記録から読む。
// 実行の記録にはセッションの ID がないので、開始の時刻が近く、最後の回答が実行の結果と一致する記録を探す
export class CodexSessions implements PastAnswers {
  constructor(private readonly sessionsDir: string) {}

  async get(run: Run, before: number): Promise<PastAnswerPage> {
    const answers = await this.answersOf(run);
    const index = answers.length - 1 - before;
    const answer = answers[index];
    if (!answer) {
      return { answer: null, hasMore: false };
    }
    return {
      answer: { body: stripStatusLine(extractMemory(answer.text).body).trim(), at: answer.at },
      hasMore: index > 0,
    };
  }

  private async answersOf(run: Run): Promise<{ text: string; at: string }[]> {
    const output = run.output?.trim();
    if (!output) {
      return [];
    }
    for (const path of await this.candidates(new Date(run.startedAt))) {
      const answers = finalAnswers(await ignoreMissing(readFile(path, "utf8"), ""));
      const last = answers.at(-1);
      // 実行の結果は、記憶を除いて保存されている
      if (last && extractMemory(last.text).body.trim() === output) {
        return answers;
      }
    }
    return [];
  }

  // 日付をまたいで始まることがあるので、開始の日と、待つ時間を足した日の両方を見る
  private async candidates(startedAt: Date): Promise<string[]> {
    const from = Math.floor(startedAt.getTime() / 1000) * 1000;
    const to = startedAt.getTime() + startWindowMs;
    const paths: string[] = [];
    for (const day of new Set([dayDir(startedAt), dayDir(new Date(to))])) {
      const dir = join(this.sessionsDir, day);
      for (const name of (await ignoreMissing(readdir(dir), [])).sort()) {
        const start = sessionStart(name);
        if (start !== undefined && start >= from && start <= to) {
          paths.push(join(dir, name));
        }
      }
    }
    return paths;
  }
}
