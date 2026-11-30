import { describe, expect, it } from "vitest";
import { duplicateForm, promptLabel, toForm } from "./scheduleForm";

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
        repeat: { type: "weekly", weekday: 1 },
        lastRun: { status: "succeeded", startedAt: "2026-11-27T00:00:00.000Z" },
      }),
    ).toEqual({
      title: "Notion看板の同期",
      prompt: "同期して",
      schedule: "09:00",
      agent: "codex",
      cwd: "",
      repeat: { type: "weekly", weekday: 1 },
    });
  });
});

describe("duplicateForm", () => {
  // 複製すると名前に「（コピー）」が付き、ほかの項目はそのまま引き継ぐことを検証する
  it("名前に（コピー）を付けて複製する", () => {
    const form = {
      title: "Notion看板の同期",
      prompt: "同期して",
      schedule: "09:00",
      agent: "codex" as const,
      cwd: "/work",
      repeat: { type: "daily" as const },
    };

    expect(duplicateForm(form)).toEqual({ ...form, title: "Notion看板の同期（コピー）" });
  });
});

describe("promptLabel", () => {
  // シェルを選んだときだけ、入力欄の名前を「コマンド」にすることを検証する
  it("シェルならコマンド、AIなら指示文と表示する", () => {
    expect(promptLabel("zsh")).toBe("コマンド");
    expect(promptLabel("sh")).toBe("コマンド");
    expect(promptLabel("codex")).toBe("指示文");
  });
});
