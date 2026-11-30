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

  // && と ; でも区切り、同じ行のコマンドはどれもその行の番号を持つことを検証する
  it("&& と ; で区切る", () => {
    expect(parse("cd screenshot && anw tidy; ls;\nls")).toEqual({
      ok: true,
      script: {
        commands: [
          { argv: ["cd", "screenshot"], line: 1 },
          { argv: ["anw", "tidy"], line: 1 },
          { argv: ["ls"], line: 1 },
          { argv: ["ls"], line: 2 },
        ],
      },
    });
  });

  // 演算子の前にコマンドがない、または && の後にコマンドがない場合は、その行の番号を返して断ることを検証する
  it("演算子の前後にコマンドがなければ断る", () => {
    expect(parse("&& ls")).toMatchObject({ ok: false, line: 1 });
    expect(parse("ls\n; ls")).toMatchObject({ ok: false, line: 2 });
    expect(parse("ls && && ls")).toMatchObject({ ok: false, line: 1 });
    expect(parse("ls &&")).toMatchObject({ ok: false, line: 1 });
    expect(parse("ls ; ;")).toMatchObject({ ok: false, line: 1 });
  });
});
