import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fakeWorktrees } from "./core/runs/fakeWorktrees";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type AppDeps, createApp as createRawApp } from "./app";
import { continuationPrompt } from "./core/inbox/continuation";
import { withStatusInstruction } from "./core/runs/outcome";
import { JsonProjectStore } from "./core/projects/projectStore";
import { LiveOutput } from "./core/runs/liveOutput";
import { JsonRunStore } from "./core/runs/runStore";
import { RunStops } from "./core/runs/runStops";
import { createAgentRunner } from "./core/runs/runTask";
import { defaultOllamaSettings } from "./core/schedules/ollamaSettings";
import { FileTaskMemoryStore, withMemory } from "./core/schedules/taskMemory";
import { SUGGEST_TASK_ID } from "./core/suggestions/runSuggestions";
import { JsonSettingsStore } from "./core/settings/settingsStore";
import { JsonSuggestionStore } from "./core/suggestions/suggestionStore";
import { JsonTaskStore } from "./core/schedules/taskStore";

// 画面からのリクエストと同じく、同じ origin から送ったことを示すヘッダーを付けて呼ぶ
function createApp(deps: AppDeps) {
  const app = createRawApp(deps);
  return {
    request: (path: string, init: RequestInit = {}) =>
      app.request(path, {
        ...init,
        headers: { "Sec-Fetch-Site": "same-origin", ...(init.headers as Record<string, string>) },
      }),
  };
}

