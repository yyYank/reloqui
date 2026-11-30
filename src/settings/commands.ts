// 書いた順を保つ。前後の空白を除き、空のものや重複は足さない
export function addCommand(commands: string[], command: string): string[] {
  const trimmed = command.trim();
  return trimmed === "" || commands.includes(trimmed) ? commands : [...commands, trimmed];
}

export function removeCommand(commands: string[], command: string): string[] {
  return commands.filter((c) => c !== command);
}
