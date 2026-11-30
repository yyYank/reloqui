import { describe, expect, it } from "vitest";
import { shLexer } from "./lexer";
import { shParser } from "./parser";

function parse(source: string) {
  const lexed = shLexer.tokenize(source);
  if (!lexed.ok) {
    throw new Error(lexed.reason);
  }
  return shParser.parse(lexed.tokens);
}

describe("shParser", () => {
  // 1行に1コマンドとして分け、空行は飛ばし、それぞれ何行目かを持つことを検証する
  it("行ごとにコマンドに分ける", () => {
    expect(parse("git fetch\n\n  git pull\n")).toEqual({
      ok: true,
      script: {
        commands: [
          { argv: ["git", "fetch"], line: 1 },
          { argv: ["git", "pull"], line: 3 },
        ],
      },
    });
    expect(parse("git fetch\r\ngit pull")).toEqual({
      ok: true,
      script: {
        commands: [
          { argv: ["git", "fetch"], line: 1 },
          { argv: ["git", "pull"], line: 2 },
        ],
      },
    });
  });
});
