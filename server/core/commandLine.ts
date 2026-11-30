export type ParsedLine = { ok: true; argv: string[] } | { ok: false; reason: string };

export type ParsedCommands = { ok: true; commands: string[][] } | { ok: false; line: number; reason: string };

// シェルを通さずに動かすので、シェルの文法は空白での区切りと引用符だけを受け付ける。
// 引用符の外で使える文字は許可リストで決め、それ以外（; | & $ ` > < * ~ など）は断る
const plainChar = /^[\p{L}\p{N}_\-./:=@%+,]$/u;
const blank = /^[ \t]$/;

export function parseCommandLine(line: string): ParsedLine {
  const argv: string[] = [];
  let word: string | undefined;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (blank.test(char)) {
      if (word !== undefined) {
        argv.push(word);
        word = undefined;
      }
      continue;
    }
    if (char === "'" || char === '"') {
      const end = line.indexOf(char, i + 1);
      if (end === -1) {
        return { ok: false, reason: `引用符 ${char} が閉じていません` };
      }
      word = (word ?? "") + line.slice(i + 1, end);
      i = end;
      continue;
    }
    if (!plainChar.test(char)) {
      return { ok: false, reason: `使えない文字があります: ${char}（引用符で囲めば文字として渡せます）` };
    }
    word = (word ?? "") + char;
  }
  if (word !== undefined) {
    argv.push(word);
  }
  return { ok: true, argv };
}

// 1行に1コマンド。空行は飛ばす
export function parseCommands(text: string): ParsedCommands {
  const commands: string[][] = [];
  const lines = text.split(/\r?\n/);
  for (const [index, line] of lines.entries()) {
    const parsed = parseCommandLine(line);
    if (!parsed.ok) {
      return { ok: false, line: index + 1, reason: parsed.reason };
    }
    if (parsed.argv.length > 0) {
      commands.push(parsed.argv);
    }
  }
  return { ok: true, commands };
}

// 先頭が許可した語の並びと一致するときだけ許可する。並びの後ろの - で始まる引数は、
// git pull --upload-pack=... のようにオプション経由で別のコマンドを動かせるので断る
export function isAllowed(argv: string[], allowed: string[]): boolean {
  return matchingPrefixes(argv, allowed).some((prefix) => optionAfter(argv, prefix) === undefined);
}

// 許可リストのうち、先頭の語の並びが argv と一致するもの
function matchingPrefixes(argv: string[], allowed: string[]): string[][] {
  return allowed.flatMap((entry) => {
    const parsed = parseCommandLine(entry);
    const matches =
      parsed.ok &&
      parsed.argv.length > 0 &&
      argv.length >= parsed.argv.length &&
      parsed.argv.every((word, i) => argv[i] === word);
    return matches ? [parsed.argv] : [];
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

export type PlannedCommands = { ok: true; commands: string[][] } | { ok: false; reason: string };

// 実行する前にすべての行を読み、許可リストと照らし合わせる。1行でも合わなければ何も動かさない
export function planCommands(text: string, allowed: string[]): PlannedCommands {
  const commands: string[][] = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    const parsed = parseCommandLine(line);
    if (!parsed.ok) {
      return { ok: false, reason: `${index + 1}行目：${parsed.reason}` };
    }
    if (parsed.argv.length === 0) {
      continue;
    }
    if (!isAllowed(parsed.argv, allowed)) {
      const option = deniedOption(parsed.argv, allowed);
      const reason = option
        ? `許可リストにないオプションです（${option}）`
        : `許可していないコマンドです（${parsed.argv.join(" ")}）`;
      return { ok: false, reason: `${index + 1}行目：${reason}` };
    }
    commands.push(parsed.argv);
  }
  return commands.length > 0 ? { ok: true, commands } : { ok: false, reason: "コマンドがありません" };
}
