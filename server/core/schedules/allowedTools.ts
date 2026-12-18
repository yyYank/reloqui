// claude ランナーで、確認なしに使ってよいツール。claude -p の permissions.allow にそのまま渡す（例: Bash(gh issue create:*)）

// ツール名か、ツール名(…) の形だけ受け付ける。Bash( で囲まない値は claude が読めずに起動に失敗する
const toolPattern = /^[A-Za-z_][A-Za-z0-9_]*(\(.+\))?$/;

// 改行や制御文字は断る
function hasControlCharacter(value: string): boolean {
  return [...value].some((char) => {
    const code = char.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });
}

function isTool(value: string): boolean {
  return toolPattern.test(value) && !hasControlCharacter(value);
}

// 未指定なら空。前後の空白と重複を除く。1 つでも合わないものがあれば undefined
export function parseAllowedTools(value: unknown): string[] | undefined {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value) || !value.every((tool) => typeof tool === "string")) {
    return undefined;
  }
  const tools = value.map((tool: string) => tool.trim());
  return tools.every(isTool) ? [...new Set(tools)] : undefined;
}
