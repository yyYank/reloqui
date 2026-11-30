import { describe, expect, it } from "vitest";
import { shLexer } from "./lexer";

// 1行分を語の配列として取り出す
function words(source: string) {
  const lexed = shLexer.tokenize(source);
  return lexed.ok
    ? { ok: true, argv: lexed.tokens.flatMap((token) => (token.type === "word" ? [token.value] : [])) }
    : { ok: false, reason: lexed.reason };
}

describe("shLexer", () => {
  // 空白（スペース・タブ）で語に分け、連続した空白は1つの区切りとして扱うことを検証する
  it("空白で語に分ける", () => {
    expect(words("git pull")).toEqual({ ok: true, argv: ["git", "pull"] });
    expect(words("  mkdir\t -p   logs ")).toEqual({ ok: true, argv: ["mkdir", "-p", "logs"] });
  });

  // 引用符の中は空白も記号もそのまま1つの語にし、引用符どうしや文字と隣り合えば1つの語につなげることを検証する
  it("引用符の中はそのまま1つの語にする", () => {
    expect(words(`mv "a b.txt" 'c d'`)).toEqual({ ok: true, argv: ["mv", "a b.txt", "c d"] });
    expect(words(`mv "$HOME;x" 'a|b'`)).toEqual({ ok: true, argv: ["mv", "$HOME;x", "a|b"] });
    expect(words(`mv a"b c"'d' e`)).toEqual({ ok: true, argv: ["mv", "ab cd", "e"] });
    expect(words(`mv "" x`)).toEqual({ ok: true, argv: ["mv", "", "x"] });
  });

  // シェルとして解釈される記号が引用符の外にある行は、実行せずに断ることを検証する
  it("引用符の外にシェルの記号がある行を断る", () => {
    for (const line of [
      "ls | sh",
      "ls & ",
      "ls & x",
      "ls &",
      "echo $(id)",
      "echo $HOME",
      "echo `id`",
      "ls > out.txt",
      "cat < in.txt",
      "rm *",
      "ls ?",
      "ls [ab]",
      "ls {a,b}",
      "cd ~",
      "ls \\ x",
      "ls # comment",
      "(ls)",
      "!!",
    ]) {
      expect(words(line)).toMatchObject({ ok: false });
    }
  });

  // 引用符が閉じていない行は断り、次の行にまたがる引用符も閉じていないとみなすことを検証する
  it("閉じていない引用符を断る", () => {
    expect(words(`mv "a b`)).toMatchObject({ ok: false });
    expect(words(`mv 'a b`)).toMatchObject({ ok: false });
    expect(shLexer.tokenize(`mv "a\nb"`)).toMatchObject({ ok: false, line: 1 });
  });

  // 断った行は何行目かを返すことを検証する
  it("断った行の番号を返す", () => {
    expect(shLexer.tokenize("git fetch\nls | sh")).toMatchObject({ ok: false, line: 2 });
  });

  // && と ; は引用符の外なら演算子として返し、語の途中にあっても区切りになることを検証する
  it("&& と ; を演算子として返す", () => {
    expect(shLexer.tokenize("cd a&&ls; ls")).toEqual({
      ok: true,
      tokens: [
        { type: "word", value: "cd", line: 1 },
        { type: "word", value: "a", line: 1 },
        { type: "op", op: "&&", line: 1 },
        { type: "word", value: "ls", line: 1 },
        { type: "op", op: ";", line: 1 },
        { type: "word", value: "ls", line: 1 },
      ],
    });
  });
});
