import { describe, expect, it } from "vitest";
import { createCommandRunner } from "./commandRunner";

describe("createCommandRunner", () => {
  const allowed = async () => ["git fetch", "git pull"];

  // シェルを通さず、1行ずつコマンドと引数に分けて順に実行し、出力をコマンドごとにまとめて完了とすることを検証する
  it("許可したコマンドをシェルを通さず1行ずつ実行する", async () => {
    const calls: unknown[] = [];
    const runner = createCommandRunner(allowed, async (command, args, input, options) => {
      calls.push({ command, args, input, options });
      return { stdout: `${command} ${args.join(" ")} ok\n` };
    });

    const result = await runner.run("git fetch\ngit pull origin main", { cwd: "/work" });

    expect(calls).toEqual([
      { command: "git", args: ["fetch"], input: "", options: { cwd: "/work" } },
      { command: "git", args: ["pull", "origin", "main"], input: "", options: { cwd: "/work" } },
    ]);
    expect(result).toEqual({
      output: "$ git fetch\ngit fetch ok\n\n$ git pull origin main\ngit pull origin main ok",
      outcome: "done",
    });
  });

  // 許可していない行が1つでもあれば、どのコマンドも動かさずに失敗にすることを検証する
  it("許可していない行があれば何も実行せずに失敗にする", async () => {
    const calls: string[] = [];
    const runner = createCommandRunner(allowed, async (command) => {
      calls.push(command);
      return { stdout: "" };
    });

    await expect(runner.run("git fetch\nrm -rf logs", {})).rejects.toThrow("2行目：許可していないコマンドです");
    expect(calls).toEqual([]);
  });

  // 途中のコマンドが失敗したら、そこで止め、それまでの出力と失敗の内容を残すことを検証する
  it("失敗したコマンドで止め、それまでの出力を残す", async () => {
    const calls: string[] = [];
    const runner = createCommandRunner(
      async () => ["git fetch", "git pull", "ls"],
      async (command, args) => {
        calls.push(`${command} ${args.join(" ")}`);
        if (args[0] === "pull") {
          throw new Error("Command failed: git pull");
        }
        return { stdout: "fetched\n" };
      },
    );

    await expect(runner.run("git fetch\ngit pull\nls", {})).rejects.toThrow(
      "$ git fetch\nfetched\n\n$ git pull\nCommand failed: git pull",
    );
    expect(calls).toEqual(["git fetch", "git pull"]);
  });
});
