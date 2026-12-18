import { describe, expect, it } from "vitest";
import { parseVariables } from "./variables";

describe("parseVariables", () => {
  // 名前と値の組をそのまま受け付け、未指定なら空にすることを検証する
  it("環境変数を受け付ける", () => {
    expect(parseVariables("claude", { NODE_ENV: "production", LANG: "" })).toEqual({
      NODE_ENV: "production",
      LANG: "",
    });
    expect(parseVariables("codex", undefined)).toEqual({});
  });

  // 秘密情報を平文で保存しないよう、名前に TOKEN・SECRET・KEY を含むものは大文字小文字を問わず断ることを検証する
  it("名前に TOKEN・SECRET・KEY を含むものは断る", () => {
    expect(parseVariables("claude", { GH_TOKEN: "x" })).toBeUndefined();
    expect(parseVariables("codex", { client_secret: "x" })).toBeUndefined();
    expect(parseVariables("ollama", { OPENAI_API_KEY: "x" })).toBeUndefined();
  });

  // ollama の設定フォルダを差し替えられないよう、ollama では CODEX_HOME を断ることを検証する
  it("ollama では CODEX_HOME を断る", () => {
    expect(parseVariables("ollama", { CODEX_HOME: "/tmp" })).toBeUndefined();
    expect(parseVariables("codex", { CODEX_HOME: "/tmp" })).toEqual({ CODEX_HOME: "/tmp" });
  });

  // 環境変数として使えない名前や、文字列でない値は断ることを検証する
  it("形の合わないものは断る", () => {
    expect(parseVariables("claude", { "1ABC": "x" })).toBeUndefined();
    expect(parseVariables("claude", { "A-B": "x" })).toBeUndefined();
    expect(parseVariables("claude", { A: 1 })).toBeUndefined();
    expect(parseVariables("claude", ["A=x"])).toBeUndefined();
    expect(parseVariables("claude", "A=x")).toBeUndefined();
  });
});
