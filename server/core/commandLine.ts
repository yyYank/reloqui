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
  return allowed.some((entry) => {
    const parsed = parseCommandLine(entry);
    if (!parsed.ok || parsed.argv.length === 0 || argv.length < parsed.argv.length) {
      return false;
    }
    const prefix = parsed.argv;
    return (
      prefix.every((word, i) => argv[i] === word) && argv.slice(prefix.length).every((arg) => !arg.startsWith("-"))
    );
  });
}
