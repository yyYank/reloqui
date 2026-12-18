import { describe, expect, it } from "vitest";
import { parseRunnerVariables } from "./runnerVariables";

describe("parseRunnerVariables", () => {
  // claude・codex・ollama ごとに、名前と値の組をそのまま受け付けることを検証する
  it("ランナーごとの variable を受け付ける", () => {
    const variables = {
      claude: { NODE_ENV: "production" },
      codex: { RUST_LOG: "info", LANG: "ja_JP.UTF-8" },
      ollama: { HTTP_PROXY: "" },
    };

    expect(parseRunnerVariables(variables)).toEqual(variables);
  });

  // 秘密情報を平文で保存しないよう、名前に TOKEN・SECRET・KEY を含むものは大文字小文字を問わず断ることを検証する
  it("名前に TOKEN・SECRET・KEY を含む variable は断る", () => {
    expect(parseRunnerVariables({ claude: { GH_TOKEN: "x" } })).toBeUndefined();
    expect(parseRunnerVariables({ codex: { client_secret: "x" } })).toBeUndefined();
    expect(parseRunnerVariables({ ollama: { OPENAI_API_KEY: "x" } })).toBeUndefined();
  });

  // ollama の設定フォルダを差し替えられないよう、ollama では CODEX_HOME を断ることを検証する
  it("ollama では CODEX_HOME を断る", () => {
    expect(parseRunnerVariables({ ollama: { CODEX_HOME: "/tmp" } })).toBeUndefined();
    expect(parseRunnerVariables({ codex: { CODEX_HOME: "/tmp" } })).toEqual({ codex: { CODEX_HOME: "/tmp" } });
  });

  // 環境変数として使えない名前、文字列でない値、知らないランナーは断ることを検証する
  it("形の合わないものは断る", () => {
    expect(parseRunnerVariables({ claude: { "1ABC": "x" } })).toBeUndefined();
    expect(parseRunnerVariables({ claude: { "A-B": "x" } })).toBeUndefined();
    expect(parseRunnerVariables({ claude: { A: 1 } })).toBeUndefined();
    expect(parseRunnerVariables({ command: { A: "x" } })).toBeUndefined();
    expect(parseRunnerVariables({ claude: ["A=x"] })).toBeUndefined();
    expect(parseRunnerVariables("A=x")).toBeUndefined();
  });
});
