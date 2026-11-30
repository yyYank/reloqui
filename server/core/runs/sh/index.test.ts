import { describe, expect, it } from "vitest";
import { compile } from ".";

function argvs(source: string, allowed: string[]) {
  const compiled = compile(source, allowed);
  return compiled.ok ? { ok: true, commands: compiled.script.commands.map((c) => c.argv) } : compiled;
}

describe("compile", () => {
  const allowed = ["git pull", "git fetch"];

  // すべての行が許可リストに合えば、行ごとのコマンドを返すことを検証する
  it("許可したコマンドだけなら実行するコマンドを返す", () => {
    expect(argvs("git fetch\ngit pull origin main", allowed)).toEqual({
      ok: true,
      commands: [
        ["git", "fetch"],
        ["git", "pull", "origin", "main"],
      ],
    });
  });

  // 許可していない行・シェルの記号を含む行・コマンドが1つもない場合は、何行目の何が問題かを返して断ることを検証する
  it("許可していない行や読めない行があれば理由つきで断る", () => {
    expect(compile("git fetch\nrm -rf logs", allowed)).toEqual({
      ok: false,
      reason: "2行目：許可していないコマンドです（rm -rf logs）",
    });
    expect(compile("git pull; rm -rf ~", allowed)).toMatchObject({
      ok: false,
      reason: expect.stringContaining("1行目"),
    });
    expect(compile("\n  \n", allowed)).toEqual({ ok: false, reason: "コマンドがありません" });
  });

  // コマンドは許可しているがオプションが許可リストにないときは、どのオプションが原因かを返すことを検証する
  it("許可リストにないオプションは、そのオプションを理由に断る", () => {
    expect(compile("ls\nanw tidy --by month", ["ls", "anw"])).toEqual({
      ok: false,
      reason: "2行目：許可リストにないオプションです（--by）",
    });
  });

  // cd は許可リストに書かなくても使え、移動先が1つでなければ理由つきで断ることを検証する
  it("cd は許可リストなしで使え、移動先は1つだけ", () => {
    expect(argvs("cd screenshot && anw tidy", ["anw tidy"])).toEqual({
      ok: true,
      commands: [
        ["cd", "screenshot"],
        ["anw", "tidy"],
      ],
    });
    expect(compile("ls\ncd", ["ls"])).toEqual({
      ok: false,
      reason: "2行目：cd には移動先のフォルダを1つだけ書いてください",
    });
    expect(compile("cd a b", [])).toMatchObject({
      ok: false,
      reason: "1行目：cd には移動先のフォルダを1つだけ書いてください",
    });
    expect(compile("cd -", [])).toMatchObject({
      ok: false,
      reason: "1行目：cd には移動先のフォルダを1つだけ書いてください",
    });
  });
});
