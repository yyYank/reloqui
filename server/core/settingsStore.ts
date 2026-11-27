import { readJson, writeJson } from "./jsonFile";
import { isTime } from "./schedules";

export type Settings = {
  // 次の一手の提案を、毎日 times の時刻に作るかどうか
  suggestions: { enabled: boolean; times: string[] };
};

export const defaultSettings: Settings = { suggestions: { enabled: true, times: ["09:00", "18:00"] } };

export class JsonSettingsStore {
  constructor(private readonly filePath: string) {}

  async get(): Promise<Settings> {
    return readJson(this.filePath, defaultSettings);
  }

  async save(settings: Settings): Promise<void> {
    await writeJson(this.filePath, settings);
  }
}

// 時刻は重複を除いて早い順に並べる
export function parseSettings(body: unknown): Settings | undefined {
  const suggestions = (body as { suggestions?: Record<string, unknown> } | undefined)?.suggestions;
  const times = suggestions?.times;
  if (typeof suggestions?.enabled !== "boolean" || !Array.isArray(times) || !times.every(isTime)) {
    return undefined;
  }
  return { suggestions: { enabled: suggestions.enabled, times: [...new Set(times)].sort() } };
}
