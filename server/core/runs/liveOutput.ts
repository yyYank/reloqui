import { stripVTControlCharacters } from "node:util";

export type LastOutput = { line: string; at: string };

// 画面には 1 行しか出さないので、長い行は先頭だけを持つ
const maxLineLength = 300;
const maxPendingLength = 4096;

// 実行中の実行の、途中の出力の最後の 1 行。メモリにだけ持ち、ファイルには保存しない（届くたびに書くと、実行の記録の読み書きと競合する）。
// 外から来た文章なので、画面には文字として出し、次の一手の提案の材料にもしない
export class LiveOutput {
  // pending は、まだ改行が届いていない書きかけの行
  private readonly runs = new Map<string, { pending: string; last?: LastOutput }>();

  append(runId: string, text: string, now = new Date()): void {
    const run = this.runs.get(runId) ?? { pending: "" };
    const lines = (run.pending + text).split(/\r?\n|\r/);
    const line = lines
      .map((l) => stripVTControlCharacters(l).trim())
      .filter((l) => l !== "")
      .at(-1);
    this.runs.set(runId, {
      pending: (lines.at(-1) ?? "").slice(0, maxPendingLength),
      last: line === undefined ? run.last : { line: line.slice(0, maxLineLength), at: now.toISOString() },
    });
  }

  last(runId: string): LastOutput | undefined {
    return this.runs.get(runId)?.last;
  }

  clear(runId: string): void {
    this.runs.delete(runId);
  }
}
