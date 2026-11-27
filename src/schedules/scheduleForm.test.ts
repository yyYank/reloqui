import { describe, expect, it } from "vitest";
import { toForm } from "./scheduleForm";

describe("toForm", () => {
  // 一覧の項目を編集フォームの値にし、作業フォルダ未指定は空欄にすることを検証する
  it("定期実行をフォームの値に変換する", () => {
    expect(
      toForm({
        id: "task-1",
        title: "Notion看板の同期",
        prompt: "同期して",
        schedule: "09:00",
        agent: "codex",
        lastRun: { status: "succeeded", startedAt: "2026-11-27T00:00:00.000Z" },
      }),
    ).toEqual({ title: "Notion看板の同期", prompt: "同期して", schedule: "09:00", agent: "codex", cwd: "" });
  });
});
