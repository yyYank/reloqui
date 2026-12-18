import { describe, expect, it } from "vitest";
import {
  addMcpServer,
  defaultOllamaSettings,
  duplicateForm,
  emptyForm,
  promptLabel,
  removeMcpServer,
  removeVariable,
  toForm,
  toRequest,
  updateMcpServer,
  updateVariable,
  addVariable,
} from "./scheduleForm";

describe("defaultOllamaSettings", () => {
  // サーバーの既定値（動作と通信先を確かめた設定）と同じ値で入力欄を埋めることを検証する
  it("サーバーと同じ既定値を持つ", () => {
    expect(defaultOllamaSettings).toEqual({
      model: "gpt-oss:20b",
      baseUrl: "http://127.0.0.1:11434",
      mcpServers: [{ name: "notion", url: "https://mcp.notion.com/mcp" }],
      blockOutbound: true,
    });
  });
});

describe("emptyForm", () => {
  // 新規登録のフォームは ollama の設定を既定値で持つことを検証する
  it("ollamaの設定は既定値にする", () => {
    expect(emptyForm.ollama).toEqual(defaultOllamaSettings);
  });

  // 新規登録のフォームは、Project を未分類にしておくことを検証する
  it("Project は未分類にする", () => {
    expect(emptyForm.projectId).toBeNull();
  });

  // 新規登録のフォームは、いままでどおり作業フォルダで動かす（worktree はオフ）ことを検証する
  it("worktree はオフにする", () => {
    expect(emptyForm.worktree).toBe(false);
  });
});

describe("toForm", () => {
  // 属する Project を、編集フォームの値に引き継ぐことを検証する
  it("属する Project を引き継ぐ", () => {
    expect(
      toForm({
        id: "task-1",
        title: "PR の確認",
        prompt: "確認して",
        schedule: "09:00",
        agent: "codex",
        repeat: { type: "daily" },
        projectId: "p1",
      }).projectId,
    ).toBe("p1");
  });

  // 一覧の項目を編集フォームの値にし、作業フォルダ未指定は空欄、ollama の設定は既定値にすることを検証する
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
      ollama: defaultOllamaSettings,
      projectId: null,
      worktree: false,
      variables: [],
      allowedTools: "",
    });
  });

  // 保存済みの環境変数を、名前と値の行にして編集フォームに読み込むことを検証する
  it("環境変数を行にして引き継ぐ", () => {
    expect(
      toForm({
        id: "task-1",
        title: "同期",
        prompt: "同期して",
        schedule: "09:00",
        agent: "claude",
        repeat: { type: "daily" },
        variables: { LANG: "ja_JP.UTF-8", NODE_ENV: "production" },
      }).variables,
    ).toEqual([
      { name: "LANG", value: "ja_JP.UTF-8" },
      { name: "NODE_ENV", value: "production" },
    ]);
  });

  // 保存済みの許可するツールを、1 行に 1 つ並べて編集フォームに読み込むことを検証する
  it("許可するツールを 1 行に 1 つ並べて引き継ぐ", () => {
    expect(
      toForm({
        id: "task-1",
        title: "起票",
        prompt: "起票して",
        schedule: "09:00",
        agent: "claude",
        repeat: { type: "daily" },
        allowedTools: ["Bash(gh issue create:*)", "Read"],
      }).allowedTools,
    ).toBe("Bash(gh issue create:*)\nRead");
  });

  // worktree で動かす設定を、編集フォームの値に引き継ぐことを検証する
  it("worktree で動かす設定を引き継ぐ", () => {
    expect(
      toForm({
        id: "task-1",
        title: "依存の更新",
        prompt: "更新して",
        schedule: "09:00",
        agent: "codex",
        repeat: { type: "daily" },
        worktree: true,
      }).worktree,
    ).toBe(true);
  });

  // 保存済みの ollama の設定（先に動かすコマンドを含む）を編集フォームに読み込み、既定値で上書きしないことを検証する
  it("保存済みのollamaの設定を引き継ぐ", () => {
    const ollama = {
      model: "qwen3:8b",
      baseUrl: "http://localhost:11500",
      mcpServers: [],
      blockOutbound: false,
      readFirst: "slack api conversations.history channel=C1",
    };

    expect(
      toForm({
        id: "task-2",
        title: "日報",
        prompt: "まとめて",
        schedule: "18:00",
        agent: "ollama",
        cwd: "/work",
        repeat: { type: "daily" },
        ollama,
      }).ollama,
    ).toEqual(ollama);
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
      ollama: defaultOllamaSettings,
      projectId: "p1",
      worktree: false,
      variables: [{ name: "LANG", value: "C" }],
      allowedTools: "Read",
    };

    expect(duplicateForm(form)).toEqual({ ...form, title: "Notion看板の同期（コピー）" });
  });
});

