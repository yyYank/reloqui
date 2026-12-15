import { describe, expect, it } from "vitest";
import { defaultProjectId, matchesProject } from "./projectFilter";

describe("matchesProject", () => {
  // 「すべて」を選んでいるときは、どの Project のものも、未分類のものも出すことを検証する
  it("すべてなら全部を出す", () => {
    expect(matchesProject("p1", "all")).toBe(true);
    expect(matchesProject(null, "all")).toBe(true);
  });

  // 「未分類」を選んでいるときは、Project に属さないものだけを出すことを検証する
  it("未分類なら Project に属さないものだけを出す", () => {
    expect(matchesProject(null, "unclassified")).toBe(true);
    expect(matchesProject(undefined, "unclassified")).toBe(true);
    expect(matchesProject("p1", "unclassified")).toBe(false);
  });

  // Project を選んでいるときは、その Project のものだけを出すことを検証する
  it("Project を選んでいればその Project のものだけを出す", () => {
    expect(matchesProject("p1", "p1")).toBe(true);
    expect(matchesProject("p2", "p1")).toBe(false);
    expect(matchesProject(null, "p1")).toBe(false);
  });
});

describe("defaultProjectId", () => {
  // 新しく登録するときの Project は、選んでいる Project にし、「すべて」「未分類」のときは未分類にすることを検証する
  it("選んでいる Project を最初から入れる", () => {
    expect(defaultProjectId("p1")).toBe("p1");
    expect(defaultProjectId("all")).toBeNull();
    expect(defaultProjectId("unclassified")).toBeNull();
  });
});
