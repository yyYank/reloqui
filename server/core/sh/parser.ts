import type { Token } from "./lexer";

export type SimpleCommand = { argv: string[]; line: number };

export type Script = { commands: SimpleCommand[] };

export type ParseResult = { ok: true; script: Script } | { ok: false; line: number; reason: string };

export interface Parser {
  parse(tokens: Token[]): ParseResult;
}

// 改行で区切って単純コマンドの列にする。空行は飛ばす
export const shParser: Parser = {
  parse(tokens) {
    const commands: SimpleCommand[] = [];
    let current: SimpleCommand | undefined;
    for (const token of tokens) {
      if (token.type === "newline") {
        current = undefined;
        continue;
      }
      if (!current) {
        current = { argv: [], line: token.line };
        commands.push(current);
      }
      current.argv.push(token.value);
    }
    return { ok: true, script: { commands } };
  },
};
