import { tmpdir } from "node:os";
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

  // stdin に渡した入力がコマンドに届くことを検証する
  it("入力を stdin で渡す", async () => {
    await expect(execWithStdin("cat", [], "hello", { cwd: tmpdir() })).resolves.toEqual({ stdout: "hello" });
  });

  // 存在しないコマンドはエラーにすることを検証する
  it("存在しないコマンドはエラーにする", async () => {
    await expect(execWithStdin("reloqui-no-such-command", [], "", { cwd: tmpdir() })).rejects.toThrow("ENOENT");
  });
});
