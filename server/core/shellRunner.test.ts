import { describe, expect, it } from "vitest";
import { createShellRunner } from "./shellRunner";

describe("createShellRunner", () => {
  // コマンドを指定したシェルに stdin で渡し、正常終了したら AI を介さず完了とすることを検証する
  it("シェルにコマンドを stdin で渡し、正常終了なら完了にする", async () => {
    const calls: unknown[] = [];
    const runner = createShellRunner("zsh", async (command, args, input, options) => {
      calls.push({ command, args, input, options });
      return { stdout: "Already up to date.\n" };
    });

    const result = await runner.run("git pull", { cwd: "/work" });

    expect(result).toEqual({ output: "Already up to date.\n", outcome: "done" });
    expect(calls).toEqual([{ command: "zsh", args: ["-s"], input: "git pull", options: { cwd: "/work" } }]);
  });
});
