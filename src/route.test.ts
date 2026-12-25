import { describe, expect, it } from "vitest";
import { parseRoute } from "./route";

describe("parseRoute", () => {
  // URLのハッシュから表示する画面を決めることを検証する
  it("#/<画面名> をその画面として扱う", () => {
    expect(parseRoute("#/inbox")).toBe("inbox");
    expect(parseRoute("#/projects")).toBe("projects");
    expect(parseRoute("#/schedules")).toBe("schedules");
    expect(parseRoute("#/manual")).toBe("manual");
    expect(parseRoute("#/history")).toBe("history");
    expect(parseRoute("#/settings")).toBe("settings");
    expect(parseRoute("#/failure")).toBe("failure");
  });

  // ハッシュが空または未知の画面名なら Inbox を表示することを検証する
  it("空や未知のハッシュは inbox にする", () => {
    expect(parseRoute("")).toBe("inbox");
    expect(parseRoute("#/unknown")).toBe("inbox");
  });
});
