import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createInterpreter } from "./interpreter";
import type { Script } from "./parser";

function script(...argvs: string[][]): Script {
  return { commands: argvs.map((argv, i) => ({ argv, line: i + 1 })) };
}

describe("createInterpreter", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-"));
    await mkdir(join(dir, "screenshot"));
    await mkdir(join(dir, "gifox"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // cd の後のコマンドは移動先のフォルダで動き、cd .. で戻れ、cd 自体は外部コマンドとして動かさないことを検証する
  it("cd で後のコマンドの作業フォルダを変える", async () => {
    const calls: { command: string; cwd?: string }[] = [];
    const interpreter = createInterpreter(async (command, args, _input, options) => {
      calls.push({ command: `${command} ${args.join(" ")}`, cwd: options.cwd });
      return { stdout: "" };
    });

    await interpreter.run(
      script(["anw", "tidy"], ["cd", "screenshot"], ["anw", "tidy"], ["cd", ".."], ["cd", "gifox"], ["anw", "tidy"]),
      { cwd: dir },
    );

    expect(calls).toEqual([
      { command: "anw tidy", cwd: dir },
      { command: "anw tidy", cwd: join(dir, "screenshot") },
      { command: "anw tidy", cwd: join(dir, "gifox") },
    ]);
  });

  // 移動先のフォルダがなければ、そこで止めて後のコマンドを動かさないことを検証する
  it("移動先のフォルダがなければ止める", async () => {
    const calls: string[] = [];
    const interpreter = createInterpreter(async (command) => {
      calls.push(command);
      return { stdout: "" };
    });

    await expect(interpreter.run(script(["cd", "missing"], ["anw", "tidy"]), { cwd: dir })).rejects.toThrow(
      `$ cd missing\nフォルダがありません: ${join(dir, "missing")}`,
    );
    expect(calls).toEqual([]);
  });

  // 実行中の画面に出せるように、動かすコマンドを何番目かを付けて知らせ、コマンド自体の出力は混ぜないことを検証する
  it("動かしているコマンドを onOutput に知らせる", async () => {
    const received: string[] = [];
    const interpreter = createInterpreter(async (_command, _args, _input, options) => {
      options.onOutput?.("コマンドの出力");
      return { stdout: "" };
    });

    await interpreter.run(script(["cd", "gifox"], ["git", "pull"]), {
      cwd: dir,
      onOutput: (text) => received.push(text),
    });

    expect(received).toEqual(["1/2 $ cd gifox\n", "2/2 $ git pull\n"]);
  });
});
