import { describe, expect, it } from "vitest";
import { isActiveFailure } from "./failures";

describe("isActiveFailure", () => {
  // Failure に出して数えるのは、状態が失敗で、アーカイブしていない実行だけであることを検証する
  it("アーカイブしていない失敗だけを対象にする", () => {
    expect(isActiveFailure({ state: "failed", archived: false })).toBe(true);
    expect(isActiveFailure({ state: "failed", archived: true })).toBe(false);
    expect(isActiveFailure({ state: "needs-review", archived: false })).toBe(false);
    expect(isActiveFailure({ state: "done", archived: false })).toBe(false);
    expect(isActiveFailure({ state: "running", archived: false })).toBe(false);
  });
});
