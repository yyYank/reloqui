import { describe, expect, it } from "vitest";
import type { ExecOptions } from "./exec";
import type { Runner } from "./runTask";
import { withVariables } from "./withVariables";

// 受け取った options を記録するだけのランナー
function recordingRunner(received: ExecOptions[]): Runner {
  return {
    run: async (_prompt, options) => {
      received.push(options);
      return { output: "", outcome: "done" };
    },
  };
}

describe("withVariables", () => {
  // Settings の variable を、もともとの環境変数の指定に足してランナーへ渡すことを検証する
  it("variable を環境変数に足して渡す", async () => {
    const received: ExecOptions[] = [];
    const runner = withVariables(recordingRunner(received), async () => ({ LANG: "ja_JP.UTF-8" }));

    await runner.run("指示", { cwd: "/repo", env: { A: "1" } });

    expect(received).toEqual([{ cwd: "/repo", env: { A: "1", LANG: "ja_JP.UTF-8" } }]);
  });

  // 保存し直した variable が再起動なしで効くよう、実行のたびに読み直すことを検証する
  it("実行のたびに variable を読み直す", async () => {
    const received: ExecOptions[] = [];
    let current: Record<string, string> | undefined = { RUST_LOG: "info" };
    const runner = withVariables(recordingRunner(received), async () => current);

    await runner.run("指示", {});
    current = undefined;
    await runner.run("指示", {});

    expect(received).toEqual([{ env: { RUST_LOG: "info" } }, {}]);
  });
});