describe("MCP サーバーの編集", () => {
  const servers = [
    { name: "notion", url: "https://mcp.notion.com/mcp" },
    { name: "github", url: "https://api.githubcopilot.com/mcp/" },
  ];

  // 追加すると空欄の行が末尾に1つ増えることを検証する
  it("空欄の行を末尾に足す", () => {
    expect(addMcpServer(servers)).toEqual([...servers, { name: "", url: "" }]);
  });

  // 指定した行の項目だけを書き換え、ほかの行は変えないことを検証する
  it("指定した行だけを書き換える", () => {
    expect(updateMcpServer(servers, 1, { name: "gh" })).toEqual([
      servers[0],
      { name: "gh", url: "https://api.githubcopilot.com/mcp/" },
    ]);
  });

  // 指定した行だけを消すことを検証する
  it("指定した行だけを消す", () => {
    expect(removeMcpServer(servers, 0)).toEqual([servers[1]]);
  });
});

describe("promptLabel", () => {
  // command を選んだときだけ、入力欄の名前を「コマンド」にすることを検証する
  it("commandならコマンド、AIなら指示文と表示する", () => {
    expect(promptLabel("command")).toBe("コマンド");
    expect(promptLabel("codex")).toBe("指示文");
  });
});

describe("環境変数の行", () => {
  // 空の行を末尾に足し、指定した行だけを書き換え・取り除けることを検証する
  it("行を足す・書き換える・取り除く", () => {
    const rows = [{ name: "LANG", value: "C" }];

    expect(addVariable(rows)).toEqual([...rows, { name: "", value: "" }]);
    expect(updateVariable([...rows, { name: "", value: "" }], 1, { name: "TZ" })).toEqual([
      ...rows,
      { name: "TZ", value: "" },
    ]);
    expect(removeVariable([...rows, { name: "TZ", value: "" }], 0)).toEqual([{ name: "TZ", value: "" }]);
  });
});

describe("toRequest", () => {
  // 送るときは行を名前と値の組にし、名前の前後の空白を除き、名前が空の行は送らないことを検証する
  it("環境変数の行を名前と値の組にして送る", () => {
    const form = {
      ...emptyForm,
      variables: [
        { name: " LANG ", value: "ja_JP.UTF-8" },
        { name: "", value: "" },
        { name: "TZ", value: "Asia/Tokyo" },
      ],
    };

    expect(toRequest(form)).toEqual({
      ...form,
      variables: { LANG: "ja_JP.UTF-8", TZ: "Asia/Tokyo" },
      allowedTools: [],
    });
  });

  // 許可するツールは行ごとに分け、前後の空白を除き、空の行は送らないことを検証する
  it("許可するツールを行ごとに分けて送る", () => {
    const form = { ...emptyForm, allowedTools: " Bash(gh issue create:*) \n\nRead\n" };

    expect(toRequest(form).allowedTools).toEqual(["Bash(gh issue create:*)", "Read"]);
  });
});
