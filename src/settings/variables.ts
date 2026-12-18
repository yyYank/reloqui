// server/core/settings/runnerVariables.ts の決まりと揃える。保存のときもサーバーで同じように断る
export type RunnerName = "claude" | "codex" | "ollama";

// 足せないときは、そのまま画面に出す理由を返す
export function addVariable(
  variables: Record<string, string>,
  runner: RunnerName,
  name: string,
  value: string,
): { variables: Record<string, string> } | { error: string } {
  const trimmed = name.trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(trimmed)) {
    return { error: "名前は英字か _ で始め、英数字と _ だけで書いてください" };
  }
  if (/TOKEN|SECRET|KEY/i.test(trimmed)) {
    return { error: "平文で保存するので、名前に TOKEN・SECRET・KEY を含む variable は使えません" };
  }
  if (runner === "ollama" && trimmed === "CODEX_HOME") {
    return { error: "ollama の CODEX_HOME は reloqui が決めるので変えられません" };
  }
  return { variables: { ...variables, [trimmed]: value } };
}

export function removeVariable(variables: Record<string, string>, name: string): Record<string, string> {
  return Object.fromEntries(Object.entries(variables).filter(([key]) => key !== name));
}
