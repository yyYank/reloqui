import { shLexer } from "./lexer";
import type { Script } from "./parser";

export type ValidationResult = { ok: true } | { ok: false; line?: number; reason: string };

export interface Validator {
  validate(script: Script, allowed: string[]): ValidationResult;
}

// 許可リストの1項目を語の並びにする。改行やシェルの記号を含むもの、空のものは undefined
export function parseAllowedEntry(entry: string): string[] | undefined {
  const lexed = shLexer.tokenize(entry);
  if (!lexed.ok || lexed.tokens.some((token) => token.type !== "word")) {
    return undefined;
  }
  const words = lexed.tokens.flatMap((token) => (token.type === "word" ? [token.value] : []));
  return words.length > 0 ? words : undefined;
}

// 先頭が許可した語の並びと一致するときだけ許可する。並びの後ろの - で始まる引数は、
// git pull --upload-pack=... のようにオプション経由で別のコマンドを動かせるので断る
export function isAllowed(argv: string[], allowed: string[]): boolean {
  return matchingPrefixes(argv, allowed).some((prefix) => optionAfter(argv, prefix) === undefined);
}

// 許可リストのうち、先頭の語の並びが argv と一致するもの
function matchingPrefixes(argv: string[], allowed: string[]): string[][] {
  return allowed.flatMap((entry) => {
    const prefix = parseAllowedEntry(entry);
    const matches = prefix !== undefined && argv.length >= prefix.length && prefix.every((word, i) => argv[i] === word);
    return matches ? [prefix] : [];
  });
}

function optionAfter(argv: string[], prefix: string[]): string | undefined {
  return argv.slice(prefix.length).find((arg) => arg.startsWith("-"));
}

// コマンドは許可されているのにオプションで断られたとき、原因のオプションを返す（一番長く一致した並びで見る）
function deniedOption(argv: string[], allowed: string[]): string | undefined {
  const longest = matchingPrefixes(argv, allowed).sort((a, b) => b.length - a.length)[0];
  return longest && optionAfter(argv, longest);
}

// 実行する前にすべてのコマンドを許可リストと照らし合わせる。1つでも合わなければ何も動かさない
export const allowlistValidator: Validator = {
  validate(script, allowed) {
    for (const { argv, line } of script.commands) {
      // cd は外部コマンドではなく作業フォルダを変えるだけなので、許可リストに書かなくても使える
      if (argv[0] === "cd") {
        if (argv.length !== 2 || argv[1].startsWith("-")) {
          return { ok: false, line, reason: "cd には移動先のフォルダを1つだけ書いてください" };
        }
        continue;
      }
      if (!isAllowed(argv, allowed)) {
        const option = deniedOption(argv, allowed);
        const reason = option
          ? `許可リストにないオプションです（${option}）`
          : `許可していないコマンドです（${argv.join(" ")}）`;
        return { ok: false, line, reason };
      }
    }
    return script.commands.length > 0 ? { ok: true } : { ok: false, reason: "コマンドがありません" };
  },
};
