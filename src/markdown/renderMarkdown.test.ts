// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { renderMarkdown } from "./renderMarkdown";

describe("renderMarkdown", () => {
  // Markdown を HTML にすることを検証する
  it("Markdown を HTML にする", () => {
    expect(renderMarkdown("- **太字**")).toContain("<li><strong>太字</strong></li>");
  });

  // 文中の URL を、新しいタブで開くリンクにすることを検証する
  it("URL を新しいタブで開くリンクにする", () => {
    const html = renderMarkdown("PR: https://github.com/yyYank/reloqui/pull/1");

    expect(html).toContain('href="https://github.com/yyYank/reloqui/pull/1"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  // エージェントの出力に混ざった危険な HTML を取り除くことを検証する
  it("script やイベント属性を取り除く", () => {
    const html = renderMarkdown('<script>alert(1)</script><img src="x" onerror="alert(1)">');

    expect(html).not.toContain("<script");
    expect(html).not.toContain("onerror");
  });
});
