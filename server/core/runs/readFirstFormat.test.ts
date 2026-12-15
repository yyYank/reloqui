import { describe, expect, it } from "vitest";
import { formatReadFirst } from "./readFirstFormat";

describe("formatReadFirst", () => {
  // JSON の中の符号（Unicode エスケープ）を、文字列の置き換えではなく読み直して日本語に戻すことを検証する
  it("JSON の符号を日本語に戻す", () => {
    const stdout = '{"ok":true,"name":"\\u30e9\\u30a4\\u30d6"}\n';

    const formatted = formatReadFirst(stdout);

    expect(formatted).toContain("ライブ");
    expect(formatted).not.toContain("\\u30e9");
  });

  // 形の決まっていない JSON は、符号を戻すだけで中身の形を変えないことを検証する
  it("JSON の形は変えない", () => {
    const value = { ok: true, items: [{ id: 1, tags: ["a", "b"] }], nested: { empty: null } };

    expect(JSON.parse(formatReadFirst(JSON.stringify(value)))).toEqual(value);
  });

  // 本文の中の改行・ダブルクォート・バックスラッシュが、壊れずに残ることを検証する
  it("改行や引用符やバックスラッシュを壊さない", () => {
    const value = { text: '1行目\n2行目 "引用" C:\\path' };

    expect(JSON.parse(formatReadFirst(JSON.stringify(value)))).toEqual(value);
  });

  // JSON として読めない出力（ls の結果など）は、そのままの文字列で返すことを検証する
  it("JSON として読めない出力はそのまま返す", () => {
    const stdout = "README.md\nsrc\n{壊れた\n";

    expect(formatReadFirst(stdout)).toBe(stdout);
  });
});
