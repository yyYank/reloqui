// ランナーごとに、CLI を動かすときに足す環境変数（variable）。平文で data/settings.json に保存する
export type RunnerName = "claude" | "codex" | "ollama";
export type RunnerVariables = Partial<Record<RunnerName, Record<string, string>>>;

const runnerNames: readonly string[] = ["claude", "codex", "ollama"];

// シェルの環境変数として使える名前だけを受け付ける
const namePattern = /^[A-Za-z_][A-Za-z0-9_]*$/;

// 平文で保存するので、秘密情報らしい名前は受け付けない
const secretLikePattern = /TOKEN|SECRET|KEY/i;

// ollama は reloqui が作る設定フォルダで動かす。差し替えられると ~/.codex のログイン情報や別の送信先を使いうる
const reservedNames: Partial<Record<RunnerName, string[]>> = { ollama: ["CODEX_HOME"] };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseVariables(runner: RunnerName, value: unknown): Record<string, string> | undefined {
  if (!isPlainObject(value)) {
    return undefined;
  }
  const entries = Object.entries(value);
  const valid = entries.every(
    ([name, v]) =>
      typeof v === "string" &&
      namePattern.test(name) &&
      !secretLikePattern.test(name) &&
      !reservedNames[runner]?.includes(name),
  );
  return valid ? (Object.fromEntries(entries) as Record<string, string>) : undefined;
}

// 1 つでも合わないものがあれば、全体を断る
export function parseRunnerVariables(value: unknown): RunnerVariables | undefined {
  if (!isPlainObject(value)) {
    return undefined;
  }
  const result: RunnerVariables = {};
  for (const [runner, variables] of Object.entries(value)) {
    if (!runnerNames.includes(runner)) {
      return undefined;
    }
    const parsed = parseVariables(runner as RunnerName, variables);
    if (!parsed) {
      return undefined;
    }
    result[runner as RunnerName] = parsed;
  }
  return result;
}
