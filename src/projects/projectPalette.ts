import { ALL_PROJECTS, UNCLASSIFIED } from "./projectFilter";

export type PaletteChoice = { value: string; label: string };

// Project の切り替えで選べるもの。「すべて」・登録した Project・「未分類」の順
export function paletteChoices(projects: { id: string; name: string }[]): PaletteChoice[] {
  return [
    { value: ALL_PROJECTS, label: "すべて" },
    ...projects.map((project) => ({ value: project.id, label: project.name })),
    { value: UNCLASSIFIED, label: "未分類" },
  ];
}

export function filterChoices(choices: PaletteChoice[], query: string): PaletteChoice[] {
  const needle = query.trim().toLowerCase();
  return choices.filter((choice) => choice.label.toLowerCase().includes(needle));
}

// ↑↓ で選んでいる行を動かす。端では反対の端に回る
export function moveCursor(index: number, delta: number, length: number): number {
  return length === 0 ? 0 : (index + delta + length) % length;
}

export function isPaletteShortcut(event: { key: string; metaKey: boolean; ctrlKey: boolean }): boolean {
  return event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey);
}

export function selectedLabel(selected: string, projects: { id: string; name: string }[]): string {
  return paletteChoices(projects).find((choice) => choice.value === selected)?.label ?? "すべて";
}
