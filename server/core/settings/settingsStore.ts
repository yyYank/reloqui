import { readJson, writeJson } from "../jsonFile";
import { isTime } from "../schedules/schedules";
import { parseAllowedEntry } from "../runs/sh/validator";

export type Settings = {
  // 次の一手の提案を、毎日 times の時刻に作るかどうか
  suggestions: { enabled: boolean; times: string[] };
  // command ランナーで動かしてよいコマンド。"git pull" のように先頭からの語の並びで書く
  commands: { allowed: string[] };
  // 切り替えで選んだ Project。"all"（すべて）・"unclassified"（未分類）・Project の ID。未保存なら「すべて」
  selectedProject?: string;
  // Inbox に進行中の様子を出すかどうか。未保存ならオフ
  visualize?: boolean;
};

export const defaultSettings: Settings = {
  suggestions: { enabled: true, times: ["09:00", "18:00"] },
  commands: { allowed: ["git pull", "git fetch", "ls", "mkdir -p", "mv"] },
};

export class JsonSettingsStore {
  constructor(private readonly filePath: string) {}

  async get(): Promise<Settings> {
    // 項目を足す前に保存した設定は、足りない項目を初期値で補う
    return { ...defaultSettings, ...(await readJson<Partial<Settings>>(this.filePath, {})) };
  }

  async save(settings: Settings): Promise<void> {
    await writeJson(this.filePath, settings);
  }
}

// 許可するコマンドは前後の空白を除いて重複をなくす。シェルの記号を含むものや空のものがあれば断る
function parseAllowedCommands(allowed: unknown): string[] | undefined {
  if (!Array.isArray(allowed) || !allowed.every((entry) => typeof entry === "string")) {
    return undefined;
  }
  const entries = allowed.map((entry) => entry.trim());
  if (!entries.every((entry) => parseAllowedEntry(entry) !== undefined)) {
    return undefined;
  }
  return [...new Set(entries)];
}

// 時刻は重複を除いて早い順に並べる。許可するコマンドを送らなければ今の一覧を保つ
export function parseSettings(body: unknown, current: Settings): Settings | undefined {
  const { suggestions, commands } = (body ?? {}) as {
    suggestions?: Record<string, unknown>;
    commands?: { allowed?: unknown };
  };
  const times = suggestions?.times;
  if (typeof suggestions?.enabled !== "boolean" || !Array.isArray(times) || !times.every(isTime)) {
    return undefined;
  }
  const allowed = commands === undefined ? current.commands.allowed : parseAllowedCommands(commands.allowed);
  if (!allowed) {
    return undefined;
  }
  return {
    suggestions: { enabled: suggestions.enabled, times: [...new Set(times)].sort() },
    commands: { allowed },
    // 選んでいる Project と Visualize の切り替えは Settings 画面では変えないので、今の値を保つ
    ...(current.selectedProject !== undefined && { selectedProject: current.selectedProject }),
    ...(current.visualize !== undefined && { visualize: current.visualize }),
  };
}
