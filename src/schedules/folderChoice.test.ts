import { describe, expect, it } from "vitest";
import { folderChoice, projectFolders, projectLabel } from "./folderChoice";

const projects = [
  {
    id: "p1",
    name: "xxx 開発",
    folders: [
      { name: "apps", path: "/work/apps" },
      { name: "api", path: "/work/api" },
    ],
  },
  { id: "p2", name: "採用", folders: [] },
];

describe("projectFolders", () => {
  // 作業フォルダの選択肢は、選んだ Project のフォルダだけにすることを検証する
  it("選んだ Project のフォルダを選択肢にする", () => {
    expect(projectFolders("p1", projects)).toEqual(projects[0].folders);
  });

  // フォルダのない Project と未分類は、選択肢がない（直接入力だけ）ことを検証する
  it("フォルダのない Project と未分類は選択肢がない", () => {
    expect(projectFolders("p2", projects)).toEqual([]);
    expect(projectFolders(null, projects)).toEqual([]);
  });
});

describe("folderChoice", () => {
  // 作業フォルダが選択肢のパスと同じなら、そのフォルダを選んだ状態にすることを検証する
  it("選択肢のパスならそのフォルダを選ぶ", () => {
    expect(folderChoice("/work/api", projects[0].folders)).toBe("1");
  });

  // 選択肢にないパスや空欄は、直接入力の状態にすることを検証する
  it("選択肢にないパスは直接入力にする", () => {
    expect(folderChoice("/elsewhere", projects[0].folders)).toBe("custom");
    expect(folderChoice("", projects[0].folders)).toBe("custom");
  });
});

describe("projectLabel", () => {
  // 一覧に出す Project の名前で、属さないものは「未分類」と出すことを検証する
  it("属する Project の名前か、未分類を返す", () => {
    expect(projectLabel("p2", projects)).toBe("採用");
    expect(projectLabel(null, projects)).toBe("未分類");
    expect(projectLabel("deleted", projects)).toBe("未分類");
  });
});
