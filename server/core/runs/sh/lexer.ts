export type Operator = "&&" | ";";

export type Token =
  | { type: "word"; value: string; line: number }
  | { type: "op"; op: Operator; line: number }
  | { type: "newline"; line: number };

export type LexResult = { ok: true; tokens: Token[] } | { ok: false; line: number; reason: string };

export interface Lexer {
  tokenize(source: string): LexResult;
}

// シェルを通さずに動かすので、受け付ける文法を絞る。引用符の外で使える文字は許可リストで決め、
// それ以外（| & $ ` > < * ~ など）は断る。演算子は && と ; だけを受け付ける。引用符の中は展開せず、そのまま文字として扱う
const plainChar = /^[\p{L}\p{N}_\-./:=@%+,]$/u;
const blank = /^[ \t]$/;

export const shLexer: Lexer = {
  tokenize(source) {
    const tokens: Token[] = [];
    let line = 1;
    let word: string | undefined;
    const endWord = () => {
      if (word !== undefined) {
        tokens.push({ type: "word", value: word, line });
        word = undefined;
      }
    };
    for (let i = 0; i < source.length; i++) {
      const char = source[i];
      if (char === "\n" || (char === "\r" && source[i + 1] === "\n")) {
        endWord();
        tokens.push({ type: "newline", line });
        i += char === "\r" ? 1 : 0;
        line++;
        continue;
      }
      if (blank.test(char)) {
        endWord();
        continue;
      }
      if (char === ";" || (char === "&" && source[i + 1] === "&")) {
        endWord();
        const op = char === ";" ? ";" : "&&";
        tokens.push({ type: "op", op, line });
        i += op.length - 1;
        continue;
      }
      if (char === "'" || char === '"') {
        // 引用符は同じ行の中で閉じる
        const end = source.indexOf(char, i + 1);
        const lineEnd = source.indexOf("\n", i + 1);
        if (end === -1 || (lineEnd !== -1 && lineEnd < end)) {
          return { ok: false, line, reason: `引用符 ${char} が閉じていません` };
        }
        word = (word ?? "") + source.slice(i + 1, end);
        i = end;
        continue;
      }
      if (!plainChar.test(char)) {
        return { ok: false, line, reason: `使えない文字があります: ${char}（引用符で囲めば文字として渡せます）` };
      }
      word = (word ?? "") + char;
    }
    endWord();
    return { ok: true, tokens };
  },
};
