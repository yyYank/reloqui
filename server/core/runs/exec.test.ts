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
});
