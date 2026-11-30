import { describe, expect, it } from "vitest";
import { isAllowed, parseCommandLine, parseCommands, planCommands } from "./commandLine";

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

describe("isAllowed", () => {
  const allowed = ["git pull", "git fetch", "ls", "mkdir -p", "mv"];

  // 先頭が許可した語の並びと一致すれば、後ろに続く引数ごと許可することを検証する
  it("許可した語の並びで始まるコマンドを許可する", () => {
    expect(isAllowed(["git", "pull"], allowed)).toBe(true);
    expect(isAllowed(["git", "pull", "origin", "main"], allowed)).toBe(true);
    expect(isAllowed(["mkdir", "-p", "logs/2026"], allowed)).toBe(true);
    expect(isAllowed(["mv", "a.txt", "archive/"], allowed)).toBe(true);
  });

  // 許可していないコマンド・サブコマンド・パスでの指定は断ることを検証する
  it("許可していないコマンドを断る", () => {
    expect(isAllowed(["git", "push"], allowed)).toBe(false);
    expect(isAllowed(["git"], allowed)).toBe(false);
    expect(isAllowed(["rm", "-rf", "/"], allowed)).toBe(false);
    expect(isAllowed(["/bin/ls"], allowed)).toBe(false);
    expect(isAllowed(["mkdir", "logs"], allowed)).toBe(false);
    expect(isAllowed([], allowed)).toBe(false);
  });

  // 許可した並びの後ろに - で始まる引数があれば、オプション経由で別のコマンドを動かされないように断ることを検証する
  it("許可した並びの後ろのオプションを断る", () => {
    expect(isAllowed(["git", "pull", "--upload-pack=touch /tmp/x"], allowed)).toBe(false);
    expect(isAllowed(["ls", "-la"], allowed)).toBe(false);
    expect(isAllowed(["mkdir", "-p", "-m", "777", "x"], allowed)).toBe(false);
  });
});

describe("planCommands", () => {
  const allowed = ["git pull", "git fetch"];

  // すべての行が許可リストに合えば、行ごとのコマンドを返すことを検証する
  it("許可したコマンドだけなら実行するコマンドを返す", () => {
    expect(planCommands("git fetch\ngit pull origin main", allowed)).toEqual({
      ok: true,
      commands: [
        ["git", "fetch"],
        ["git", "pull", "origin", "main"],
      ],
    });
  });

  // 許可していない行・シェルの記号を含む行・コマンドが1つもない場合は、何行目の何が問題かを返して断ることを検証する
  it("許可していない行や読めない行があれば理由つきで断る", () => {
    expect(planCommands("git fetch\nrm -rf logs", allowed)).toEqual({
      ok: false,
      reason: "2行目：許可していないコマンドです（rm -rf logs）",
    });
    expect(planCommands("git pull; rm -rf ~", allowed)).toMatchObject({
      ok: false,
      reason: expect.stringContaining("1行目"),
    });
    expect(planCommands("\n  \n", allowed)).toEqual({ ok: false, reason: "コマンドがありません" });
  });

  // コマンドは許可しているがオプションが許可リストにないときは、どのオプションが原因かを返すことを検証する
  it("許可リストにないオプションは、そのオプションを理由に断る", () => {
    expect(planCommands("ls\nanw tidy --by month", ["ls", "anw"])).toEqual({
      ok: false,
      reason: "2行目：許可リストにないオプションです（--by）",
    });
  });
});
