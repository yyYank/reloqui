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

  // Slack の JSON で ok が false のときは、error の中身を添えて失敗させることを検証する
  it("ok が false の JSON は Slack のエラーとして失敗させる", () => {
    const stdout = '{"ok":false,"error":"channel_not_found"}';

    expect(() => formatReadFirst(stdout)).toThrow("Slack のエラー：channel_not_found");
  });

  describe("Slack の会話", () => {
    // 2026-12-15 09:25 と 09:30（日本時間）。Slack は新しい順に返す
    const history = (messages: object[]) => JSON.stringify({ ok: true, messages, has_more: false });

    // 1 件を 1 行の「時刻 投稿者：本文」にし、古い順に並べることを検証する
    it("1 件 1 行の「時刻 投稿者：本文」にして古い順に並べる", () => {
      const stdout = history([
        { ts: "1797294600.000200", user: "U2", text: "了解です" },
        { ts: "1797294300.000100", user: "U1", text: "\u30e9\u30a4\u30d6は15時から" },
      ]);

      expect(formatReadFirst(stdout)).toBe("2026-12-15 09:25 U1：ライブは15時から\n2026-12-15 09:30 U2：了解です");
    });

    // blocks と files の中身（ID・URL）は落とし、ファイル名だけを添えることを検証する
    it("blocks と files の中身を落とし、ファイル名だけを添える", () => {
      const stdout = history([
        {
          ts: "1797294300.000100",
          user: "U1",
          text: "資料です",
          blocks: [{ type: "rich_text", block_id: "B123" }],
          files: [{ id: "F123", name: "議事録.pdf", url_private: "https://files.slack.com/F123" }],
        },
      ]);

      const formatted = formatReadFirst(stdout);

      expect(formatted).toBe("2026-12-15 09:25 U1：資料です（ファイル：議事録.pdf）");
      expect(formatted).not.toMatch(/B123|F123|https:/);
    });

    // text が空の投稿は落とさず、「（本文なし）」の行にすることを検証する
    it("text が空の投稿は「（本文なし）」にする", () => {
      const stdout = history([{ ts: "1797294300.000100", user: "U1", text: "" }]);

      expect(formatReadFirst(stdout)).toBe("2026-12-15 09:25 U1：（本文なし）");
    });

    // user のない bot の投稿は、投稿者に bot_id を書くことを検証する
    it("user のない bot の投稿は bot_id を投稿者にする", () => {
      const stdout = history([{ ts: "1797294300.000100", bot_id: "B1", text: "ビルドに成功しました" }]);

      expect(formatReadFirst(stdout)).toBe("2026-12-15 09:25 B1：ビルドに成功しました");
    });

    // メンション・リンクの書き方と、本文の中の改行や引用符を、そのまま残すことを検証する
    it("メンション・リンク・改行・引用符をそのまま残す", () => {
      const text = '<@U9> 見て\n<https://example.com|手順> "C:\\path"';
      const stdout = history([{ ts: "1797294300.000100", user: "U1", text }]);

      expect(formatReadFirst(stdout)).toBe(`2026-12-15 09:25 U1：${text}`);
    });
  });
});
