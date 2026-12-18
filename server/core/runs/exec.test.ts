import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { execWithStdin } from "./exec";

describe("execWithStdin", () => {
  // 決められた時間を過ぎたコマンドは止めて、タイムアウトのエラーにすることを検証する
  it("タイムアウトを過ぎたらコマンドを止めてエラーにする", async () => {
    await expect(execWithStdin("sleep", ["2"], "", { cwd: tmpdir(), timeoutMs: 100 })).rejects.toThrow(
      "タイムアウトしました",
    );
  });

  // stderr に 1MB を超えるログが出ても、コマンドを打ち切らずに stdout を返すことを検証する
  it("stderr が大きくても打ち切らずに stdout を返す", async () => {
    const script = 'process.stderr.write("x".repeat(3 * 1024 * 1024)); process.stdout.write("done");';
    await expect(execWithStdin("node", ["-e", script], "", { cwd: tmpdir() })).resolves.toEqual({ stdout: "done" });
  });

  // 失敗したときのエラーには stderr の末尾だけを残し、巨大なログを丸ごと抱えないことを検証する
  it("失敗したときは stderr の末尾だけをエラーに残す", async () => {
    const script = 'process.stderr.write("x".repeat(3 * 1024 * 1024) + "\\nlast line"); process.exitCode = 1;';
    const error = await execWithStdin("node", ["-e", script], "", { cwd: tmpdir() }).catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toContain("Command failed: node");
    expect(message).toContain("last line");
    expect(message.length).toBeLessThan(200 * 1024);
  });

  // env に渡した環境変数が、子プロセスから見えることを検証する
  it("env を渡すと子プロセスの環境変数に足す", async () => {
    const script = 'process.stdout.write((process.env.RELOQUI_TEST ?? "") + ":" + (process.env.PATH ? "path" : ""));';
    await expect(
      execWithStdin("node", ["-e", script], "", { cwd: tmpdir(), env: { RELOQUI_TEST: "hello" } }),
    ).resolves.toEqual({ stdout: "hello:path" });
  });

  // env を渡さなくても、子プロセスの PATH から reloqui 自身の node_modules/.bin を外すことを検証する
  it("子プロセスの PATH に reloqui の node_modules/.bin を入れない", async () => {
    const ownBinDir = join(process.cwd(), "node_modules", ".bin");
    const script = "process.stdout.write(process.env.PATH ?? '');";
    const { stdout } = await execWithStdin(process.execPath, ["-e", script], "", { cwd: tmpdir() });
    // pnpm exec は ./node_modules/.bin と相対で入れるので、サーバーのフォルダから解決して比べる
    expect(stdout.split(delimiter).map((dir) => resolve(dir))).not.toContain(ownBinDir);
  });

  // schedule の環境変数で PATH を指定したら、作り直さずにその PATH で動かすことを検証する
  it("env に PATH があればそれを使う", async () => {
    const script = "process.stdout.write(process.env.PATH ?? '');";
    await expect(
      execWithStdin(process.execPath, ["-e", script], "", { cwd: tmpdir(), env: { PATH: "/custom/bin" } }),
    ).resolves.toEqual({ stdout: "/custom/bin" });
  });

  // stdin に渡した入力がコマンドに届くことを検証する
  it("入力を stdin で渡す", async () => {
    await expect(execWithStdin("cat", [], "hello", { cwd: tmpdir() })).resolves.toEqual({ stdout: "hello" });
  });

  // 存在しないコマンドはエラーにすることを検証する
  it("存在しないコマンドはエラーにする", async () => {
    await expect(execWithStdin("reloqui-no-such-command", [], "", { cwd: tmpdir() })).rejects.toThrow("ENOENT");
  });

  // 受け取り口を渡すと、終わる前に stdout と stderr の出力が届き、返る結果は変わらないことを検証する
  it("onOutput に、終わる前の出力が届く", async () => {
    const script = 'process.stderr.write("作業中\\n"); setTimeout(() => process.stdout.write("結果"), 150);';
    const received: string[] = [];
    let finished = false;
    const early: boolean[] = [];

    const result = await execWithStdin("node", ["-e", script], "", {
      cwd: tmpdir(),
      onOutput: (text) => {
        received.push(text);
        early.push(!finished);
      },
    });
    finished = true;

    expect(result).toEqual({ stdout: "結果" });
    expect(received).toEqual(["作業中\n", "結果"]);
    expect(early).toEqual([true, true]);
  });

  // 日本語の 1 文字が 2 回に分かれて届いても、文字が壊れないことを検証する
  it("onOutput に渡す文字は、途中で分かれても壊れない", async () => {
    const script =
      'const b = Buffer.from("あ"); process.stderr.write(b.subarray(0, 1)); setTimeout(() => process.stderr.write(b.subarray(1)), 100);';
    let received = "";

    await execWithStdin("node", ["-e", script], "", {
      cwd: tmpdir(),
      onOutput: (text) => {
        received += text;
      },
    });

    expect(received).toBe("あ");
  });
});
