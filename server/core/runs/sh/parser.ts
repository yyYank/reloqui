import type { Token } from "./lexer";

export type SimpleCommand = { argv: string[]; line: number };

export type Script = { commands: SimpleCommand[] };

export type ParseResult = { ok: true; script: Script } | { ok: false; line: number; reason: string };

export interface Parser {
  parse(tokens: Token[]): ParseResult;
}

// 改行・&&・; で区切って単純コマンドの列にする。空行は飛ばす。
// 失敗したら全体を止めて実行するので、&& と ; は実行の上では同じ意味になる
export const shParser: Parser = {
  parse(tokens) {
    const commands: SimpleCommand[] = [];
    let current: SimpleCommand | undefined;
    // && の後はコマンドが続かなければならない（sh と同じく、間の改行は許す）
    let awaiting: { line: number } | undefined;
    for (const token of tokens) {
      if (token.type === "newline") {
        current = undefined;
        continue;
      }
      if (token.type === "op") {
        if (!current) {
          return { ok: false, line: token.line, reason: `${token.op} の前にコマンドがありません` };
        }
        current = undefined;
        awaiting = token.op === "&&" ? { line: token.line } : undefined;
        continue;
      }
      if (!current) {
        current = { argv: [], line: token.line };
        commands.push(current);
        awaiting = undefined;
      }
      current.argv.push(token.value);
    }
    if (awaiting) {
      return { ok: false, line: awaiting.line, reason: "&& の後にコマンドがありません" };
    }
    return { ok: true, script: { commands } };
  },
};
