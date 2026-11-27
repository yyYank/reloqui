import { describe, expect, it } from "vitest";
import { folderChoice } from "./folderChoice";

describe("folderChoice", () => {
  const projects = [{ id: "p1", name: "reloqui", path: "/work/reloqui" }];

  // 作業フォルダが登録済みプロジェクトのパスと同じなら、そのプロジェクトを選んだ状態にすることを検証する
  it("登録済みのパスならそのプロジェクトを選ぶ", () => {
    expect(folderChoice("/work/reloqui", projects)).toBe("p1");
  });

  // 登録されていないパスや空欄は、直接入力の状態にすることを検証する
  it("登録されていないパスは直接入力にする", () => {
    expect(folderChoice("/elsewhere", projects)).toBe("custom");
    expect(folderChoice("", projects)).toBe("custom");
  });
});
