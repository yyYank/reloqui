import { describe, expect, it } from "vitest";
import { defaultOllamaSettings, parseOllamaSettings } from "./ollamaSettings";

describe("parseOllamaSettings", () => {
  // 指定がなければ、動作を確かめた今の設定を既定値にすることを検証する
  it("未指定なら既定値にする", () => {
    expect(parseOllamaSettings(undefined)).toEqual({
      model: "gpt-oss:20b",
      baseUrl: "http://127.0.0.1:11434",
      mcpServers: [{ name: "notion", url: "https://mcp.notion.com/mcp" }],
      blockOutbound: true,
    });
    expect(defaultOllamaSettings).toEqual(parseOllamaSettings(undefined));
  });

  // ユーザーが変えた設定を、そのまま受け付けることを検証する
  it("変えた設定を受け付ける", () => {
    const settings = {
      model: "qwen3:14b",
      baseUrl: "http://localhost:11500",
      mcpServers: [],
      blockOutbound: false,
    };
    expect(parseOllamaSettings(settings)).toEqual(settings);
  });

  // 個人情報が外へ出ないよう、接続先は手元のマシンだけを受け付けることを検証する
  it("手元以外の接続先は受け付けない", () => {
    const base = { ...defaultOllamaSettings };
    expect(parseOllamaSettings({ ...base, baseUrl: "https://ollama.com" })).toBeUndefined();
    expect(parseOllamaSettings({ ...base, baseUrl: "http://192.168.0.10:11434" })).toBeUndefined();
    expect(parseOllamaSettings({ ...base, baseUrl: "http://127.0.0.1.example.com:11434" })).toBeUndefined();
    expect(parseOllamaSettings({ ...base, baseUrl: "file:///etc/passwd" })).toBeUndefined();
    expect(parseOllamaSettings({ ...base, baseUrl: "http://[::1]:11434" })).toMatchObject({
      baseUrl: "http://[::1]:11434",
    });
  });

  // codex の設定ファイルに書き出すので、設定ファイルを壊す文字を含む値は受け付けないことを検証する
  it("設定ファイルを壊す文字を含む値は受け付けない", () => {
    const base = { ...defaultOllamaSettings };
    expect(parseOllamaSettings({ ...base, model: "" })).toBeUndefined();
    expect(parseOllamaSettings({ ...base, model: 'gpt"\n[otel]' })).toBeUndefined();
    expect(
      parseOllamaSettings({ ...base, mcpServers: [{ name: "no tion", url: "https://a.example/mcp" }] }),
    ).toBeUndefined();
    expect(parseOllamaSettings({ ...base, mcpServers: [{ name: "a", url: 'https://a.example/"x' }] })).toBeUndefined();
    expect(parseOllamaSettings({ ...base, mcpServers: [{ name: "a", url: "ftp://a.example/mcp" }] })).toBeUndefined();
    expect(parseOllamaSettings({ ...base, blockOutbound: "yes" })).toBeUndefined();
  });

  // 先に動かすコマンドは任意で、文字列なら受け付け、空なら持たないことを検証する
  it("先に動かすコマンドは任意で、空なら持たない", () => {
    const base = { ...defaultOllamaSettings };
    expect(parseOllamaSettings({ ...base, readFirst: "slack api conversations.history channel=C1" })).toEqual({
      ...base,
      readFirst: "slack api conversations.history channel=C1",
    });
    expect(parseOllamaSettings({ ...base, readFirst: "  " })).toEqual(base);
    expect(parseOllamaSettings({ ...base, readFirst: ["ls"] })).toBeUndefined();
  });
});
