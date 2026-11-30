import { type Lexer, shLexer } from "./lexer";
import { type Parser, type Script, shParser } from "./parser";
import { allowlistValidator, type Validator } from "./validator";

export type Compiled = { ok: true; script: Script } | { ok: false; reason: string };

export type CompileDeps = { lexer?: Lexer; parser?: Parser; validator?: Validator };

function withLine(line: number | undefined, reason: string): string {
  return line === undefined ? reason : `${line}行目：${reason}`;
}

// 書かれた sh を読み、許可リストと照らし合わせて、実行できる形にする。登録するときと実行するときの両方で使う
export function compile(
  source: string,
  allowed: string[],
  { lexer = shLexer, parser = shParser, validator = allowlistValidator }: CompileDeps = {},
): Compiled {
  const lexed = lexer.tokenize(source);
  if (!lexed.ok) {
    return { ok: false, reason: withLine(lexed.line, lexed.reason) };
  }
  const parsed = parser.parse(lexed.tokens);
  if (!parsed.ok) {
    return { ok: false, reason: withLine(parsed.line, parsed.reason) };
  }
  const validated = validator.validate(parsed.script, allowed);
  if (!validated.ok) {
    return { ok: false, reason: withLine(validated.line, validated.reason) };
  }
  return { ok: true, script: parsed.script };
}