describe("app", () => {
  let dir: string;
  let taskStore: JsonTaskStore;
  let runStore: JsonRunStore;
  let projectStore: JsonProjectStore;
  let settingsStore: JsonSettingsStore;
  let suggestionStore: JsonSuggestionStore;
  let runners: AppDeps["runners"];

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-"));
    taskStore = new JsonTaskStore(join(dir, "tasks.json"));
    runStore = new JsonRunStore(join(dir, "runs.json"));
    projectStore = new JsonProjectStore(join(dir, "projects.json"));
    settingsStore = new JsonSettingsStore(join(dir, "settings.json"));
    suggestionStore = new JsonSuggestionStore(join(dir, "suggestions.json"));
    const agent = async () => "ok";
    const runner = createAgentRunner({ ask: agent });
    runners = { claude: runner, codex: runner, ollama: runner, command: runner };
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // ほかのサイトから送られた書き換えのリクエストは、CSRF として 403 で断ることを検証する
  it("ほかのサイトからの POST を 403 で断る", async () => {
    const app = createRawApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const task = await taskStore.create({ title: "同期", prompt: "同期して" });
    const run = await runStore.start(task.id);
    await runStore.succeed(run.id, "同期しました");

    const res = await app.request(`/api/inbox/${run.id}/archive`, {
      method: "POST",
      headers: { "Sec-Fetch-Site": "cross-site", Origin: "https://evil.example" },
    });

    expect(res.status).toBe(403);
    expect((await runStore.get(run.id))?.archivedAt).toBeUndefined();
  });

  // 別の名前で 127.0.0.1 に向けた DNS rebinding を防ぐため、Host が localhost か 127.0.0.1 でなければ読み取りも 403 で断ることを検証する
  it("Host が localhost でなければ 403 で断る", async () => {
    const app = createRawApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });

    expect((await app.request("http://evil.example/api/inbox")).status).toBe(403);
    expect((await app.request("http://127.0.0.1:13100/api/health")).status).toBe(200);
    expect((await app.request("http://localhost:15174/api/health")).status).toBe(200);
  });

  // 前の回答を 1 件だけ返し、件数でない before は 400、ない実行は 404 で断ることを検証する
  it("GET /api/runs/:id/answers は前の回答を 1 件返す", async () => {
    const task = await taskStore.create({ title: "同期", prompt: "同期して" });
    const run = await runStore.start(task.id);
    const page = { answer: { body: "全文", at: "2026-12-25T03:44:00.000Z" }, hasMore: false };
    const get = vi.fn(async () => page);
    const app = createApp({
      taskStore,
      runStore,
      projectStore,
      settingsStore,
      suggestionStore,
      runners,
      pastAnswers: { get },
    });

    const res = await app.request(`/api/runs/${run.id}/answers?before=1`);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(page);
    expect(get).toHaveBeenCalledWith(expect.objectContaining({ id: run.id }), 1);
    expect((await app.request(`/api/runs/${run.id}/answers?before=0`)).status).toBe(400);
    expect((await app.request(`/api/runs/${run.id}/answers?before=x`)).status).toBe(400);
    expect((await app.request("/api/runs/none/answers?before=1")).status).toBe(404);
  });

  // ヘルスチェックAPIが起動確認用のstatusを返すことを検証する
  it("GET /api/health は status ok を返す", async () => {
    const res = await createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners }).request(
      "/api/health",
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  // 終わった実行がタスク名つき・新しい順で返り、done と申告したものだけ完了、それ以外は要確認になることを検証する
  it("GET /api/inbox は終わった実行を新しい順に返す", async () => {
    const task = await taskStore.create({ title: "朝の棚卸し", prompt: "棚卸しして" });
    const succeeded = await runStore.start(task.id, new Date("2026-11-26T08:00:00.000Z"));
    await runStore.succeed(succeeded.id, "順調です\nRELOQUI_STATUS: done", new Date("2026-11-26T08:02:00.000Z"));
    const unclear = await runStore.start(task.id, new Date("2026-11-25T08:00:00.000Z"));
    await runStore.succeed(unclear.id, "モードを指定してください", new Date("2026-11-25T08:01:00.000Z"));
    const failed = await runStore.start(task.id, new Date("2026-11-27T08:00:00.000Z"));
    await runStore.fail(failed.id, "CLIが異常終了した", new Date("2026-11-27T08:01:00.000Z"));
    await runStore.start(task.id, new Date("2026-11-27T09:00:00.000Z"));

    const res = await createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners }).request(
      "/api/inbox",
    );

    expect(await res.json()).toEqual([
      {
        id: failed.id,
        kind: "run",
        title: "朝の棚卸し",
        status: "needs-review",
        body: "CLIが異常終了した",
        canContinue: true,
        projectId: null,
        startedAt: "2026-11-27T08:00:00.000Z",
        finishedAt: "2026-11-27T08:01:00.000Z",
      },
      {
        id: succeeded.id,
        kind: "run",
        title: "朝の棚卸し",
        status: "done",
        body: "順調です",
        canContinue: true,
        projectId: null,
        startedAt: "2026-11-26T08:00:00.000Z",
        finishedAt: "2026-11-26T08:02:00.000Z",
      },
      {
        id: unclear.id,
        kind: "run",
        title: "朝の棚卸し",
        status: "needs-review",
        body: "モードを指定してください",
        canContinue: true,
        projectId: null,
        startedAt: "2026-11-25T08:00:00.000Z",
        finishedAt: "2026-11-25T08:01:00.000Z",
      },
    ]);
  });

  // 定期実行を登録すると一覧に出て、前回の実行状況と結果（失敗ならエラー）もつくことを検証する
  it("POST /api/schedules で登録した定期実行が GET /api/schedules に出る", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });

    const created = await app.request("/api/schedules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Notion看板の同期",
        prompt: "NotionのタスクとPR・Issueを同期して",
        schedule: "09:00",
        agent: "codex",
        cwd: dir,
      }),
    });
    expect(created.status).toBe(201);
    const task = await created.json();
    await taskStore.create({ title: "手動タスク", prompt: "手動で実行する" });
    const run = await runStore.start(task.id, new Date("2026-11-27T00:00:00.000Z"));
    await runStore.succeed(run.id, "同期しました", new Date("2026-11-27T00:03:00.000Z"));

    const res = await app.request("/api/schedules");

    expect(await res.json()).toEqual([
      {
        id: task.id,
        title: "Notion看板の同期",
        prompt: "NotionのタスクとPR・Issueを同期して",
        schedule: "09:00",
        agent: "codex",
        cwd: dir,
        repeat: { type: "daily" },
        projectId: null,
        lastRun: {
          status: "succeeded",
          outcome: "needs-review",
          startedAt: "2026-11-27T00:00:00.000Z",
          body: "同期しました",
        },
      },
    ]);
  });

  // AI を介さない command ランナーは、許可したコマンドだけなら登録でき、許可していないコマンドやシェルの記号を含む行は 400 で理由つきで断ることを検証する
  it("POST /api/schedules で command ランナーは許可したコマンドだけ登録できる", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const post = (prompt: string) =>
      app.request("/api/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "git pull", prompt, schedule: "09:00", agent: "command", cwd: dir }),
      });

    const created = await post("git fetch\ngit pull");
    const denied = await post("git fetch\nrm -rf logs");
    const injected = await post("git pull; rm -rf ~");

    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ agent: "command" });
    expect(denied.status).toBe(400);
    expect((await denied.json()).error).toContain("2行目");
    expect(injected.status).toBe(400);
    expect(await taskStore.list()).toHaveLength(1);
  });

  // ollama の先に動かすコマンドも、登録するときに許可リストと照らし合わせ、合わなければ 400 で理由つきで断ることを検証する
  it("POST /api/schedules で ollama の先に動かすコマンドは許可したコマンドだけ登録できる", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const post = (readFirst: string) =>
      app.request("/api/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Slack",
          prompt: "要約して",
          schedule: "09:00",
          agent: "ollama",
          cwd: dir,
          ollama: { ...defaultOllamaSettings, readFirst },
        }),
      });

    const created = await post("git fetch");
    const denied = await post("git fetch\nrm -rf logs");

    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ ollama: { readFirst: "git fetch" } });
    expect(denied.status).toBe(400);
    expect((await denied.json()).error).toContain("2行目");
    expect(await taskStore.list()).toHaveLength(1);
  });

  // AI のランナーでは環境変数を保存し、秘密情報らしい名前は 400 で理由つきで断り、command では環境変数を持たないことを検証する
  it("POST /api/schedules で環境変数を登録できる", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const post = (agent: string, variables: unknown) =>
      app.request("/api/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "同期", prompt: "git pull", schedule: "09:00", agent, cwd: dir, variables }),
      });

    const created = await post("claude", { LANG: "ja_JP.UTF-8" });
    const secret = await post("codex", { GH_TOKEN: "x" });
    const command = await post("command", { LANG: "C" });

    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ variables: { LANG: "ja_JP.UTF-8" } });
    expect(secret.status).toBe(400);
    expect((await secret.json()).error).toContain("TOKEN・SECRET・KEY");
    expect(command.status).toBe(201);
    expect(await command.json()).not.toHaveProperty("variables");
    expect(await taskStore.list()).toHaveLength(2);
  });

  // claude では許可するツールを保存し、- 始まりは 400 で断り、claude 以外では持たないことを検証する
  it("POST /api/schedules で claude の許可するツールを登録できる", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const post = (agent: string, allowedTools: unknown) =>
      app.request("/api/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "起票", prompt: "起票して", schedule: "09:00", agent, cwd: dir, allowedTools }),
      });

    const created = await post("claude", ["Bash(gh issue create:*)"]);
    const option = await post("claude", ["--dangerously-skip-permissions"]);
    // Bash( で囲まない値は、claude が指示文と取り違えて起動に失敗するので断る
    const bare = await post("claude", ["gh label create:*"]);
    const codex = await post("codex", ["Bash(gh issue create:*)"]);

    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ allowedTools: ["Bash(gh issue create:*)"] });
    expect(option.status).toBe(400);
    expect(bare.status).toBe(400);
    expect(codex.status).toBe(201);
    expect(await codex.json()).not.toHaveProperty("allowedTools");
  });

  // 手元の ollama で動かす ollama ランナーを選んで登録できることを検証する
  it("POST /api/schedules で ollama ランナーを登録できる", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });

    const created = await app.request("/api/schedules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Slack", prompt: "Slackを確認して", schedule: "09:00", agent: "ollama", cwd: dir }),
    });

    expect(created.status).toBe(201);
    expect(await taskStore.list()).toMatchObject([{ agent: "ollama" }]);
  });

  // ollama の設定を省くと既定値で保存し、一覧に設定を出すことを検証する
  it("POST /api/schedules で ollama の設定を省くと既定値で保存し一覧に出す", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const post = (body: Record<string, unknown>) =>
      app.request("/api/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Slack", prompt: "確認して", schedule: "09:00", cwd: dir, ...body }),
      });

    expect((await post({ agent: "ollama" })).status).toBe(201);
    expect((await post({ agent: "codex", ollama: { model: "x" } })).status).toBe(201);

    const res = await app.request("/api/schedules");
    const [ollama, codex] = await res.json();
    expect(ollama.ollama).toEqual({
      model: "gpt-oss:20b",
      baseUrl: "http://127.0.0.1:11434",
      mcpServers: [{ name: "notion", url: "https://mcp.notion.com/mcp", enabledTools: ["notion-create-pages"] }],
      blockOutbound: true,
    });
    expect(codex).not.toHaveProperty("ollama");
  });

  // 個人情報が外へ出ないよう、手元以外を指す ollama の接続先は 400 で断ることを検証する
  it("POST /api/schedules は手元以外の ollama の接続先を 400 にする", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });

    const res = await app.request("/api/schedules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Slack",
        prompt: "確認して",
        schedule: "09:00",
        agent: "ollama",
        cwd: dir,
        ollama: { model: "gpt-oss:20b", baseUrl: "https://ollama.com", mcpServers: [], blockOutbound: true },
      }),
    });

    expect(res.status).toBe(400);
    expect(await taskStore.list()).toEqual([]);
  });

  // 時刻やエージェントが正しくない登録は 400 で断ることを検証する
  it("POST /api/schedules は不正な入力を 400 にする", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const post = (body: unknown) =>
      app.request("/api/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    expect((await post({ title: "a", prompt: "b", schedule: "25:00", agent: "codex" })).status).toBe(400);
    expect((await post({ title: "a", prompt: "b", schedule: "9:00", agent: "codex" })).status).toBe(400);
    expect((await post({ title: "a", prompt: "b", schedule: "09:00", agent: "gpt" })).status).toBe(400);
    expect((await post({ title: "", prompt: "b", schedule: "09:00", agent: "codex", cwd: dir })).status).toBe(400);
    expect((await post({ title: "a", prompt: "b", schedule: "09:00", agent: "codex" })).status).toBe(400);
    expect(
      (await post({ title: "a", prompt: "b", schedule: "09:00", agent: "codex", cwd: join(dir, "missing") })).status,
    ).toBe(400);
    expect(await taskStore.list()).toEqual([]);
  });

  // 登録済みの定期実行を PUT で更新できることを検証する
  it("PUT /api/schedules/:id で定期実行を更新する", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const task = await taskStore.create({ title: "同期", prompt: "同期して", schedule: "09:00", agent: "codex" });
    const body = { title: "Notion看板の同期", prompt: "看板を同期して", schedule: "10:30", agent: "claude", cwd: dir };

    const res = await app.request(`/api/schedules/${task.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    expect(res.status).toBe(200);
    expect(await taskStore.get(task.id)).toEqual({ id: task.id, ...body, repeat: { type: "daily" }, projectId: null });
  });

  // 不正な入力や存在しない定期実行の更新は断ることを検証する
  it("PUT /api/schedules/:id は不正な入力を 400、存在しないIDを 404 にする", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const task = await taskStore.create({ title: "同期", prompt: "同期して", schedule: "09:00", agent: "codex" });
    const put = (id: string, body: unknown) =>
      app.request(`/api/schedules/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    expect((await put(task.id, { title: "a", prompt: "b", schedule: "25:00", agent: "codex" })).status).toBe(400);
    expect(
      (await put("missing", { title: "a", prompt: "b", schedule: "09:00", agent: "codex", cwd: dir })).status,
    ).toBe(404);
    expect(await taskStore.get(task.id)).toEqual(task);
  });

  // 定期実行を削除しても、過去の実行結果は Inbox に残ることを検証する
  it("DELETE /api/schedules/:id で定期実行を削除し、実行結果は残す", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const task = await taskStore.create({ title: "同期", prompt: "同期して", schedule: "09:00", agent: "codex" });
    const run = await runStore.start(task.id);
    await runStore.succeed(run.id, "同期しました");

    const res = await app.request(`/api/schedules/${task.id}`, { method: "DELETE" });

    expect(res.status).toBe(204);
    expect(await taskStore.list()).toEqual([]);
    expect(await runStore.get(run.id)).toMatchObject({ status: "succeeded" });
    expect((await app.request(`/api/schedules/${task.id}`, { method: "DELETE" })).status).toBe(404);
  });

  // 今すぐ実行を頼むとすぐ 202 が返り、タスクのエージェントで実行した結果が記録されることを検証する
  it("POST /api/schedules/:id/run で今すぐ実行する", async () => {
    const prompts: string[] = [];
    runners.codex = createAgentRunner({
      ask: async (prompt) => {
        prompts.push(prompt);
        return "同期しました";
      },
    });
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const task = await taskStore.create({ title: "同期", prompt: "同期して", schedule: "09:00", agent: "codex" });

    const res = await app.request(`/api/schedules/${task.id}/run`, { method: "POST" });

    expect(res.status).toBe(202);
    await vi.waitFor(async () => {
      expect(await runStore.latestByTask(task.id)).toMatchObject({ status: "succeeded", output: "同期しました" });
    });
    expect(prompts).toEqual([withStatusInstruction("同期して")]);
  });

  // 今すぐ実行したものを止めると合図が届いて失敗で終わること、終わった実行は 409、存在しない ID は 404 になることを検証する
  it("POST /api/runs/:id/stop で実行中のものを止める", async () => {
    const agent = (_prompt: string, options: { signal?: AbortSignal }) =>
      new Promise<string>((_, reject) => {
        options.signal?.addEventListener("abort", () => reject(new Error("人が停止しました")));
      });
    const runner = createAgentRunner({ ask: agent });
    const app = createApp({
      taskStore,
      runStore,
      projectStore,
      settingsStore,
      suggestionStore,
      runStops: new RunStops(),
      runners: { claude: runner, codex: runner, ollama: runner, command: runner },
    });
    const task = await taskStore.create({ title: "同期", prompt: "同期して", schedule: "09:00" });
    const stop = (id: string) => app.request(`/api/runs/${id}/stop`, { method: "POST" });
    vi.spyOn(console, "error").mockImplementation(() => {});

    await app.request(`/api/schedules/${task.id}/run`, { method: "POST" });
    const run = await vi.waitFor(async () => {
      const latest = await runStore.latestByTask(task.id);
      expect(latest?.status).toBe("running");
      return latest;
    });
    expect((await stop(run?.id ?? "")).status).toBe(202);
    await vi.waitFor(async () =>
      expect(await runStore.latestByTask(task.id)).toMatchObject({ status: "failed", error: "人が停止しました" }),
    );

    expect((await stop(run?.id ?? "")).status).toBe(409);
    expect((await stop("missing")).status).toBe(404);
  });

  // 停止すると一覧に停止中と出て、再開すると消えること、存在しない ID は 404 になることを検証する
  it("POST /api/schedules/:id/pause で停止し、resume で再開する", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const task = await taskStore.create({ title: "同期", prompt: "同期して", schedule: "09:00" });
    const post = (id: string, action: string) => app.request(`/api/schedules/${id}/${action}`, { method: "POST" });
    const listed = async () => (await (await app.request("/api/schedules")).json())[0];

    expect((await post(task.id, "pause")).status).toBe(200);
    expect((await listed()).paused).toBe(true);

    expect((await post(task.id, "resume")).status).toBe(200);
    expect((await listed()).paused).toBeUndefined();

    expect((await post("missing", "pause")).status).toBe(404);
    expect((await post("missing", "resume")).status).toBe(404);
  });

  // 存在しない定期実行は今すぐ実行できないことを検証する
  it("POST /api/schedules/:id/run は存在しないIDを 404 にする", async () => {
    const res = await createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners }).request(
      "/api/schedules/missing/run",
      {
        method: "POST",
      },
    );

    expect(res.status).toBe(404);
  });

  // 手動実行を登録すると、時刻を持たずに Manual の一覧に出て、Schedules の一覧と自動の実行の対象には入らないことを検証する
  it("POST /api/manual で登録した手動実行が GET /api/manual にだけ出る", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });

    const created = await app.request("/api/manual", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "PR のコンフリクト解消",
        prompt: "#12 のコンフリクトを解消して",
        agent: "codex",
        cwd: dir,
      }),
    });
    expect(created.status).toBe(201);
    const task = await created.json();
    await taskStore.create({ title: "提案から動かしたタスク", prompt: "動かす" });
    const run = await runStore.start(task.id, new Date("2026-12-25T00:00:00.000Z"));
    await runStore.fail(run.id, "CLIが異常終了した", new Date("2026-12-25T00:01:00.000Z"));

    expect(await (await app.request("/api/manual")).json()).toEqual([
      {
        id: task.id,
        title: "PR のコンフリクト解消",
        prompt: "#12 のコンフリクトを解消して",
        agent: "codex",
        cwd: dir,
        projectId: null,
        manual: true,
        lastRun: { status: "failed", startedAt: "2026-12-25T00:00:00.000Z", body: "CLIが異常終了した" },
      },
    ]);
    expect(await (await app.request("/api/schedules")).json()).toEqual([]);
  });

  // 名前や作業フォルダが足りない手動実行は、理由つきの 400 で断ることを検証する
  it("POST /api/manual は足りない項目があれば 400 にする", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });

    const res = await app.request("/api/manual", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "", prompt: "解消して", agent: "codex", cwd: dir }),
    });

    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("名前");
    expect(await taskStore.list()).toEqual([]);
  });

  // 手動実行は更新・削除・実行ができ、定期実行の ID は手動実行として扱わず 404 にすることを検証する
  it("PUT・DELETE・POST run の /api/manual/:id は手動実行だけを扱う", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const manual = await taskStore.create({
      title: "指摘の対応",
      prompt: "対応して",
      agent: "codex",
      cwd: dir,
      manual: true,
    });
    const scheduled = await taskStore.create({ title: "朝の同期", prompt: "同期して", schedule: "09:00", cwd: dir });
    const body = JSON.stringify({ title: "指摘の対応（直し）", prompt: "対応して", agent: "codex", cwd: dir });
    const put = (id: string) =>
      app.request(`/api/manual/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body });

    expect((await put(manual.id)).status).toBe(200);
    expect((await taskStore.get(manual.id))?.title).toBe("指摘の対応（直し）");
    expect((await put(scheduled.id)).status).toBe(404);

    expect((await app.request(`/api/manual/${manual.id}/run`, { method: "POST" })).status).toBe(202);
    await vi.waitFor(async () => expect(await runStore.latestByTask(manual.id)).toBeDefined());
    expect((await app.request(`/api/manual/${scheduled.id}/run`, { method: "POST" })).status).toBe(404);

    expect((await app.request(`/api/manual/${scheduled.id}`, { method: "DELETE" })).status).toBe(404);
    expect((await app.request(`/api/manual/${manual.id}`, { method: "DELETE" })).status).toBe(204);
    expect((await taskStore.list()).map((task) => task.id)).toEqual([scheduled.id]);
  });

  // アーカイブした項目は Inbox から消え、実行の記録は残ることを検証する
  it("POST /api/inbox/:id/archive でInboxから外す", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const task = await taskStore.create({ title: "同期", prompt: "同期して" });
    const run = await runStore.start(task.id);
    await runStore.succeed(run.id, "同期しました");

    const res = await app.request(`/api/inbox/${run.id}/archive`, { method: "POST" });

    expect(res.status).toBe(204);
    expect(await (await app.request("/api/inbox")).json()).toEqual([]);
    expect(await runStore.get(run.id)).toMatchObject({ output: "同期しました", archivedAt: expect.any(String) });
    expect((await app.request("/api/inbox/missing/archive", { method: "POST" })).status).toBe(404);
  });

  // アーカイブを取り消すと Inbox に戻り、存在しない実行は 404 になることを検証する
  it("POST /api/inbox/:id/unarchive でアーカイブを取り消す", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const task = await taskStore.create({ title: "同期", prompt: "同期して" });
    const run = await runStore.start(task.id);
    await runStore.succeed(run.id, "同期しました");
    await runStore.archive(run.id);

    const res = await app.request(`/api/inbox/${run.id}/unarchive`, { method: "POST" });

    expect(res.status).toBe(204);
    expect(await (await app.request("/api/inbox")).json()).toEqual([expect.objectContaining({ id: run.id })]);
    expect((await runStore.get(run.id))?.archivedAt).toBeUndefined();
    expect((await app.request("/api/inbox/missing/unarchive", { method: "POST" })).status).toBe(404);
  });

  // 前回の結果と追加の指示を添えて同じタスクをもう一度実行し、結果が同じタスクの実行として残ることを検証する
  it("POST /api/inbox/:id/continue で続きを実行する", async () => {
    const prompts: string[] = [];
    runners.codex = createAgentRunner({
      ask: async (prompt) => {
        prompts.push(prompt);
        return "変更しました\nRELOQUI_STATUS: done";
      },
    });
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const task = await taskStore.create({ title: "同期", prompt: "同期して", agent: "codex" });
    const previous = await runStore.start(task.id, new Date("2026-11-27T00:00:00.000Z"));
    await runStore.succeed(previous.id, "モードを指定してください\nRELOQUI_STATUS: needs-review");

    const res = await app.request(`/api/inbox/${previous.id}/continue`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ instruction: "edit モードで進めて" }),
    });

    expect(res.status).toBe(202);
    await vi.waitFor(async () => {
      expect(await runStore.latestByTask(task.id)).toMatchObject({
        status: "succeeded",
        output: expect.stringContaining("変更しました"),
      });
    });
    expect(prompts).toEqual([
      withStatusInstruction(continuationPrompt("同期して", "モードを指定してください", "edit モードで進めて")),
    ]);
    expect((await app.request("/api/inbox/missing/continue", { method: "POST" })).status).toBe(404);
  });

  // コマンドの実行は Inbox で続きを頼めないと示し、続きの実行を頼まれても 400 で断ることを検証する
  it("コマンドの実行は続きを頼めない", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const task = await taskStore.create({ title: "git pull", prompt: "git pull", agent: "command" });
    const run = await runStore.start(task.id);
    await runStore.succeed(run.id, "Already up to date.", new Date(), "done");

    const inbox = await (await app.request("/api/inbox")).json();
    const res = await app.request(`/api/inbox/${run.id}/continue`, { method: "POST" });

    expect(inbox).toEqual([expect.objectContaining({ id: run.id, status: "done", canContinue: false })]);
    expect(res.status).toBe(400);
  });

  // アーカイブ済みや実行中も含め、すべての実行が開始の新しい順に状態つきで返ることを検証する
  it("GET /api/history はすべての実行を新しい順に返す", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const task = await taskStore.create({ title: "同期", prompt: "同期して" });
    const done = await runStore.start(task.id, new Date("2026-11-25T08:00:00.000Z"));
    await runStore.succeed(done.id, "同期しました\nRELOQUI_STATUS: done", new Date("2026-11-25T08:02:00.000Z"));
    await runStore.archive(done.id);
    const failed = await runStore.start(task.id, new Date("2026-11-26T08:00:00.000Z"));
    await runStore.fail(failed.id, "タイムアウトしました（30分）", new Date("2026-11-26T08:30:00.000Z"));
    const running = await runStore.start(task.id, new Date("2026-11-27T08:00:00.000Z"));

    const res = await app.request("/api/history");

    expect(await res.json()).toEqual([
      {
        id: running.id,
        title: "同期",
        state: "running",
        archived: false,
        body: "",
        projectId: null,
        startedAt: "2026-11-27T08:00:00.000Z",
      },
      {
        id: failed.id,
        title: "同期",
        state: "failed",
        archived: false,
        body: "タイムアウトしました（30分）",
        projectId: null,
        startedAt: "2026-11-26T08:00:00.000Z",
        finishedAt: "2026-11-26T08:30:00.000Z",
      },
      {
        id: done.id,
        title: "同期",
        state: "done",
        archived: true,
        body: "同期しました",
        projectId: null,
        startedAt: "2026-11-25T08:00:00.000Z",
        finishedAt: "2026-11-25T08:02:00.000Z",
      },
    ]);
  });

  // 平日・毎週・毎月の繰り返しを登録でき、正しくない繰り返しは 400 になることを検証する
  it("POST /api/schedules で繰り返しを指定できる", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const post = (repeat: unknown) =>
      app.request("/api/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "週次",
          prompt: "振り返り",
          schedule: "18:00",
          agent: "codex",
          cwd: dir,
          repeat,
        }),
      });

    expect((await post({ type: "weekdays" })).status).toBe(201);
    expect((await post({ type: "weekly", weekday: 5 })).status).toBe(201);
    expect((await post({ type: "monthly", day: 31 })).status).toBe(201);
    expect((await post({ type: "weekly", weekday: 7 })).status).toBe(400);
    expect((await post({ type: "monthly", day: 0 })).status).toBe(400);
    expect((await post({ type: "yearly" })).status).toBe(400);

    const schedules = await (await app.request("/api/schedules")).json();
    expect(schedules.map((entry: { repeat: unknown }) => entry.repeat)).toEqual([
      { type: "weekdays" },
      { type: "weekly", weekday: 5 },
      { type: "monthly", day: 31 },
    ]);
  });

  // プロジェクトを名前とフォルダ（0 個以上）で登録でき、一覧にフォルダと属する定期実行の数が出ることを検証する
  it("POST /api/projects で登録したプロジェクトが GET /api/projects に出る", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const apps = join(dir, "apps");
    const api = join(dir, "api");
    await mkdir(apps);
    await mkdir(api);
    const post = (body: unknown) =>
      app.request("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    const hiring = await post({ name: "採用", folders: [] });
    expect(hiring.status).toBe(201);
    const dev = await post({
      name: "xxx 開発",
      folders: [
        { name: "apps", path: apps },
        { name: "api", path: api },
      ],
    });
    expect(dev.status).toBe(201);
    const devProject = await dev.json();
    await taskStore.create({ title: "PR", prompt: "p", schedule: "09:00", cwd: apps, projectId: devProject.id });

    expect(await (await app.request("/api/projects")).json()).toEqual([
      { id: (await hiring.json()).id, name: "採用", folders: [], scheduleCount: 0 },
      {
        id: devProject.id,
        name: "xxx 開発",
        folders: [
          { name: "apps", path: apps },
          { name: "api", path: api },
        ],
        scheduleCount: 1,
      },
    ]);
  });

  // 名前が空、フォルダの形が正しくない、実在しないフォルダを含む登録は 400 で断り、何も保存しないことを検証する
  it("POST /api/projects は不正な入力を 400 にする", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const post = (body: unknown) =>
      app.request("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    expect((await post({ name: "", folders: [] })).status).toBe(400);
    expect((await post({ name: "a" })).status).toBe(400);
    expect((await post({ name: "a", folders: [{ name: "x", path: "" }] })).status).toBe(400);
    expect(
      (
        await post({
          name: "a",
          folders: [
            { name: "ok", path: dir },
            { name: "missing", path: join(dir, "missing") },
          ],
        })
      ).status,
    ).toBe(400);
    expect(await projectStore.list()).toEqual([]);
  });

  // プロジェクトを更新・削除でき、実在しないフォルダの更新は断り、存在しないIDは 404 になることを検証する
  it("PUT・DELETE /api/projects/:id でプロジェクトを更新・削除する", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const project = await projectStore.create({ name: "reloqui", folders: [{ name: "reloqui", path: dir }] });
    const put = (id: string, body: unknown) =>
      app.request(`/api/projects/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    expect((await put(project.id, { name: "reloqui本体", folders: [] })).status).toBe(200);
    expect(await projectStore.list()).toEqual([{ id: project.id, name: "reloqui本体", folders: [] }]);
    expect((await put(project.id, { name: "x", folders: [{ name: "m", path: join(dir, "missing") }] })).status).toBe(
      400,
    );
    expect(await projectStore.list()).toEqual([{ id: project.id, name: "reloqui本体", folders: [] }]);
    expect((await put("missing", { name: "a", folders: [] })).status).toBe(404);

    expect((await app.request(`/api/projects/${project.id}`, { method: "DELETE" })).status).toBe(204);
    expect(await projectStore.list()).toEqual([]);
    expect((await app.request(`/api/projects/${project.id}`, { method: "DELETE" })).status).toBe(404);
  });

  // フォルダのパスを変えても、そのパスを使っていた定期実行の作業フォルダは書き換えないことを検証する
  it("PUT /api/projects/:id でフォルダを変えても定期実行の作業フォルダは変えない", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const moved = join(dir, "moved");
    await mkdir(moved);
    const project = await projectStore.create({ name: "reloqui", folders: [{ name: "reloqui", path: dir }] });
    const task = await taskStore.create({
      title: "同期",
      prompt: "p",
      schedule: "09:00",
      cwd: dir,
      projectId: project.id,
    });

    const res = await app.request(`/api/projects/${project.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "reloqui", folders: [{ name: "reloqui", path: moved }] }),
    });

    expect(res.status).toBe(200);
    expect(await taskStore.get(task.id)).toMatchObject({ cwd: dir, projectId: project.id });
  });

  // 定期実行に属する Project を付けて登録でき、付けなければ未分類、登録のない Project は 400 で何も保存しないことを検証する
  it("POST /api/schedules で属する Project を指定できる", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const project = await projectStore.create({ name: "認証基盤", folders: [] });
    const post = (body: Record<string, unknown>) =>
      app.request("/api/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "PR の確認",
          prompt: "PR を確認して",
          schedule: "09:00",
          agent: "codex",
          cwd: dir,
          ...body,
        }),
      });

    const inProject = await (await post({ projectId: project.id })).json();
    const unclassified = await (await post({})).json();
    expect((await post({ projectId: "missing" })).status).toBe(400);

    const schedules = await (await app.request("/api/schedules")).json();
    expect(schedules.map((s: { id: string; projectId: unknown }) => [s.id, s.projectId])).toEqual([
      [inProject.id, project.id],
      [unclassified.id, null],
    ]);
  });

  // PUT で属する Project を変えられ、登録のない Project は 400 で何も変えないことを検証する
  it("PUT /api/schedules/:id で属する Project を変える", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const project = await projectStore.create({ name: "採用", folders: [] });
    const task = await taskStore.create({
      title: "slack確認",
      prompt: "確認して",
      schedule: "09:00",
      agent: "codex",
      cwd: dir,
      projectId: null,
    });
    const put = (projectId: string) =>
      app.request(`/api/schedules/${task.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "slack確認",
          prompt: "確認して",
          schedule: "09:00",
          agent: "codex",
          cwd: dir,
          projectId,
        }),
      });

    expect((await put("missing")).status).toBe(400);
    expect((await taskStore.get(task.id))?.projectId).toBeNull();
    expect((await put(project.id)).status).toBe(200);
    expect((await taskStore.get(task.id))?.projectId).toBe(project.id);
  });

  // Project を持たせる前に登録したタスクは、作業フォルダが Project のフォルダと同じならその Project に属するものとして返し、未分類として保存したものは未分類のまま返すことを検証する
  it("GET /api/schedules は古いタスクの Project を作業フォルダから決める", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const project = await projectStore.create({ name: "xxx 開発", folders: [{ name: "apps", path: dir }] });
    const legacy = await taskStore.create({ title: "古い", prompt: "p", schedule: "09:00", cwd: dir });
    const elsewhere = await taskStore.create({ title: "別の場所", prompt: "p", schedule: "09:00", cwd: "/elsewhere" });
    const unclassified = await taskStore.create({
      title: "未分類",
      prompt: "p",
      schedule: "09:00",
      cwd: dir,
      projectId: null,
    });

    const schedules = await (await app.request("/api/schedules")).json();

    expect(schedules.map((s: { id: string; projectId: unknown }) => [s.id, s.projectId])).toEqual([
      [legacy.id, project.id],
      [elsewhere.id, null],
      [unclassified.id, null],
    ]);
  });

  // Project の一覧の定期実行の数は、作業フォルダではなく属する Project で数えることを検証する
  it("GET /api/projects の定期実行の数を属する Project で数える", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const project = await projectStore.create({ name: "reloqui", folders: [{ name: "reloqui", path: dir }] });
    await taskStore.create({
      title: "別の場所",
      prompt: "p",
      schedule: "09:00",
      cwd: "/elsewhere",
      projectId: project.id,
    });
    await taskStore.create({
      title: "別の場所2",
      prompt: "p",
      schedule: "09:00",
      cwd: "/elsewhere2",
      projectId: project.id,
    });
    await taskStore.create({ title: "未分類", prompt: "p", schedule: "09:00", cwd: dir, projectId: null });

    expect(await (await app.request("/api/projects")).json()).toEqual([
      { id: project.id, name: "reloqui", folders: [{ name: "reloqui", path: dir }], scheduleCount: 2 },
    ]);
  });

  // Project を削除すると、属していたタスク（古いタスクも含む）は消えずに未分類になり、過去の実行結果も残ることを検証する
  it("DELETE /api/projects/:id で属していたタスクを未分類に戻す", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const project = await projectStore.create({ name: "reloqui", folders: [{ name: "reloqui", path: dir }] });
    const other = await projectStore.create({ name: "採用", folders: [] });
    const assigned = await taskStore.create({
      title: "所属",
      prompt: "p",
      schedule: "09:00",
      cwd: "/x",
      projectId: project.id,
    });
    const legacy = await taskStore.create({ title: "古い", prompt: "p", schedule: "09:00", cwd: dir });
    const others = await taskStore.create({
      title: "別",
      prompt: "p",
      schedule: "09:00",
      cwd: dir,
      projectId: other.id,
    });
    const run = await runStore.start(assigned.id);
    await runStore.succeed(run.id, "ok");

    expect((await app.request(`/api/projects/${project.id}`, { method: "DELETE" })).status).toBe(204);

    expect((await taskStore.get(assigned.id))?.projectId).toBeNull();
    expect((await taskStore.get(legacy.id))?.projectId).toBeNull();
    expect((await taskStore.get(others.id))?.projectId).toBe(other.id);
    expect(await runStore.get(run.id)).toMatchObject({ taskId: assigned.id, status: "succeeded" });
  });

  // 提案の「進める」で作る一回きりのタスクは、提案と同じ Project に属することを検証する
  it("POST /api/suggestions/:id/accept で作るタスクは提案の Project に属する", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const project = await projectStore.create({ name: "reloqui", folders: [{ name: "reloqui", path: dir }] });
    const [suggestion] = await suggestionStore.addMany(
      [{ projectId: project.id, title: "PR #12 をレビュー", reason: "止まっている", prompt: "PR #12 をレビューして" }],
      "run-0",
    );

    expect((await app.request(`/api/suggestions/${suggestion.id}/accept`, { method: "POST" })).status).toBe(202);

    const accepted = await suggestionStore.get(suggestion.id);
    expect((await taskStore.get(accepted?.acceptedTaskId ?? ""))?.projectId).toBe(project.id);
    await vi.waitFor(async () => {
      expect(await runStore.latestByTask(accepted?.acceptedTaskId ?? "")).toMatchObject({ status: "succeeded" });
    });
  });

  // 進行中の様子を画面に出すための、実行中の実行・今日終わった実行・打ち切りまでの分が返ることを検証する
  it("GET /api/activity は実行中の実行と今日終わった実行を返す", async () => {
    const task = await taskStore.create({ title: "棚卸し", prompt: "p", agent: "codex" });
    const run = await runStore.start(task.id);

    const res = await createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners }).request(
      "/api/activity",
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      planned: [],
      queued: [],
      running: [
        { id: run.id, taskId: task.id, title: "棚卸し", projectId: null, agent: "codex", startedAt: run.startedAt },
      ],
      today: [],
      timeoutMinutes: 60,
    });
  });

  // 切り替えで選んだ Project は、一度も選んでいなければ「すべて」で、選んだものはサーバーに保存されて読み直せることを検証する
  it("GET・PUT /api/settings/selected-project で選んだ Project を保存する", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const project = await projectStore.create({ name: "認証基盤", folders: [] });
    const put = (body: unknown) =>
      app.request("/api/settings/selected-project", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    const get = async () => (await app.request("/api/settings/selected-project")).json();

    expect(await get()).toEqual({ selectedProject: "all" });
    expect((await put({ selectedProject: project.id })).status).toBe(200);
    expect(await get()).toEqual({ selectedProject: project.id });
    expect((await new JsonSettingsStore(join(dir, "settings.json")).get()).selectedProject).toBe(project.id);
    expect((await put({ selectedProject: "unclassified" })).status).toBe(200);
    expect(await get()).toEqual({ selectedProject: "unclassified" });
    expect((await put({ selectedProject: "all" })).status).toBe(200);
    expect(await get()).toEqual({ selectedProject: "all" });
  });

  // 登録のない Project や正しくない値は 400 で断り、選んでいるものを変えないことを検証する
  it("PUT /api/settings/selected-project は不正な値を 400 にする", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const put = (body: unknown) =>
      app.request("/api/settings/selected-project", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    expect((await put({ selectedProject: "unclassified" })).status).toBe(200);
    expect((await put({ selectedProject: "missing" })).status).toBe(400);
    expect((await put({ selectedProject: 1 })).status).toBe(400);
    expect((await put({})).status).toBe(400);
    expect((await settingsStore.get()).selectedProject).toBe("unclassified");
  });

  // 選んでいた Project が削除されたら、「すべて」を選んでいるものとして返すことを検証する
  it("選んでいた Project を削除すると、すべてに戻る", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const project = await projectStore.create({ name: "採用", folders: [] });
    await app.request("/api/settings/selected-project", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ selectedProject: project.id }),
    });

    await app.request(`/api/projects/${project.id}`, { method: "DELETE" });

    expect(await (await app.request("/api/settings/selected-project")).json()).toEqual({ selectedProject: "all" });
  });

  // Settings 画面で提案や許可するコマンドを保存しても、選んでいる Project は変わらないことを検証する
  it("PUT /api/settings は選んでいる Project を保つ", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    await app.request("/api/settings/selected-project", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ selectedProject: "unclassified" }),
    });

    const res = await app.request("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ suggestions: { enabled: false, times: ["09:00"] } }),
    });

    expect(res.status).toBe(200);
    expect((await settingsStore.get()).selectedProject).toBe("unclassified");
  });

  // 「今すぐ実行」は予定の時刻に動いたものではないので、予定の時刻を残さないことを検証する
  it("POST /api/schedules/:id/run の実行には予定の時刻を残さない", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const task = await taskStore.create({ title: "棚卸し", prompt: "p", schedule: "00:00", agent: "codex" });

    await app.request(`/api/schedules/${task.id}/run`, { method: "POST" });

    await vi.waitFor(async () => expect((await runStore.latestByTask(task.id))?.status).toBe("succeeded"));
    expect(await runStore.latestByTask(task.id)).not.toHaveProperty("scheduledAt");
  });

  // 「今すぐ実行」した実行の途中の出力が、動いているあいだだけ /api/activity に出ることを検証する
  it("GET /api/activity に途中の出力が出て、終わると消える", async () => {
    let finish = () => {};
    runners.codex = createAgentRunner({
      ask: async (_prompt, options) => {
        options.onOutput?.("PR を読んでいます\n");
        await new Promise<void>((resolve) => {
          finish = resolve;
        });
        return "ok";
      },
    });
    const liveOutput = new LiveOutput();
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners, liveOutput });
    const task = await taskStore.create({ title: "棚卸し", prompt: "p", agent: "codex" });
    const activity = async () => (await app.request("/api/activity")).json();

    await app.request(`/api/schedules/${task.id}/run`, { method: "POST" });

    await vi.waitFor(async () => expect((await activity()).running[0]?.lastOutput?.line).toBe("PR を読んでいます"));
    finish();
    await vi.waitFor(async () =>
      expect(await activity()).toMatchObject({ running: [], today: [{ state: "needs-review" }] }),
    );
    expect(JSON.stringify(await activity())).not.toContain("PR を読んでいます");
  });

  // Visualize の切り替えは、一度も選んでいなければオフで、選んだ状態がサーバーに保存され、Settings 画面の保存でも消えないことを検証する
  it("GET・PUT /api/settings/visualize で切り替えの状態を保存する", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const put = (path: string, body: unknown) =>
      app.request(path, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    const get = async () => (await app.request("/api/settings/visualize")).json();

    expect(await get()).toEqual({ visualize: false });
    expect((await put("/api/settings/visualize", { visualize: true })).status).toBe(200);
    expect(await get()).toEqual({ visualize: true });
    expect((await put("/api/settings", { suggestions: { enabled: false, times: ["09:00"] } })).status).toBe(200);
    expect((await put("/api/settings/selected-project", { selectedProject: "unclassified" })).status).toBe(200);
    expect(await get()).toEqual({ visualize: true });
    expect((await put("/api/settings/visualize", { visualize: "on" })).status).toBe(400);
    expect((await put("/api/settings/visualize", {})).status).toBe(400);
    expect((await new JsonSettingsStore(join(dir, "settings.json")).get()).visualize).toBe(true);
  });

  // Inbox の各項目に属する Project が付き、実行結果はタスクの Project、削除されたタスクと提案を作った実行は未分類、提案はその Project（削除済みなら未分類）になることを検証する
  it("GET /api/inbox の各項目に属する Project が付く", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const auth = await projectStore.create({ name: "認証基盤", folders: [{ name: "auth", path: dir }] });
    const hiring = await projectStore.create({ name: "採用", folders: [] });
    const assigned = await taskStore.create({
      title: "slack確認",
      prompt: "p",
      schedule: "09:00",
      cwd: "/x",
      projectId: hiring.id,
    });
    const legacy = await taskStore.create({ title: "PR の確認", prompt: "p", schedule: "09:00", cwd: dir });
    const unclassified = await taskStore.create({
      title: "git pull",
      prompt: "p",
      schedule: "09:00",
      cwd: dir,
      projectId: null,
    });
    const finish = async (taskId: string, at: string) => {
      const run = await runStore.start(taskId, new Date(at));
      await runStore.fail(run.id, "失敗", new Date(at));
      return run.id;
    };
    const assignedRun = await finish(assigned.id, "2026-12-15T00:05:00.000Z");
    const legacyRun = await finish(legacy.id, "2026-12-15T00:04:00.000Z");
    const unclassifiedRun = await finish(unclassified.id, "2026-12-15T00:03:00.000Z");
    const deletedRun = await finish("deleted-task", "2026-12-15T00:02:00.000Z");
    const suggestRun = await finish(SUGGEST_TASK_ID, "2026-12-15T00:01:00.000Z");
    const [toAuth, toDeleted] = await suggestionStore.addMany(
      [
        { projectId: auth.id, title: "PR #1", reason: "r", prompt: "p" },
        { projectId: "deleted-project", title: "PR #2", reason: "r", prompt: "p" },
      ],
      suggestRun,
      new Date("2026-12-15T00:00:00.000Z"),
    );

    const entries = await (await app.request("/api/inbox")).json();

    expect(entries.map((e: { id: string; projectId: unknown }) => [e.id, e.projectId])).toEqual([
      [assignedRun, hiring.id],
      [legacyRun, auth.id],
      [unclassifiedRun, null],
      [deletedRun, null],
      [suggestRun, null],
      [toAuth.id, auth.id],
      [toDeleted.id, null],
    ]);
  });

  // History の各項目に属する Project が付き、実行中・アーカイブ済みも含め、削除されたタスクと提案を作った実行は未分類になることを検証する
  it("GET /api/history の各項目に属する Project が付く", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const auth = await projectStore.create({ name: "認証基盤", folders: [{ name: "auth", path: dir }] });
    const assigned = await taskStore.create({
      title: "PR",
      prompt: "p",
      schedule: "09:00",
      cwd: "/x",
      projectId: auth.id,
    });
    const legacy = await taskStore.create({ title: "依存", prompt: "p", schedule: "09:00", cwd: dir });
    const running = await runStore.start(assigned.id, new Date("2026-12-15T00:05:00.000Z"));
    const archived = await runStore.start(legacy.id, new Date("2026-12-15T00:04:00.000Z"));
    await runStore.succeed(archived.id, "ok", new Date("2026-12-15T00:04:30.000Z"));
    await runStore.archive(archived.id);
    const deleted = await runStore.start("deleted-task", new Date("2026-12-15T00:03:00.000Z"));
    await runStore.fail(deleted.id, "失敗", new Date("2026-12-15T00:03:30.000Z"));
    const suggest = await runStore.start(SUGGEST_TASK_ID, new Date("2026-12-15T00:02:00.000Z"));
    await runStore.succeed(suggest.id, "提案", new Date("2026-12-15T00:02:30.000Z"));

    const entries = await (await app.request("/api/history")).json();

    expect(entries.map((e: { id: string; projectId: unknown }) => [e.id, e.projectId])).toEqual([
      [running.id, auth.id],
      [archived.id, auth.id],
      [deleted.id, null],
      [suggest.id, null],
    ]);
  });

  // 提案の「進める」は、提案が持つ動かすフォルダ（cwd）で実行し、Inbox の本文にもそのフォルダを出すことを検証する
  it("POST /api/suggestions/:id/accept は提案の cwd で動かす", async () => {
    const other = join(dir, "api");
    await mkdir(other);
    const cwds: (string | undefined)[] = [];
    runners.codex = createAgentRunner({
      ask: async (_prompt, options) => {
        cwds.push(options.cwd);
        return "ok\nRELOQUI_STATUS: done";
      },
    });
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const project = await projectStore.create({
      name: "xxx 開発",
      folders: [
        { name: "apps", path: dir },
        { name: "api", path: other },
      ],
    });
    const [suggestion] = await suggestionStore.addMany(
      [{ projectId: project.id, cwd: other, title: "依存の更新", reason: "古い", prompt: "更新して" }],
      "run-0",
    );

    const inbox = await (await app.request("/api/inbox")).json();
    expect(inbox[0].body).toContain(`xxx 開発（${other}）`);
    expect((await app.request(`/api/suggestions/${suggestion.id}/accept`, { method: "POST" })).status).toBe(202);

    const accepted = await suggestionStore.get(suggestion.id);
    expect(await taskStore.get(accepted?.acceptedTaskId ?? "")).toMatchObject({ cwd: other });
    await vi.waitFor(() => expect(cwds).toEqual([other]));
  });

  // 設定を読み出して更新でき、正しくない時刻は 400 になることを検証する
  it("GET・PUT /api/settings で次の一手の提案の設定を変える", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const put = (body: unknown) =>
      app.request("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    expect(await (await app.request("/api/settings")).json()).toEqual({
      suggestions: { enabled: true, times: ["09:00", "18:00"] },
      commands: { allowed: ["git pull", "git fetch", "ls", "mkdir -p", "mv"] },
    });

    expect((await put({ suggestions: { enabled: false, times: ["18:00", "08:30"] } })).status).toBe(200);
    expect((await settingsStore.get()).suggestions).toEqual({ enabled: false, times: ["08:30", "18:00"] });

    expect((await put({ suggestions: { enabled: true, times: ["25:00"] } })).status).toBe(400);
    expect((await put({ suggestions: { enabled: "yes", times: [] } })).status).toBe(400);
    expect((await settingsStore.get()).suggestions).toEqual({ enabled: false, times: ["08:30", "18:00"] });
  });

  // 許可するコマンドを変えられ、送らなければ今の一覧を保ち、シェルの記号を含む項目や空の項目は 400 で断ることを検証する
  it("PUT /api/settings で許可するコマンドを変える", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const put = (body: unknown) =>
      app.request("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    const suggestions = { enabled: true, times: ["09:00"] };

    expect((await put({ suggestions, commands: { allowed: [" git pull ", "git pull", "npm ci"] } })).status).toBe(200);
    expect((await settingsStore.get()).commands).toEqual({ allowed: ["git pull", "npm ci"] });

    expect((await put({ suggestions })).status).toBe(200);
    expect((await settingsStore.get()).commands).toEqual({ allowed: ["git pull", "npm ci"] });

    expect((await put({ suggestions, commands: { allowed: ["ls | sh"] } })).status).toBe(400);
    expect((await put({ suggestions, commands: { allowed: [" "] } })).status).toBe(400);
    expect((await put({ suggestions, commands: { allowed: "git pull" } })).status).toBe(400);
    expect((await settingsStore.get()).commands).toEqual({ allowed: ["git pull", "npm ci"] });
  });

  // 提案が Inbox に「提案」として出て、提案を作った実行は失敗したときだけ出ることを検証する
  it("GET /api/inbox に次の一手の提案が出る", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const project = await projectStore.create({ name: "reloqui", folders: [{ name: "reloqui", path: dir }] });
    const okRun = await runStore.start(SUGGEST_TASK_ID, new Date("2026-11-27T00:00:00.000Z"));
    await runStore.succeed(okRun.id, "提案の json", new Date("2026-11-27T00:01:00.000Z"));
    const [suggestion] = await suggestionStore.addMany(
      [
        {
          projectId: project.id,
          title: "PR #12 をレビュー",
          reason: "3日止まっている",
          prompt: "PR #12 をレビューして",
        },
      ],
      okRun.id,
      new Date("2026-11-27T00:01:00.000Z"),
    );
    const ngRun = await runStore.start(SUGGEST_TASK_ID, new Date("2026-11-27T09:00:00.000Z"));
    await runStore.fail(ngRun.id, "codex が止まった", new Date("2026-11-27T09:01:00.000Z"));

    const entries = await (await app.request("/api/inbox")).json();

    expect(entries).toEqual([
      expect.objectContaining({ id: ngRun.id, kind: "run", title: "次の一手の提案", status: "needs-review" }),
      expect.objectContaining({
        id: suggestion.id,
        kind: "suggestion",
        title: "PR #12 をレビュー",
        status: "suggestion",
        body: expect.stringContaining("PR #12 をレビューして"),
      }),
    ]);
    expect(entries[1].body).toContain("3日止まっている");
    expect(entries[1].body).toContain("reloqui");
  });

  // 提案を「進める」と、プロジェクトのフォルダでその指示文を実行し、提案は Inbox から外れることを検証する
  it("POST /api/suggestions/:id/accept で提案を実行する", async () => {
    const prompts: { prompt: string; cwd?: string }[] = [];
    runners.codex = createAgentRunner({
      ask: async (prompt, options) => {
        prompts.push({ prompt, cwd: options.cwd });
        return "レビューしました\nRELOQUI_STATUS: done";
      },
    });
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const project = await projectStore.create({ name: "reloqui", folders: [{ name: "reloqui", path: dir }] });
    const [suggestion] = await suggestionStore.addMany(
      [{ projectId: project.id, title: "PR #12 をレビュー", reason: "止まっている", prompt: "PR #12 をレビューして" }],
      "run-0",
    );

    const res = await app.request(`/api/suggestions/${suggestion.id}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ instruction: "コメントは日本語で" }),
    });

    expect(res.status).toBe(202);
    const accepted = await suggestionStore.get(suggestion.id);
    expect(accepted?.archivedAt).toEqual(expect.any(String));
    const task = await taskStore.get(accepted?.acceptedTaskId ?? "");
    expect(task).toMatchObject({ title: "PR #12 をレビュー", agent: "codex", cwd: dir });
    expect(task?.schedule).toBeUndefined();
    await vi.waitFor(async () => {
      expect(await runStore.latestByTask(task?.id ?? "")).toMatchObject({ status: "succeeded" });
    });
    expect(prompts).toEqual([
      { prompt: withStatusInstruction("PR #12 をレビューして\n\n追加の指示:\nコメントは日本語で"), cwd: dir },
    ]);
    expect((await app.request("/api/suggestions/missing/accept", { method: "POST" })).status).toBe(404);
  });

  // 今すぐ実行・「進める」・提案の実行のどれでも、タスクの記憶を添えた指示文で実行することを検証する
  it("今すぐ実行・進める・提案の実行に記憶を添える", async () => {
    const prompts: string[] = [];
    runners.codex = createAgentRunner({
      ask: async (prompt) => {
        prompts.push(prompt);
        return "ok\nRELOQUI_STATUS: done";
      },
    });
    const memory = "報告は 3 行以内で書く";
    const memoryStore = {
      read: async () => memory,
      write: async () => {},
      changes: async () => [],
      undo: async () => false,
    };
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners, memoryStore });
    const task = await taskStore.create({ title: "同期", prompt: "同期して", agent: "codex" });
    const project = await projectStore.create({ name: "reloqui", folders: [{ name: "reloqui", path: dir }] });
    const [suggestion] = await suggestionStore.addMany(
      [{ projectId: project.id, title: "PR #12 をレビュー", reason: "止まっている", prompt: "PR #12 をレビューして" }],
      "run-0",
    );

    await app.request(`/api/schedules/${task.id}/run`, { method: "POST" });
    await vi.waitFor(async () => {
      expect(await runStore.latestByTask(task.id)).toMatchObject({ status: "succeeded" });
    });
    const previous = await runStore.latestByTask(task.id);
    await app.request(`/api/inbox/${previous?.id}/continue`, { method: "POST" });
    await app.request(`/api/suggestions/${suggestion.id}/accept`, { method: "POST" });
    await vi.waitFor(() => expect(prompts).toHaveLength(3));

    expect(prompts).toEqual(
      expect.arrayContaining([
        withStatusInstruction(withMemory("同期して", memory)),
        withStatusInstruction(withMemory(continuationPrompt("同期して", "ok"), memory)),
        withStatusInstruction(withMemory("PR #12 をレビューして", memory)),
      ]),
    );
  });

  // 画面で保存した記憶がファイルに書かれ、読み直せることを検証する
  it("PUT・GET /api/schedules/:id/memory で記憶を書いて読む", async () => {
    const memoryStore = new FileTaskMemoryStore(join(dir, "memory"));
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners, memoryStore });
    const task = await taskStore.create({ title: "同期", prompt: "同期して", agent: "codex" });

    expect(await (await app.request(`/api/schedules/${task.id}/memory`)).json()).toEqual({ memory: "" });
    // 変更がまだなければ lastChange は持たない
    const res = await app.request(`/api/schedules/${task.id}/memory`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memory: "報告は 3 行以内で書く" }),
    });

    expect(res.status).toBe(204);
    expect(await memoryStore.read(task.id)).toBe("報告は 3 行以内で書く");
    expect(await (await app.request(`/api/schedules/${task.id}/memory`)).json()).toEqual({
      memory: "報告は 3 行以内で書く",
      lastChange: { before: "", after: "報告は 3 行以内で書く", by: { kind: "human" }, at: expect.any(String) },
    });
  });

  // 「元に戻す」で直前の変更の前の内容に戻り、戻す変更がなければ 409 を返すことを検証する
  it("POST /api/schedules/:id/memory/undo で記憶を元に戻す", async () => {
    const memoryStore = new FileTaskMemoryStore(join(dir, "memory"));
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners, memoryStore });
    const task = await taskStore.create({ title: "同期", prompt: "同期して", agent: "codex" });
    await memoryStore.write(task.id, "人間の決めごと", { kind: "human" });
    await memoryStore.write(task.id, "実行が書いた記憶", { kind: "run", runId: "run-1" });
    const undo = () => app.request(`/api/schedules/${task.id}/memory/undo`, { method: "POST" });

    const res = await undo();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      memory: "人間の決めごと",
      lastChange: { before: "", after: "人間の決めごと", by: { kind: "human" }, at: expect.any(String) },
    });
    expect((await undo()).status).toBe(200);
    expect((await undo()).status).toBe(409);
    expect((await app.request("/api/schedules/missing/memory/undo", { method: "POST" })).status).toBe(404);
  });

  // 存在しないタスク・記憶が文字列でない入力・command のタスクへの読み書きは、失敗として返すことを検証する
  it("/api/schedules/:id/memory は不正な読み書きを断る", async () => {
    const memoryStore = new FileTaskMemoryStore(join(dir, "memory"));
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners, memoryStore });
    const task = await taskStore.create({ title: "同期", prompt: "同期して", agent: "codex" });
    const command = await taskStore.create({ title: "取得", prompt: "git pull", agent: "command" });
    const put = (id: string, body: unknown) =>
      app.request(`/api/schedules/${id}/memory`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    expect((await app.request("/api/schedules/missing/memory")).status).toBe(404);
    expect((await put("missing", { memory: "x" })).status).toBe(404);
    expect((await put(task.id, { memory: 1 })).status).toBe(400);
    expect((await app.request(`/api/schedules/${command.id}/memory`)).status).toBe(400);
    expect((await put(command.id, { memory: "x" })).status).toBe(400);
    expect(await memoryStore.read(task.id)).toBeUndefined();
    expect(await memoryStore.read(command.id)).toBeUndefined();
  });

  // 記憶を置き換えた実行は、Inbox の項目にそのことが出ることを検証する
  it("GET /api/inbox で記憶を置き換えた実行に印が付く", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const task = await taskStore.create({ title: "朝の棚卸し", prompt: "棚卸しして" });
    const updated = await runStore.start(task.id, new Date("2026-11-27T08:00:00.000Z"));
    await runStore.succeed(updated.id, "見ました", new Date("2026-11-27T08:01:00.000Z"), "done", true);
    const plain = await runStore.start(task.id, new Date("2026-11-26T08:00:00.000Z"));
    await runStore.succeed(plain.id, "見ました", new Date("2026-11-26T08:01:00.000Z"), "done");

    const entries = (await (await app.request("/api/inbox")).json()) as { id: string; memoryUpdated?: true }[];

    expect(entries.find((entry) => entry.id === updated.id)?.memoryUpdated).toBe(true);
    expect(entries.find((entry) => entry.id === plain.id)).not.toHaveProperty("memoryUpdated");
  });

  // 記憶を置き換えた実行の Inbox の項目に、その実行による記憶の前後が付くこと、元に戻すと前後は外れ印だけ残ることを検証する
  it("GET /api/inbox で記憶を置き換えた実行に記憶の前後が付く", async () => {
    const memoryStore = new FileTaskMemoryStore(join(dir, "memory"));
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners, memoryStore });
    const task = await taskStore.create({ title: "朝の棚卸し", prompt: "棚卸しして" });
    await memoryStore.write(task.id, "古い記憶", { kind: "human" });
    const run = await runStore.start(task.id);
    await memoryStore.write(task.id, "新しい記憶", { kind: "run", runId: run.id });
    await runStore.succeed(run.id, "見ました", new Date(), "done", true);
    const entryOf = async () =>
      ((await (await app.request("/api/inbox")).json()) as { id: string; memoryChange?: unknown }[]).find(
        (entry) => entry.id === run.id,
      );

    expect((await entryOf())?.memoryChange).toEqual({ before: "古い記憶", after: "新しい記憶" });

    await memoryStore.undo(task.id);

    expect(await entryOf()).toMatchObject({ memoryUpdated: true });
    expect(await entryOf()).not.toHaveProperty("memoryChange");
  });

  // 提案をアーカイブすると Inbox から外れることを検証する
  it("POST /api/suggestions/:id/archive で提案を外す", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const [suggestion] = await suggestionStore.addMany(
      [{ projectId: "p1", title: "t", reason: "r", prompt: "p" }],
      "run-0",
    );

    expect((await app.request(`/api/suggestions/${suggestion.id}/archive`, { method: "POST" })).status).toBe(204);
    expect(await (await app.request("/api/inbox")).json()).toEqual([]);
    expect((await app.request("/api/suggestions/missing/archive", { method: "POST" })).status).toBe(404);
  });

  // 提案のアーカイブを取り消すと Inbox に戻り、存在しない提案は 404 になることを検証する
  it("POST /api/suggestions/:id/unarchive で提案のアーカイブを取り消す", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const [suggestion] = await suggestionStore.addMany(
      [{ projectId: "p1", title: "t", reason: "r", prompt: "p" }],
      "run-0",
    );
    await app.request(`/api/suggestions/${suggestion.id}/archive`, { method: "POST" });

    expect((await app.request(`/api/suggestions/${suggestion.id}/unarchive`, { method: "POST" })).status).toBe(204);
    expect(await (await app.request("/api/inbox")).json()).toEqual([expect.objectContaining({ id: suggestion.id })]);
    expect((await app.request("/api/suggestions/missing/unarchive", { method: "POST" })).status).toBe(404);
  });

  // worktree で動かす設定を登録・更新でき、一覧に出ることと、command ランナーでは設定を保存しないことを検証する
  it("POST・PUT /api/schedules で worktree で動かす設定を保存する", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const body = { title: "依存の更新", prompt: "更新して", schedule: "09:00", agent: "codex", cwd: dir };

    const created = await (
      await app.request("/api/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, worktree: true }),
      })
    ).json();
    const command = await (
      await app.request("/api/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, agent: "command", prompt: "git pull", worktree: true }),
      })
    ).json();

    expect(created.worktree).toBe(true);
    expect(command.worktree).toBeUndefined();
    const listed = await (await app.request("/api/schedules")).json();
    expect(listed.find((entry: { id: string }) => entry.id === created.id).worktree).toBe(true);

    const updated = await (
      await app.request(`/api/schedules/${created.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
    ).json();
    expect(updated.worktree).toBeUndefined();
  });

  // 今すぐ実行でも worktree で動かすタスクは worktree の中で動くことを検証する
  it("POST /api/schedules/:id/run は worktree で動かすタスクを worktree で動かす", async () => {
    const cwds: (string | undefined)[] = [];
    runners.codex = createAgentRunner({
      ask: async (_prompt, options) => {
        cwds.push(options.cwd);
        return "ok";
      },
    });
    const worktrees = fakeWorktrees({
      create: async (_repoDir: string, runId: string) => ({ path: `/wt/${runId}`, branch: "b" }),
    });
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners, worktrees });
    const task = await taskStore.create({
      title: "更新",
      prompt: "更新して",
      agent: "codex",
      cwd: dir,
      worktree: true,
    });

    await app.request(`/api/schedules/${task.id}/run`, { method: "POST" });

    await vi.waitFor(async () => {
      expect(await runStore.latestByTask(task.id)).toMatchObject({ status: "succeeded" });
    });
    const run = await runStore.latestByTask(task.id);
    expect(cwds).toEqual([`/wt/${run?.id}`]);
  });

  // worktree で動いた実行の続きを頼むと、新しく作らずに前の実行の worktree で動くことを検証する
  it("POST /api/inbox/:id/continue は前の実行の worktree で動かす", async () => {
    const cwds: (string | undefined)[] = [];
    runners.codex = createAgentRunner({
      ask: async (_prompt, options) => {
        cwds.push(options.cwd);
        return "ok";
      },
    });
    let created = false;
    const worktrees = fakeWorktrees({
      create: async () => {
        created = true;
        return { path: "/wt/new", branch: "new" };
      },
    });
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners, worktrees });
    const task = await taskStore.create({
      title: "更新",
      prompt: "更新して",
      agent: "codex",
      cwd: dir,
      worktree: true,
    });
    const previous = await runStore.start(task.id);
    await runStore.setWorktree(previous.id, { path: "/wt/prev", branch: "reloqui/prev" });
    await runStore.succeed(previous.id, "途中です");

    await app.request(`/api/inbox/${previous.id}/continue`, { method: "POST" });

    await vi.waitFor(async () => {
      const latest = await runStore.latestByTask(task.id);
      expect(latest?.id).not.toBe(previous.id);
      expect(latest).toMatchObject({ status: "succeeded", worktree: { path: "/wt/prev", branch: "reloqui/prev" } });
    });
    expect(created).toBe(false);
    expect(cwds).toEqual(["/wt/prev"]);
  });

  // Inbox と History の項目に、worktree で動いた実行のブランチと場所が付くことを検証する
  it("GET /api/inbox・/api/history に worktree のブランチと場所が付く", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const task = await taskStore.create({ title: "更新", prompt: "更新して" });
    const run = await runStore.start(task.id);
    await runStore.setWorktree(run.id, { path: "/wt/run", branch: "reloqui/run" });
    await runStore.succeed(run.id, "更新しました");

    const [inbox] = await (await app.request("/api/inbox")).json();
    const [history] = await (await app.request("/api/history")).json();

    expect(inbox.worktree).toEqual({ path: "/wt/run", branch: "reloqui/run" });
    expect(history.worktree).toEqual({ path: "/wt/run", branch: "reloqui/run" });
  });

  // 実行の worktree の、受け取っていない変更を返すことを検証する
  it("GET /api/runs/:id/worktree は受け取っていない変更を返す", async () => {
    const worktrees = fakeWorktrees({ pending: async () => ({ uncommitted: [" M a.txt"], commits: ["abc 更新"] }) });
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners, worktrees });
    const task = await taskStore.create({ title: "更新", prompt: "更新して" });
    const run = await runStore.start(task.id);
    await runStore.setWorktree(run.id, { path: "/wt/run", branch: "reloqui/run", repoDir: "/repo" });
    const plain = await runStore.start(task.id);

    const res = await app.request(`/api/runs/${run.id}/worktree`);

    expect(await res.json()).toEqual({
      path: "/wt/run",
      branch: "reloqui/run",
      removed: false,
      pending: { uncommitted: [" M a.txt"], commits: ["abc 更新"] },
    });
    expect((await app.request(`/api/runs/${plain.id}/worktree`)).status).toBe(404);
    expect((await app.request("/api/runs/missing/worktree")).status).toBe(404);
  });

  // 受け取っていない変更がなければ片付けられ、Inbox と History に片付け済みの印が付くことを検証する
  it("POST /api/runs/:id/worktree/remove で片付け、片付け済みの印が付く", async () => {
    const removed: string[] = [];
    const worktrees = fakeWorktrees({ remove: async (worktree) => void removed.push(worktree.path) });
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners, worktrees });
    const task = await taskStore.create({ title: "更新", prompt: "更新して" });
    const run = await runStore.start(task.id);
    await runStore.setWorktree(run.id, { path: "/wt/run", branch: "reloqui/run", repoDir: "/repo" });
    await runStore.succeed(run.id, "更新しました");

    const res = await app.request(`/api/runs/${run.id}/worktree/remove`, { method: "POST" });

    expect(res.status).toBe(204);
    expect(removed).toEqual(["/wt/run"]);
    const [inbox] = await (await app.request("/api/inbox")).json();
    const [history] = await (await app.request("/api/history")).json();
    expect(inbox.worktree).toEqual({ path: "/wt/run", branch: "reloqui/run", removed: true });
    expect(history.worktree).toEqual({ path: "/wt/run", branch: "reloqui/run", removed: true });
  });

  // 受け取っていない変更があるときは、人間が確かめた印なしでは 409 で中身を返して消さず、確かめた印があれば消すことを検証する
  it("POST /api/runs/:id/worktree/remove は変更があると確かめるまで消さない", async () => {
    const removed: string[] = [];
    const pending = { uncommitted: [" M a.txt"], commits: [] };
    const worktrees = fakeWorktrees({
      pending: async () => pending,
      remove: async (worktree) => void removed.push(worktree.path),
    });
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners, worktrees });
    const task = await taskStore.create({ title: "更新", prompt: "更新して" });
    const run = await runStore.start(task.id);
    await runStore.setWorktree(run.id, { path: "/wt/run", branch: "reloqui/run", repoDir: "/repo" });

    const refused = await app.request(`/api/runs/${run.id}/worktree/remove`, { method: "POST" });

    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ pending });
    expect(removed).toEqual([]);

    const confirmed = await app.request(`/api/runs/${run.id}/worktree/remove`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmed: true }),
    });

    expect(confirmed.status).toBe(204);
    expect(removed).toEqual(["/wt/run"]);
  });

  // 片付けに失敗したときは、理由を返し、片付け済みにしないことを検証する
  it("POST /api/runs/:id/worktree/remove は失敗の理由を返す", async () => {
    const worktrees = fakeWorktrees({
      remove: async () => {
        throw new Error("worktree を消せません");
      },
    });
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners, worktrees });
    const task = await taskStore.create({ title: "更新", prompt: "更新して" });
    const run = await runStore.start(task.id);
    await runStore.setWorktree(run.id, { path: "/wt/run", branch: "reloqui/run", repoDir: "/repo" });

    const res = await app.request(`/api/runs/${run.id}/worktree/remove`, { method: "POST" });

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: expect.stringContaining("worktree を消せません") });
    expect((await runStore.get(run.id))?.worktreeRemovedAt).toBeUndefined();
  });

  // アーカイブしても worktree は消えないことを検証する
  it("アーカイブでは worktree を片付けない", async () => {
    const removed: string[] = [];
    const worktrees = fakeWorktrees({ remove: async (worktree) => void removed.push(worktree.path) });
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners, worktrees });
    const task = await taskStore.create({ title: "更新", prompt: "更新して" });
    const run = await runStore.start(task.id);
    await runStore.setWorktree(run.id, { path: "/wt/run", branch: "reloqui/run", repoDir: "/repo" });
    await runStore.succeed(run.id, "更新しました");

    await app.request(`/api/inbox/${run.id}/archive`, { method: "POST" });

    expect(removed).toEqual([]);
  });

  // 同時に動かす数の上限を 1〜10 で変えられ、送らなければ今の値を保ち、範囲外や数でない値は 400 で断ることを検証する
  it("PUT /api/settings で同時に動かす数の上限を変える", async () => {
    const app = createApp({ taskStore, runStore, projectStore, settingsStore, suggestionStore, runners });
    const put = (body: unknown) =>
      app.request("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    const suggestions = { enabled: true, times: ["09:00"] };

    expect((await put({ suggestions, maxParallelRuns: 5 })).status).toBe(200);
    expect((await settingsStore.get()).maxParallelRuns).toBe(5);

    expect((await put({ suggestions })).status).toBe(200);
    expect((await settingsStore.get()).maxParallelRuns).toBe(5);

    expect((await put({ suggestions, maxParallelRuns: 0 })).status).toBe(400);
    expect((await put({ suggestions, maxParallelRuns: 11 })).status).toBe(400);
    expect((await put({ suggestions, maxParallelRuns: "3" })).status).toBe(400);
    expect((await put({ suggestions, maxParallelRuns: 2.5 })).status).toBe(400);
    expect((await settingsStore.get()).maxParallelRuns).toBe(5);
  });
});
