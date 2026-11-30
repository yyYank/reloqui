import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JsonProjectStore } from "../projects/projectStore";
import { JsonRunStore } from "../runs/runStore";
import { runSuggestions, SUGGEST_TASK_ID } from "./runSuggestions";
import { defaultSettings, JsonSettingsStore } from "../settings/settingsStore";
import { JsonSuggestionStore } from "./suggestionStore";
import { JsonTaskStore } from "../schedules/taskStore";

describe("runSuggestions", () => {
  let dir: string;
  let deps: Parameters<typeof runSuggestions>[0];
  let prompts: string[];

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-"));
    prompts = [];
    deps = {
      settingsStore: new JsonSettingsStore(join(dir, "settings.json")),
      projectStore: new JsonProjectStore(join(dir, "projects.json")),
      taskStore: new JsonTaskStore(join(dir, "tasks.json")),
      runStore: new JsonRunStore(join(dir, "runs.json")),
      suggestionStore: new JsonSuggestionStore(join(dir, "suggestions.json")),
      exec: async () => ({ stdout: "#12 検索の改善" }),
      agent: {
        ask: async (prompt) => {
          prompts.push(prompt);
          return '```json\n[{"projectId":"PROJECT","title":"PR #12 をレビュー","reason":"止まっている","prompt":"レビューして"}]\n```';
        },
      },
      logError: () => {},
    };
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // 設定した時刻を過ぎたら1回だけ提案を作り、実行の記録と提案が残ることを検証する
  it("提案の時刻を過ぎたら1日1回提案を作る", async () => {
    const project = await deps.projectStore.create({ name: "reloqui", path: dir });
    const agent = deps.agent;
    deps.agent = { ask: async (prompt, options) => (await agent.ask(prompt, options)).replace("PROJECT", project.id) };

    await runSuggestions(deps, new Date(2026, 10, 27, 9, 30));
    await runSuggestions(deps, new Date(2026, 10, 27, 9, 31));

    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain("#12 検索の改善");
    const run = await deps.runStore.latestByTask(SUGGEST_TASK_ID);
    expect(run).toMatchObject({ status: "succeeded" });
    expect(await deps.suggestionStore.list()).toEqual([
      expect.objectContaining({ runId: run?.id, projectId: project.id, title: "PR #12 をレビュー" }),
    ]);
  });

  // 提案をオフにしているとき、またはプロジェクトがないときは作らないことを検証する
  it("オフのときやプロジェクトがないときは作らない", async () => {
    await runSuggestions(deps, new Date(2026, 10, 27, 9, 30));
    await deps.projectStore.create({ name: "reloqui", path: dir });
    await deps.settingsStore.save({ ...defaultSettings, suggestions: { enabled: false, times: ["09:00"] } });
    await runSuggestions(deps, new Date(2026, 10, 27, 9, 30));

    expect(prompts).toEqual([]);
  });

  // エージェントが失敗したら、失敗として記録してログに出すことを検証する
  it("失敗を記録する", async () => {
    await deps.projectStore.create({ name: "reloqui", path: dir });
    deps.agent = {
      ask: async () => {
        throw new Error("codex が止まった");
      },
    };
    const logs: string[] = [];
    deps.logError = (message) => logs.push(message);

    await runSuggestions(deps, new Date(2026, 10, 27, 9, 30));

    expect(await deps.runStore.latestByTask(SUGGEST_TASK_ID)).toMatchObject({
      status: "failed",
      error: "codex が止まった",
    });
    expect(logs).toHaveLength(1);
  });
});
