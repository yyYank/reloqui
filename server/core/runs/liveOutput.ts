import { stripVTControlCharacters } from "node:util";

export type LastOutput = { line: string; at: string };

// 画面には 1 行しか出さないので、長い行は先頭だけを持つ
const maxLineLength = 300;
const maxPendingLength = 4096;

// 実行中の実行の、途中の出力の最後の 1 行。メモリにだけ持ち、ファイルには保存しない（届くたびに書くと、実行の記録の読み書きと競合する）。
// 外から来た文章なので、画面には文字として出し、次の一手の提案の材料にもしない
export class LiveOutput {
  // pending は、まだ改行が届いていない書きかけの行。promptLines は、途中の出力として扱わない指示文の行
  private readonly runs = new Map<string, { pending: string; promptLines: Set<string>; last?: LastOutput }>();

  // codex は受け取った指示文をそのまま書き出すので、実行を始める前に、出さない行として渡しておく
  begin(runId: string, prompt: string): void {
    this.runs.set(runId, { pending: "", promptLines: new Set(prompt.split("\n").map((line) => line.trim())) });
  }

  append(runId: string, text: string, now = new Date()): void {
    const run = this.runs.get(runId) ?? { pending: "", promptLines: new Set<string>() };
    const lines = (run.pending + text).split(/\r?\n|\r/);
    const line = lines
      .map((l) => stripVTControlCharacters(l).trim())
      .filter((l) => l !== "" && !run.promptLines.has(l))
      .at(-1);
    this.runs.set(runId, {
      ...run,
      pending: (lines.at(-1) ?? "").slice(0, maxPendingLength),
      ...(line !== undefined && { last: { line: line.slice(0, maxLineLength), at: now.toISOString() } }),
    });
  }

  last(runId: string): LastOutput | undefined {
    return this.runs.get(runId)?.last;
  }

  clear(runId: string): void {
    this.runs.delete(runId);
  }
}
