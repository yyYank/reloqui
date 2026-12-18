import { describe, expect, it } from "vitest";
import { addVariable, removeVariable } from "./variables";

describe("ランナーの variable の編集", () => {
  // 名前の前後の空白を除いて足し、同じ名前なら値を置き換えることを検証する
  it("variable を足し、同じ名前なら値を置き換える", () => {
    expect(addVariable({ A: "1" }, "claude", " LANG ", "C")).toEqual({ variables: { A: "1", LANG: "C" } });
    expect(addVariable({ A: "1" }, "claude", "A", "2")).toEqual({ variables: { A: "2" } });
  });

  // 秘密情報らしい名前・環境変数に使えない名前・ollama の CODEX_HOME は、理由を添えて足さないことを検証する
  it("受け付けない名前は理由を返す", () => {
    expect(addVariable({}, "codex", "gh_token", "x")).toEqual({ error: expect.stringContaining("TOKEN・SECRET・KEY") });
    expect(addVariable({}, "codex", "1A", "x")).toEqual({ error: expect.stringContaining("英字か _") });
    expect(addVariable({}, "codex", "", "x")).toEqual({ error: expect.stringContaining("英字か _") });
    expect(addVariable({}, "ollama", "CODEX_HOME", "/tmp")).toEqual({ error: expect.stringContaining("CODEX_HOME") });
  });

  // variable を取り除けることを検証する
  it("variable を取り除く", () => {
    expect(removeVariable({ A: "1", B: "2" }, "A")).toEqual({ B: "2" });
  });
});
