// ollama ランナーの設定。スケジュールごとに持つ。事情は docs/ollama-runner.md
export type McpServer = { name: string; url: string };

export type OllamaSettings = {
  model: string;
  // ollama の接続先。個人情報が外へ出ないよう、手元のマシンだけを受け付ける
  baseUrl: string;
  mcpServers: McpServer[];
  // codex の利用状況の送信や web 検索など、ollama 以外への送信を止める
  blockOutbound: boolean;
  // codex を動かす前に reloqui が動かすコマンド（command ランナーと同じ書き方）。出力を指示文に添える
  readFirst?: string;
};

// 動作と通信先を確かめた設定
export const defaultOllamaSettings: OllamaSettings = {
  model: "gpt-oss:20b",
  baseUrl: "http://127.0.0.1:11434",
  mcpServers: [{ name: "notion", url: "https://mcp.notion.com/mcp" }],
  blockOutbound: true,
};

const localHosts = ["127.0.0.1", "localhost", "[::1]"];

// codex の設定ファイル（TOML）に書き出すので、引用符や改行など設定ファイルを壊す文字を含む値は受け付けない
const modelPattern = /^[A-Za-z0-9._:/-]+$/;
const namePattern = /^[A-Za-z0-9_-]+$/;
const unsafeUrlPattern = /["\\\s]/;

function parseUrl(value: unknown, protocols: string[]): URL | undefined {
  if (typeof value !== "string" || unsafeUrlPattern.test(value)) {
    return undefined;
  }
  try {
    const url = new URL(value);
    return protocols.includes(url.protocol) ? url : undefined;
  } catch {
    return undefined;
  }
}

function isLocalUrl(value: unknown): value is string {
  const url = parseUrl(value, ["http:", "https:"]);
  return url !== undefined && localHosts.includes(url.hostname);
}

function isMcpServer(value: unknown): value is McpServer {
  const { name, url } = (value ?? {}) as Record<string, unknown>;
  return typeof name === "string" && namePattern.test(name) && parseUrl(url, ["http:", "https:"]) !== undefined;
}

// 未指定なら既定値にする。1つでも正しくない値があれば undefined
export function parseOllamaSettings(value: unknown): OllamaSettings | undefined {
  if (value === undefined) {
    return defaultOllamaSettings;
  }
  const { model, baseUrl, mcpServers, blockOutbound, readFirst } = (value ?? {}) as Record<string, unknown>;
  if (typeof model !== "string" || !modelPattern.test(model) || !isLocalUrl(baseUrl)) {
    return undefined;
  }
  if (!Array.isArray(mcpServers) || !mcpServers.every(isMcpServer) || typeof blockOutbound !== "boolean") {
    return undefined;
  }
  if (readFirst !== undefined && typeof readFirst !== "string") {
    return undefined;
  }
  return {
    model,
    baseUrl,
    mcpServers: mcpServers.map(({ name, url }) => ({ name, url })),
    blockOutbound,
    // 空なら先に動かすものはないので持たない
    ...(readFirst?.trim() && { readFirst }),
  };
}
