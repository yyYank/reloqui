import { readJson, writeJson } from "../jsonFile";
import { isTime } from "../schedules/schedules";
import { parseAllowedEntry } from "../runs/sh/validator";
import { parseRunnerVariables, type RunnerVariables } from "./runnerVariables";

export type Settings = {
  // 次の一手の提案を、毎日 times の時刻に作るかどうか
  suggestions: { enabled: boolean; times: string[] };
  // command ランナーで動かしてよいコマンド。"git pull" のように先頭からの語の並びで書く
  commands: { allowed: string[] };
  // 切り替えで選んだ Project。"all"（すべて）・"unclassified"（未分類）・Project の ID。未保存なら「すべて」
  selectedProject?: string;
  // Inbox に進行中の様子を出すかどうか。未保存ならオフ
  visualize?: boolean;
  // worktree で動かす定期実行を、同時にいくつまで動かすか。未保存なら 3。手動の実行は数えない
  maxParallelRuns?: number;
  // claude・codex・ollama を動かすときに足す環境変数。平文で保存するので秘密情報は入れない
  runnerVariables?: RunnerVariables;
};

export const defaultMaxParallelRuns = 3;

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
  const { suggestions, commands, maxParallelRuns, runnerVariables } = (body ?? {}) as {
    suggestions?: Record<string, unknown>;
    commands?: { allowed?: unknown };
    maxParallelRuns?: unknown;
    runnerVariables?: unknown;
  };
  const times = suggestions?.times;
  if (typeof suggestions?.enabled !== "boolean" || !Array.isArray(times) || !times.every(isTime)) {
    return undefined;
  }
  const allowed = commands === undefined ? current.commands.allowed : parseAllowedCommands(commands.allowed);
  if (!allowed) {
    return undefined;
  }
  // 送らなければ今の値を保つ
  const parallel = maxParallelRuns === undefined ? current.maxParallelRuns : maxParallelRuns;
  if (
    parallel !== undefined &&
    !(Number.isInteger(parallel) && (parallel as number) >= 1 && (parallel as number) <= 10)
  ) {
    return undefined;
  }
  // 送らなければ今の値を保つ
  const variables = runnerVariables === undefined ? current.runnerVariables : parseRunnerVariables(runnerVariables);
  if (runnerVariables !== undefined && !variables) {
    return undefined;
  }
  return {
    suggestions: { enabled: suggestions.enabled, times: [...new Set(times)].sort() },
    commands: { allowed },
    // 選んでいる Project と Visualize の切り替えは Settings 画面では変えないので、今の値を保つ
    ...(current.selectedProject !== undefined && { selectedProject: current.selectedProject }),
    ...(current.visualize !== undefined && { visualize: current.visualize }),
    ...(parallel !== undefined && { maxParallelRuns: parallel as number }),
    ...(variables !== undefined && { runnerVariables: variables }),
  };
}
