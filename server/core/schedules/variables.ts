import type { AgentName } from "./taskStore";

// スケジュールごとに、CLI を動かすときに足す環境変数（variable）。平文で tasks.json に保存する

// シェルの環境変数として使える名前だけを受け付ける
const namePattern = /^[A-Za-z_][A-Za-z0-9_]*$/;

// 平文で保存するので、秘密情報らしい名前は受け付けない
const secretLikePattern = /TOKEN|SECRET|KEY/i;

// ollama は reloqui が作る設定フォルダで動かす。差し替えられると ~/.codex のログイン情報や別の送信先を使いうる
const reservedNames: Partial<Record<AgentName, string[]>> = { ollama: ["CODEX_HOME"] };

// 未指定なら空。1 つでも合わないものがあれば undefined
export function parseVariables(agent: AgentName, value: unknown): Record<string, string> | undefined {
  if (value === undefined) {
    return {};
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const entries = Object.entries(value);
  const valid = entries.every(
    ([name, v]) =>
      typeof v === "string" &&
      namePattern.test(name) &&
      !secretLikePattern.test(name) &&
      !reservedNames[agent]?.includes(name),
  );
  return valid ? (Object.fromEntries(entries) as Record<string, string>) : undefined;
}
