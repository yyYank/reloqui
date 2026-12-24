import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AgentIcon } from "./AgentIcon";

describe("AgentIcon", () => {
  it("claude と codex は public/icons/ の SVG を img で出す", () => {
    expect(renderToStaticMarkup(<AgentIcon agent="claude" />)).toContain('src="/icons/claude.svg"');
    expect(renderToStaticMarkup(<AgentIcon agent="codex" />)).toContain('src="/icons/codex.svg"');
  });

  it("アイコンのない ollama と command は何も出さない", () => {
    expect(renderToStaticMarkup(<AgentIcon agent="ollama" />)).toBe("");
    expect(renderToStaticMarkup(<AgentIcon agent="command" />)).toBe("");
  });
});
