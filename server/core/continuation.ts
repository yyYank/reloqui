// セッションを引き継がずに続きを頼むので、元の指示文と前回の結果を毎回添える
export function continuationPrompt(prompt: string, previous: string, instruction?: string): string {
  const base = `${prompt}\n\n---\n前回の実行結果:\n${previous}\n\n---\n前回の続きを進めてください。`;
  return instruction ? `${base}\n\n追加の指示:\n${instruction}` : base;
}
