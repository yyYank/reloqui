import { describe, expect, it } from "vitest";
import { filterChoices, isPaletteShortcut, moveCursor, paletteChoices, selectedLabel } from "./projectPalette";

const projects = [
  { id: "p1", name: "xxx 開発" },
  { id: "p2", name: "認証基盤" },
  { id: "p3", name: "採用" },
];

describe("paletteChoices", () => {
  // パレットの選択肢は、「すべて」・登録した Project・「未分類」の順に並ぶことを検証する
  it("すべて・Project・未分類の順に並べる", () => {
    expect(paletteChoices(projects)).toEqual([
      { value: "all", label: "すべて" },
      { value: "p1", label: "xxx 開発" },
      { value: "p2", label: "認証基盤" },
      { value: "p3", label: "採用" },
      { value: "unclassified", label: "未分類" },
    ]);
  });
});

describe("filterChoices", () => {
  // 入力した文字を名前に含む選択肢だけに絞り、大文字小文字と前後の空白は区別しないことを検証する
  it("名前で絞り込む", () => {
    const choices = paletteChoices(projects);
    expect(filterChoices(choices, "認証").map((c) => c.value)).toEqual(["p2"]);
    expect(filterChoices(choices, " XXX ").map((c) => c.value)).toEqual(["p1"]);
    expect(filterChoices(choices, "")).toEqual(choices);
    expect(filterChoices(choices, "該当なし")).toEqual([]);
  });
});

describe("moveCursor", () => {
  // ↑↓ で選んでいる行を動かし、端では反対の端に回ることを検証する
  it("端で反対側に回る", () => {
    expect(moveCursor(0, 1, 3)).toBe(1);
    expect(moveCursor(2, 1, 3)).toBe(0);
    expect(moveCursor(0, -1, 3)).toBe(2);
  });

  // 選択肢がないときは、先頭のまま動かないことを検証する
  it("選択肢がなければ 0 のまま", () => {
    expect(moveCursor(0, 1, 0)).toBe(0);
  });
});

describe("isPaletteShortcut", () => {
  // ⌘K（Mac）と Ctrl+K で開き、K だけでは開かないことを検証する
  it("⌘K と Ctrl+K で開く", () => {
    expect(isPaletteShortcut({ key: "k", metaKey: true, ctrlKey: false })).toBe(true);
    expect(isPaletteShortcut({ key: "K", metaKey: false, ctrlKey: true })).toBe(true);
    expect(isPaletteShortcut({ key: "k", metaKey: false, ctrlKey: false })).toBe(false);
    expect(isPaletteShortcut({ key: "j", metaKey: true, ctrlKey: false })).toBe(false);
  });
});

describe("selectedLabel", () => {
  // ボタンに出す名前は、選んでいるものの名前で、削除された Project は「すべて」と出すことを検証する
  it("選んでいるものの名前を返す", () => {
    expect(selectedLabel("p2", projects)).toBe("認証基盤");
    expect(selectedLabel("all", projects)).toBe("すべて");
    expect(selectedLabel("unclassified", projects)).toBe("未分類");
    expect(selectedLabel("deleted", projects)).toBe("すべて");
  });
});
