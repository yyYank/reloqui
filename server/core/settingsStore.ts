import { readJson, writeJson } from "./jsonFile";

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
