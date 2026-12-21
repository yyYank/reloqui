import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JsonProjectStore } from "../projects/projectStore";
import { LiveOutput } from "../runs/liveOutput";
import { JsonRunStore } from "../runs/runStore";
import { RunStops } from "../runs/runStops";
import { runSuggestions, SUGGEST_TASK_ID } from "./runSuggestions";
import { defaultSettings, JsonSettingsStore } from "../settings/settingsStore";
import { JsonSuggestionStore } from "./suggestionStore";
import { JsonTaskStore } from "../schedules/taskStore";

describe("runSuggestions", () => {
  let dir: string;
  let deps: Parameters<typeof runSuggestions>[0];
  let prompts: string[];
  let askedIn: (string | undefined)[];
  let execIn: string[];

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-"));
    prompts = [];
    askedIn = [];
    execIn = [];
    deps = {
      settingsStore: new JsonSettingsStore(join(dir, "settings.json")),
      projectStore: new JsonProjectStore(join(dir, "projects.json")),
      taskStore: new JsonTaskStore(join(dir, "tasks.json")),
      runStore: new JsonRunStore(join(dir, "runs.json")),
      suggestionStore: new JsonSuggestionStore(join(dir, "suggestions.json")),
      exec: async (_command, _args, _input, options) => {
        execIn.push(options.cwd ?? "");
        return { stdout: `#12 検索の改善（${options.cwd}）` };
      },
      agent: {
        ask: async (prompt, options) => {
          prompts.push(prompt);
          askedIn.push(options.cwd);
          return '```json\n[{"projectId":"PROJECT","cwd":"CWD","title":"PR #12 をレビュー","reason":"止まっている","prompt":"レビューして"}]\n```';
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
    const project = await deps.projectStore.create({ name: "reloqui", folders: [{ name: "reloqui", path: dir }] });
    const agent = deps.agent;
    deps.agent = {
      ask: async (prompt, options) =>
        (await agent.ask(prompt, options)).replace("PROJECT", project.id).replace("CWD", dir),
    };

    await runSuggestions(deps, new Date(2026, 10, 27, 9, 30));
    await runSuggestions(deps, new Date(2026, 10, 27, 9, 31));

    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain("#12 検索の改善");
    const run = await deps.runStore.latestByTask(SUGGEST_TASK_ID);
    expect(run).toMatchObject({ status: "succeeded" });
    expect(await deps.suggestionStore.list()).toEqual([
      expect.objectContaining({ runId: run?.id, projectId: project.id, cwd: dir, title: "PR #12 をレビュー" }),
    ]);
  });

  // 待った時間を画面に出せるように、過ぎた時刻のうちいちばん早いものを、予定の時刻として残すことを検証する
  it("提案を作った実行に予定の時刻を残す", async () => {
    await deps.projectStore.create({ name: "reloqui", folders: [{ name: "reloqui", path: dir }] });

    await runSuggestions(deps, new Date(2026, 10, 27, 18, 30));

    const run = await deps.runStore.latestByTask(SUGGEST_TASK_ID);
    expect(run?.scheduledAt).toBe(new Date(2026, 10, 27, 9, 0).toISOString());
  });

  // 提案を作っているあいだも途中の出力を持ち、終わると消すことを検証する。
  // ほかの実行（ollama など）の途中の出力は、外の AI に渡す材料に入れないことも検証する
  it("途中の出力を実行中だけ持ち、材料には入れない", async () => {
    await deps.projectStore.create({ name: "reloqui", folders: [{ name: "reloqui", path: dir }] });
    const liveOutput = new LiveOutput();
    liveOutput.append("ollama-run", "Slack の内容\n");
    let during: string | undefined;
    const agent = deps.agent;
    deps.liveOutput = liveOutput;
    deps.agent = {
      ask: async (prompt, options) => {
        options.onOutput?.(`考えています\n${prompt}\n`);
        during = liveOutput.last((await deps.runStore.latestByTask(SUGGEST_TASK_ID))?.id ?? "")?.line;
        return agent.ask(prompt, options);
      },
    };

    await runSuggestions(deps, new Date(2026, 10, 27, 9, 30));

    expect(during).toBe("考えています");
    expect(liveOutput.last((await deps.runStore.latestByTask(SUGGEST_TASK_ID))?.id ?? "")).toBeUndefined();
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).not.toContain("Slack の内容");
  });

  // 提案を作る実行も途中で止められ、失敗として残って提案は増えないことを検証する
  it("提案を作る実行を止められる", async () => {
    await deps.projectStore.create({ name: "reloqui", folders: [{ name: "reloqui", path: dir }] });
    const runStops = new RunStops();
    deps.runStops = runStops;
    deps.agent = {
      ask: async (_prompt, options) => {
        runStops.stop((await deps.runStore.latestByTask(SUGGEST_TASK_ID))?.id ?? "");
        if (options.signal?.aborted) {
          throw new Error("人が停止しました");
        }
        return "[]";
      },
    };

    await runSuggestions(deps, new Date(2026, 10, 27, 9, 30));

    const run = await deps.runStore.latestByTask(SUGGEST_TASK_ID);
    expect(run).toMatchObject({ status: "failed", error: "人が停止しました" });
    expect(await deps.suggestionStore.list()).toEqual([]);
    expect(runStops.stop(run?.id ?? "")).toBe(false);
  });

  // 提案をオフにしているとき、またはプロジェクトがないときは作らないことを検証する
  it("オフのときやプロジェクトがないときは作らない", async () => {
    await runSuggestions(deps, new Date(2026, 10, 27, 9, 30));
    await deps.projectStore.create({ name: "reloqui", folders: [{ name: "reloqui", path: dir }] });
    await deps.settingsStore.save({ ...defaultSettings, suggestions: { enabled: false, times: ["09:00"] } });
    await runSuggestions(deps, new Date(2026, 10, 27, 9, 30));

    expect(prompts).toEqual([]);
  });

  // 手元のモデルで扱った内容を外の AI に渡さないよう、ollama の実行は失敗しても提案の材料に入れないことを検証する
  it("ollama の実行は提案の材料に入れない", async () => {
    const project = await deps.projectStore.create({ name: "reloqui", folders: [{ name: "reloqui", path: dir }] });
    const codexTask = await deps.taskStore.create({
      title: "PRの確認",
      prompt: "確認して",
      agent: "codex",
      projectId: project.id,
    });
    const ollamaTask = await deps.taskStore.create({
      title: "Slackの確認",
      prompt: "確認して",
      agent: "ollama",
      projectId: project.id,
    });
    const codexRun = await deps.runStore.start(codexTask.id);
    await deps.runStore.fail(codexRun.id, "gh が止まった");
    const ollamaRun = await deps.runStore.start(ollamaTask.id);
    await deps.runStore.fail(ollamaRun.id, "山田さんの電話番号は090-0000-0000");

    await runSuggestions(deps, new Date(2026, 10, 27, 9, 30));

    expect(prompts[0]).toContain("gh が止まった");
    expect(prompts[0]).not.toContain("Slackの確認");
    expect(prompts[0]).not.toContain("090-0000-0000");
  });

  // 削除したタスクの実行は、ollama だったかどうか分からないので提案の材料に入れないことを検証する
  it("削除したタスクの実行は提案の材料に入れない", async () => {
    await deps.projectStore.create({ name: "reloqui", folders: [{ name: "reloqui", path: dir }] });
    const task = await deps.taskStore.create({ title: "Slackの確認", prompt: "確認して", agent: "ollama" });
    const run = await deps.runStore.start(task.id);
    await deps.runStore.fail(run.id, "山田さんの電話番号は090-0000-0000");
    await deps.taskStore.delete(task.id);

    await runSuggestions(deps, new Date(2026, 10, 27, 9, 30));

    expect(prompts[0]).not.toContain("090-0000-0000");
  });

  // フォルダを 2 個持つ Project では、2 個のフォルダそれぞれで git / gh を読み、指示文に両方の状態が入ることを検証する
  it("Project のフォルダごとに状態を読む", async () => {
    const apps = join(dir, "apps");
    const api = join(dir, "api");
    await mkdir(apps);
    await mkdir(api);
    await deps.projectStore.create({
      name: "xxx 開発",
      folders: [
        { name: "apps", path: apps },
        { name: "api", path: api },
      ],
    });

    await runSuggestions(deps, new Date(2026, 10, 27, 9, 30));

    expect([...new Set(execIn)]).toEqual([apps, api]);
    expect(prompts[0]).toContain(`#12 検索の改善（${apps}）`);
    expect(prompts[0]).toContain(`#12 検索の改善（${api}）`);
  });

  // フォルダのない Project でも、属するタスクの作業フォルダと実行の記録（成功を含む）を材料にし、codex はそのフォルダで動くことを検証する
  it("フォルダのない Project はタスクの作業フォルダと実行の記録を材料にする", async () => {
    const project = await deps.projectStore.create({ name: "採用", folders: [] });
    const task = await deps.taskStore.create({
      title: "slack確認",
      prompt: "確認して",
      agent: "codex",
      schedule: "09:00",
      cwd: dir,
      projectId: project.id,
    });
    const run = await deps.runStore.start(task.id);
    await deps.runStore.succeed(run.id, "応募が 3 件届いています\nRELOQUI_STATUS: done");
    const agent = deps.agent;
    deps.agent = {
      ask: async (prompt, options) =>
        (await agent.ask(prompt, options)).replace("PROJECT", project.id).replace("CWD", dir),
    };

    await runSuggestions(deps, new Date(2026, 10, 27, 9, 30));

    expect(execIn).toContain(dir);
    expect(prompts[0]).toContain("slack確認");
    expect(prompts[0]).toContain("応募が 3 件届いています");
    expect(askedIn).toEqual([dir]);
    expect(await deps.suggestionStore.list()).toEqual([expect.objectContaining({ projectId: project.id, cwd: dir })]);
  });

  // 実行の記録は Project ごとに分けて入れ、どの Project にも属さない実行は入れないことを検証する
  it("実行の記録を Project ごとに分けて入れる", async () => {
    const auth = await deps.projectStore.create({ name: "認証基盤", folders: [{ name: "auth", path: dir }] });
    const hiring = await deps.projectStore.create({ name: "採用", folders: [] });
    const failWith = async (title: string, projectId: string | null, error: string) => {
      const task = await deps.taskStore.create({ title, prompt: "p", agent: "codex", projectId });
      const run = await deps.runStore.start(task.id);
      await deps.runStore.fail(run.id, error);
    };
    await failWith("PR の確認", auth.id, "認証のエラー");
    await failWith("slack確認", hiring.id, "採用のエラー");
    await failWith("git pull", null, "未分類のエラー");

    await runSuggestions(deps, new Date(2026, 10, 27, 9, 30));

    const [authPart, hiringPart] = prompts[0].split("## 採用");
    expect(authPart).toContain("認証のエラー");
    expect(authPart).not.toContain("採用のエラー");
    expect(hiringPart).toContain("採用のエラー");
    expect(prompts[0]).not.toContain("未分類のエラー");
  });

  // どの Project にも動かせるフォルダがない（フォルダもタスクの作業フォルダもない）ときは、codex を動かせないので作らないことを検証する
  it("動かせるフォルダがどこにもないときは作らない", async () => {
    await deps.projectStore.create({ name: "採用", folders: [] });

    await runSuggestions(deps, new Date(2026, 10, 27, 9, 30));

    expect(prompts).toEqual([]);
  });

  // エージェントが失敗したら、失敗として記録してログに出すことを検証する
  it("失敗を記録する", async () => {
    await deps.projectStore.create({ name: "reloqui", folders: [{ name: "reloqui", path: dir }] });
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
