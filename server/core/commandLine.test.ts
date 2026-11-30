import { describe, expect, it } from "vitest";
import { parseCommandLine, parseCommands } from "./commandLine";

describe("parseCommandLine", () => {
  // 空白（スペース・タブ）で語に分け、連続した空白は1つの区切りとして扱うことを検証する
  it("空白で語に分ける", () => {
    expect(parseCommandLine("git pull")).toEqual({ ok: true, argv: ["git", "pull"] });
    expect(parseCommandLine("  mkdir\t -p   logs ")).toEqual({ ok: true, argv: ["mkdir", "-p", "logs"] });
  });

  // 引用符の中は空白も記号もそのまま1つの語にし、引用符どうしや文字と隣り合えば1つの語につなげることを検証する
  it("引用符の中はそのまま1つの語にする", () => {
    expect(parseCommandLine(`mv "a b.txt" 'c d'`)).toEqual({ ok: true, argv: ["mv", "a b.txt", "c d"] });
    expect(parseCommandLine(`mv "$HOME;x" 'a|b'`)).toEqual({ ok: true, argv: ["mv", "$HOME;x", "a|b"] });
    expect(parseCommandLine(`mv a"b c"'d' e`)).toEqual({ ok: true, argv: ["mv", "ab cd", "e"] });
    expect(parseCommandLine(`mv "" x`)).toEqual({ ok: true, argv: ["mv", "", "x"] });
  });

  // シェルとして解釈される記号が引用符の外にある行は、実行せずに断ることを検証する
  it("引用符の外にシェルの記号がある行を断る", () => {
    for (const line of [
      "ls; rm -rf ~",
      "ls | sh",
      "ls && rm x",
      "ls & ",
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
      expect(parseCommandLine(line)).toMatchObject({ ok: false });
    }
  });

  // 引用符が閉じていない行は断ることを検証する
  it("閉じていない引用符を断る", () => {
    expect(parseCommandLine(`mv "a b`)).toMatchObject({ ok: false });
    expect(parseCommandLine(`mv 'a b`)).toMatchObject({ ok: false });
  });
});

describe("parseCommands", () => {
  // 1行に1コマンドとして分け、空行は飛ばし、断った行は何行目かを返すことを検証する
  it("行ごとにコマンドに分け、断った行の番号を返す", () => {
    expect(parseCommands("git fetch\n\n  git pull\n")).toEqual({
      ok: true,
      commands: [
        ["git", "fetch"],
        ["git", "pull"],
      ],
    });
    expect(parseCommands("git fetch\nls | sh")).toMatchObject({ ok: false, line: 2 });
    expect(parseCommands("git fetch\r\ngit pull")).toEqual({
      ok: true,
      commands: [
        ["git", "fetch"],
        ["git", "pull"],
      ],
    });
  });
});
