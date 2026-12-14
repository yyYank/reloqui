import { describe, expect, it } from "vitest";
import { outcomeOf, parseOutcome, stripStatusLine, withStatusInstruction } from "./outcome";

describe("outcome", () => {
  // 指示文の後ろに、質問せず進めて最後の行で結果を申告するよう付け足すことを検証する
  it("指示文に結果の申告ルールを付け足す", () => {
    const prompt = withStatusInstruction("同期して");

    expect(prompt.startsWith("同期して\n")).toBe(true);
    expect(prompt).toContain("RELOQUI_STATUS: done");
    expect(prompt).toContain("RELOQUI_STATUS: needs-review");
  });

  // 次回へ引き継ぎたいことを、目印の行で囲んで記憶の全文として書くルールを付け足すことを検証する
  it("指示文に記憶の書き方を付け足す", () => {
    const prompt = withStatusInstruction("同期して");

    expect(prompt).toContain("RELOQUI_MEMORY_BEGIN");
    expect(prompt).toContain("RELOQUI_MEMORY_END");
    expect(prompt.trimEnd().endsWith("RELOQUI_STATUS: needs-review")).toBe(true);
  });

  // 最後の行の申告が done のときだけ完了とし、それ以外は要確認にすることを検証する
  it("最後の行の申告から結果を判定する", () => {
    expect(parseOutcome("3件を変更しました\nRELOQUI_STATUS: done\n")).toBe("done");
    expect(parseOutcome("判断が必要です\nRELOQUI_STATUS: needs-review")).toBe("needs-review");
    expect(parseOutcome("モードを指定してください")).toBe("needs-review");
    expect(parseOutcome("RELOQUI_STATUS: done\n追加の説明")).toBe("needs-review");
  });

  // 画面に出すときは申告の行を取り除くことを検証する
  it("申告の行を取り除く", () => {
    expect(stripStatusLine("3件を変更しました\nRELOQUI_STATUS: done\n")).toBe("3件を変更しました");
    expect(stripStatusLine("申告なし")).toBe("申告なし");
  });

  // 実行した時点で保存した結果があればそれを使い、無い古い実行は出力の申告から判定することを検証する
  it("保存した結果を優先し、無ければ出力から判定する", () => {
    expect(outcomeOf({ output: "3件を整理しました", outcome: "done" })).toBe("done");
    expect(outcomeOf({ output: "3件を整理しました\nRELOQUI_STATUS: done" })).toBe("done");
    expect(outcomeOf({ output: "3件を整理しました" })).toBe("needs-review");
  });
});
