import { listManual, parseNewManual } from "./core/manual/manual";
import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { getActivity } from "./core/activity/activity";
import { continuationPrompt } from "./core/inbox/continuation";
import { listHistory } from "./core/history/history";
import { listInbox, runBody } from "./core/inbox/inbox";
import { type JsonProjectStore, projectPath } from "./core/projects/projectStore";
import { deleteProject, listProjects, parseNewProject } from "./core/projects/projects";
import type { PastAnswers } from "./core/runs/codexSessions";
import type { LiveOutput } from "./core/runs/liveOutput";
import type { JsonRunStore } from "./core/runs/runStore";
import type { RunStops } from "./core/runs/runStops";
import { type JsonSettingsStore, parseSettings } from "./core/settings/settingsStore";
import { isSelectableProject, resolveSelectedProject } from "./core/settings/selectedProject";
import type { JsonSuggestionStore } from "./core/suggestions/suggestionStore";
import { type Runner, runTask } from "./core/runs/runTask";
import type { TaskMemoryStore } from "./core/schedules/taskMemory";
import { isDirectory, listSchedules, parseNewSchedule } from "./core/schedules/schedules";
import { compile } from "./core/runs/sh";
import { isCommand } from "./core/runs/commandRunner";
import type { AgentName, JsonTaskStore, NewTask, Task } from "./core/schedules/taskStore";
import type { Worktrees } from "./core/runs/worktree";

export type AppDeps = {
  taskStore: JsonTaskStore;
  runStore: JsonRunStore;
  projectStore: JsonProjectStore;
  settingsStore: JsonSettingsStore;
  suggestionStore: JsonSuggestionStore;
  runners: Record<AgentName, Runner>;
  // 省略すると記憶を添えない
  memoryStore?: TaskMemoryStore;
  // 省略すると途中の出力を返さない
  liveOutput?: LiveOutput;
  // 省略すると実行中のものを止められない
  runStops?: RunStops;
  // worktree で動かすタスクの worktree を作る
  worktrees?: Worktrees;
  // 省略すると前の回答はないものとして返す
  pastAnswers?: PastAnswers;
};

const localHosts = ["localhost", "127.0.0.1"];
const invalidScheduleMessage =
  "名前・指示文（コマンド）・時刻(HH:MM)・ランナー・作業フォルダ・環境変数・許可するツールを正しく指定してください（環境変数の名前に TOKEN・SECRET・KEY は使えません。許可するツールは Bash(gh issue list:*) のように書いてください）";
const invalidManualMessage =
  "名前・指示文（コマンド）・ランナー・作業フォルダ・環境変数・許可するツールを正しく指定してください（環境変数の名前に TOKEN・SECRET・KEY は使えません。許可するツールは Bash(gh issue list:*) のように書いてください）";
const missingFolderMessage = "作業フォルダが見つかりません";
const unknownProjectMessage = "登録されていないプロジェクトです";
const invalidProjectMessage = "名前を指定し、フォルダにはパスを指定してください";
const missingProjectFolderMessage = "見つからないフォルダがあります";

async function allDirectories(paths: string[]): Promise<boolean> {
  return (await Promise.all(paths.map(isDirectory))).every(Boolean);
}

// 「進める」に添える追加の指示。空なら指示なし
async function readInstruction(req: { json: () => Promise<unknown> }): Promise<string | undefined> {
  const { instruction } = ((await req.json().catch(() => ({}))) ?? {}) as { instruction?: unknown };
  return typeof instruction === "string" && instruction.trim() !== "" ? instruction.trim() : undefined;
}

export function createApp({
  taskStore,
  runStore,
  projectStore,
  settingsStore,
  suggestionStore,
  runners,
  memoryStore,
  liveOutput,
  runStops,
  worktrees,
  pastAnswers,
}: AppDeps) {
  const app = new Hono().basePath("/api");

  // 手元でだけ使う API。別の名前で 127.0.0.1 に向けた DNS rebinding で読まれないように、Host を確かめる
  app.use(async (c, next) => {
    if (!localHosts.includes(new URL(c.req.url).hostname)) {
      return c.json({ error: "forbidden host" }, 403);
    }
    await next();
  });
  // 開いている別のサイトから書き換えのリクエストを送られないように、同じ origin 以外を断る
  app.use(csrf());

  // command ランナーと ollama の先に動かすコマンドは、登録するときにも許可リストと照らし合わせる。合わなければ理由を返す
  const commandError = async (input: NewTask): Promise<string | undefined> => {
    const source = isCommand(input.agent) ? input.prompt : input.ollama?.readFirst;
    if (source === undefined) {
      return undefined;
    }
    const compiled = compile(source, (await settingsStore.get()).commands.allowed);
    return compiled.ok ? undefined : compiled.reason;
  };

  const isUnknownProject = async (projectId: string | null | undefined): Promise<boolean> =>
    typeof projectId === "string" && !(await projectStore.list()).some((project) => project.id === projectId);

  app.get("/health", (c) => c.json({ status: "ok" }));

  app.get("/inbox", async (c) =>
    c.json(await listInbox({ taskStore, runStore, suggestionStore, projectStore, memoryStore })),
  );

  app.get("/schedules", async (c) => c.json(await listSchedules(taskStore, runStore, await projectStore.list())));

  app.post("/schedules", async (c) => {
    const input = parseNewSchedule(await c.req.json().catch(() => undefined));
    if (!input) {
      return c.json({ error: invalidScheduleMessage }, 400);
    }
    if (!(await isDirectory(input.cwd))) {
      return c.json({ error: missingFolderMessage }, 400);
    }
    if (await isUnknownProject(input.projectId)) {
      return c.json({ error: unknownProjectMessage }, 400);
    }
    const error = await commandError(input);
    if (error) {
      return c.json({ error }, 400);
    }
    return c.json(await taskStore.create(input), 201);
  });

  app.put("/schedules/:id", async (c) => {
    const input = parseNewSchedule(await c.req.json().catch(() => undefined));
    if (!input) {
      return c.json({ error: invalidScheduleMessage }, 400);
    }
    if (!(await isDirectory(input.cwd))) {
      return c.json({ error: missingFolderMessage }, 400);
    }
    if (await isUnknownProject(input.projectId)) {
      return c.json({ error: unknownProjectMessage }, 400);
    }
    const error = await commandError(input);
    if (error) {
      return c.json({ error }, 400);
    }
    const updated = await taskStore.update(c.req.param("id"), input);
    return updated ? c.json(updated) : c.json({ error: "not found" }, 404);
  });

  // 過去の実行結果は Inbox に残すため、タスクだけを消す
  app.delete("/schedules/:id", async (c) =>
    (await taskStore.delete(c.req.param("id"))) ? c.body(null, 204) : c.json({ error: "not found" }, 404),
  );

  // 停止しても登録は残す。実行中のものは止めず、「今すぐ実行」も使える
  app.post("/schedules/:id/pause", async (c) => {
    const task = await taskStore.pause(c.req.param("id"));
    return task ? c.json(task) : c.json({ error: "not found" }, 404);
  });

  app.post("/schedules/:id/resume", async (c) => {
    const task = await taskStore.resume(c.req.param("id"));
    return task ? c.json(task) : c.json({ error: "not found" }, 404);
  });

  // CLI の実行は数分かかるので待たずに返し、結果は実行の記録（Inbox）に残す
  const runNow = (task: Task) => {
    runTask(task, {
      runStore,
      runner: runners[task.agent ?? "claude"],
      memoryStore,
      liveOutput,
      runStops,
      worktrees,
    }).catch((error) => {
      console.error("run now failed", error);
    });
  };

  app.post("/schedules/:id/run", async (c) => {
    const task = await taskStore.get(c.req.param("id"));
    if (!task) {
      return c.json({ error: "not found" }, 404);
    }
    runNow(task);
    return c.body(null, 202);
  });

  app.get("/manual", async (c) => c.json(await listManual(taskStore, runStore, await projectStore.list())));

  // 登録と更新で確かめることは定期実行と同じ。合わなければ理由を返す
  const manualError = async (input: NewTask | undefined): Promise<string | undefined> => {
    if (!input) {
      return invalidManualMessage;
    }
    if (!(await isDirectory(input.cwd))) {
      return missingFolderMessage;
    }
    if (await isUnknownProject(input.projectId)) {
      return unknownProjectMessage;
    }
    return commandError(input);
  };

  // 定期実行の ID では、手動実行として扱わない
  const manualTask = async (id: string) => {
    const task = await taskStore.get(id);
    return task?.manual ? task : undefined;
  };

  app.post("/manual", async (c) => {
    const input = parseNewManual(await c.req.json().catch(() => undefined));
    const error = await manualError(input);
    if (error || !input) {
      return c.json({ error }, 400);
    }
    return c.json(await taskStore.create(input), 201);
  });

  app.put("/manual/:id", async (c) => {
    if (!(await manualTask(c.req.param("id")))) {
      return c.json({ error: "not found" }, 404);
    }
    const input = parseNewManual(await c.req.json().catch(() => undefined));
    const error = await manualError(input);
    if (error || !input) {
      return c.json({ error }, 400);
    }
    return c.json(await taskStore.update(c.req.param("id"), input));
  });

  // 過去の実行結果は Inbox と History に残すため、タスクだけを消す
  app.delete("/manual/:id", async (c) => {
    if (!(await manualTask(c.req.param("id")))) {
      return c.json({ error: "not found" }, 404);
    }
    await taskStore.delete(c.req.param("id"));
    return c.body(null, 204);
  });

  // CLI の実行は数分かかるので待たずに返し、結果は実行の記録（Inbox）に残す
  app.post("/manual/:id/run", async (c) => {
    const task = await manualTask(c.req.param("id"));
    if (!task) {
      return c.json({ error: "not found" }, 404);
    }
    runNow(task);
    return c.body(null, 202);
  });

  // 画面に見せる記憶と、直前の変更（あれば）
  const memoryView = async (store: TaskMemoryStore, taskId: string) => {
    const lastChange = (await store.changes(taskId)).at(-1);
    return { memory: (await store.read(taskId)) ?? "", ...(lastChange && { lastChange }) };
  };

  // 次の実行へ引き継ぐ記憶。command のタスクは AI を介さないので、記憶を持たない
  const memoryTask = async (id: string) => {
    const task = await taskStore.get(id);
    if (!task || !memoryStore) {
      return { error: "not found", status: 404 as const };
    }
    if (isCommand(task.agent)) {
      return { error: "コマンドの実行には記憶を添えません", status: 400 as const };
    }
    return { task, memoryStore };
  };

  app.get("/schedules/:id/memory", async (c) => {
    const found = await memoryTask(c.req.param("id"));
    if ("error" in found) {
      return c.json({ error: found.error }, found.status);
    }
    return c.json(await memoryView(found.memoryStore, found.task.id));
  });

  // 直前の変更の前の内容に戻す。戻す変更がなければ 409
  app.post("/schedules/:id/memory/undo", async (c) => {
    const found = await memoryTask(c.req.param("id"));
    if ("error" in found) {
      return c.json({ error: found.error }, found.status);
    }
    if (!(await found.memoryStore.undo(found.task.id))) {
      return c.json({ error: "元に戻す変更がありません" }, 409);
    }
    return c.json(await memoryView(found.memoryStore, found.task.id));
  });

  app.put("/schedules/:id/memory", async (c) => {
    const found = await memoryTask(c.req.param("id"));
    if ("error" in found) {
      return c.json({ error: found.error }, found.status);
    }
    const { memory } = ((await c.req.json().catch(() => ({}))) ?? {}) as { memory?: unknown };
    if (typeof memory !== "string") {
      return c.json({ error: "記憶を文字列で指定してください" }, 400);
    }
    await found.memoryStore.write(found.task.id, memory, { kind: "human" });
    return c.body(null, 204);
  });

  app.post("/inbox/:id/archive", async (c) => {
    const run = await runStore.get(c.req.param("id"));
    if (!run) {
      return c.json({ error: "not found" }, 404);
    }
    await runStore.archive(run.id);
    return c.body(null, 204);
  });

  // スナックバーの「元に戻す」から呼ぶ
  app.post("/inbox/:id/unarchive", async (c) => {
    const run = await runStore.get(c.req.param("id"));
    if (!run) {
      return c.json({ error: "not found" }, 404);
    }
    await runStore.unarchive(run.id);
    return c.body(null, 204);
  });

  app.post("/inbox/:id/continue", async (c) => {
    const previous = await runStore.get(c.req.param("id"));
    const task = previous && (await taskStore.get(previous.taskId));
    if (!previous || !task) {
      return c.json({ error: "not found" }, 404);
    }
    if (isCommand(task.agent)) {
      return c.json({ error: "コマンドの実行は続きを頼めません" }, 400);
    }
    const prompt = continuationPrompt(task.prompt, runBody(previous), await readInstruction(c.req));
    // worktree で動いた実行の続きは、前回の変更が残っている同じ worktree で動かす
    runTask(
      { ...task, prompt },
      {
        runStore,
        runner: runners[task.agent ?? "claude"],
        memoryStore,
        liveOutput,
        runStops,
        worktrees,
        reuseWorktree: previous.worktree,
      },
    ).catch((error) => {
      console.error("continue failed", error);
    });
    return c.body(null, 202);
  });

  // 止める合図を送るだけで、終わるのは待たない。止まった実行は失敗として記録に残る
  app.post("/runs/:id/stop", async (c) => {
    const run = await runStore.get(c.req.param("id"));
    if (!run) {
      return c.json({ error: "not found" }, 404);
    }
    return runStops?.stop(run.id) ? c.body(null, 202) : c.json({ error: "実行中ではありません" }, 409);
  });

  // 同じ実行の中の前の回答を 1 件だけ返す。before は、画面がすでに出している回答の数
  app.get("/runs/:id/answers", async (c) => {
    const before = c.req.query("before") ?? "";
    if (!/^[1-9]\d*$/.test(before)) {
      return c.json({ error: "before は 1 以上の整数で指定してください" }, 400);
    }
    const run = await runStore.get(c.req.param("id"));
    if (!run) {
      return c.json({ error: "not found" }, 404);
    }
    return c.json((await pastAnswers?.get(run, Number(before))) ?? { answer: null, hasMore: false });
  });

  // worktree で動いた実行の worktree。片付ける前に、受け取っていない変更を人間が確かめるために使う
  const runWorktree = async (id: string) => {
    const run = await runStore.get(id);
    return run?.worktree && worktrees ? { run, worktree: run.worktree, worktrees } : undefined;
  };

  app.get("/runs/:id/worktree", async (c) => {
    const found = await runWorktree(c.req.param("id"));
    if (!found) {
      return c.json({ error: "not found" }, 404);
    }
    const removed = found.run.worktreeRemovedAt !== undefined;
    return c.json({
      path: found.worktree.path,
      branch: found.worktree.branch,
      removed,
      pending: removed ? { uncommitted: [], commits: [] } : await found.worktrees.pending(found.worktree),
    });
  });

  // フォルダだけを片付け、ブランチは残す。受け取っていない変更があるときは、人間が確かめた印（confirmed）がなければ消さない
  app.post("/runs/:id/worktree/remove", async (c) => {
    const found = await runWorktree(c.req.param("id"));
    if (!found) {
      return c.json({ error: "not found" }, 404);
    }
    const { confirmed } = ((await c.req.json().catch(() => ({}))) ?? {}) as { confirmed?: unknown };
    try {
      const pending = await found.worktrees.pending(found.worktree);
      if (confirmed !== true && (pending.uncommitted.length > 0 || pending.commits.length > 0)) {
        return c.json({ error: "受け取っていない変更があります", pending }, 409);
      }
      await found.worktrees.remove(found.worktree);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[reloqui] worktree を片付けられませんでした: ${found.worktree.path}\n${message}`);
      return c.json({ error: `worktree を片付けられませんでした: ${message}` }, 500);
    }
    await runStore.markWorktreeRemoved(found.worktree.path);
    return c.body(null, 204);
  });

  app.get("/history", async (c) => c.json(await listHistory(taskStore, runStore, projectStore)));

  // 進行中の様子。画面が数秒ごとに取り直す
  app.get("/activity", async (c) =>
    c.json(await getActivity({ taskStore, runStore, projectStore, settingsStore, liveOutput })),
  );

  app.get("/projects", async (c) => c.json(await listProjects(projectStore, taskStore)));

  app.post("/projects", async (c) => {
    const input = parseNewProject(await c.req.json().catch(() => undefined));
    if (!input) {
      return c.json({ error: invalidProjectMessage }, 400);
    }
    if (!(await allDirectories(input.folders.map((folder) => folder.path)))) {
      return c.json({ error: missingProjectFolderMessage }, 400);
    }
    return c.json(await projectStore.create(input), 201);
  });

  app.put("/projects/:id", async (c) => {
    const input = parseNewProject(await c.req.json().catch(() => undefined));
    if (!input) {
      return c.json({ error: invalidProjectMessage }, 400);
    }
    if (!(await allDirectories(input.folders.map((folder) => folder.path)))) {
      return c.json({ error: missingProjectFolderMessage }, 400);
    }
    const updated = await projectStore.update(c.req.param("id"), input);
    return updated ? c.json(updated) : c.json({ error: "not found" }, 404);
  });

  // プロジェクトを消しても、定期実行は未分類として残り、パスを持っているのでそのまま動く
  app.delete("/projects/:id", async (c) =>
    (await deleteProject(projectStore, taskStore, c.req.param("id")))
      ? c.body(null, 204)
      : c.json({ error: "not found" }, 404),
  );

  app.get("/settings", async (c) => c.json(await settingsStore.get()));

  app.get("/settings/selected-project", async (c) =>
    c.json({
      selectedProject: resolveSelectedProject((await settingsStore.get()).selectedProject, await projectStore.list()),
    }),
  );

  app.put("/settings/selected-project", async (c) => {
    const { selectedProject } = ((await c.req.json().catch(() => undefined)) ?? {}) as Record<string, unknown>;
    if (!isSelectableProject(selectedProject, await projectStore.list())) {
      return c.json({ error: "すべて・未分類・登録したプロジェクトのどれかを選んでください" }, 400);
    }
    await settingsStore.save({ ...(await settingsStore.get()), selectedProject });
    return c.json({ selectedProject });
  });

  app.get("/settings/visualize", async (c) => c.json({ visualize: (await settingsStore.get()).visualize ?? false }));

  app.put("/settings/visualize", async (c) => {
    const { visualize } = ((await c.req.json().catch(() => undefined)) ?? {}) as Record<string, unknown>;
    if (typeof visualize !== "boolean") {
      return c.json({ error: "Visualize のオン・オフを指定してください" }, 400);
    }
    await settingsStore.save({ ...(await settingsStore.get()), visualize });
    return c.json({ visualize });
  });

  app.put("/settings", async (c) => {
    const settings = parseSettings(await c.req.json().catch(() => undefined), await settingsStore.get());
    if (!settings) {
      return c.json({ error: "提案のオン・オフと時刻(HH:MM)、許可するコマンドを正しく指定してください" }, 400);
    }
    await settingsStore.save(settings);
    return c.json(settings);
  });

  // 提案の指示文を、そのプロジェクトのフォルダで動く一回きりのタスクとして実行する
  app.post("/suggestions/:id/accept", async (c) => {
    const suggestion = await suggestionStore.get(c.req.param("id"));
    const project = suggestion && (await projectStore.list()).find((p) => p.id === suggestion.projectId);
    if (!suggestion || !project) {
      return c.json({ error: "not found" }, 404);
    }
    // cwd を持たせる前に作った提案は、プロジェクトの最初のフォルダで動かす
    const cwd = suggestion.cwd ?? projectPath(project);
    if (cwd === "") {
      return c.json({ error: "動かすフォルダがありません" }, 400);
    }
    const instruction = await readInstruction(c.req);
    const task = await taskStore.create({
      title: suggestion.title,
      prompt: suggestion.prompt,
      agent: "codex",
      cwd,
      projectId: project.id,
    });
    await suggestionStore.update(suggestion.id, { archivedAt: new Date().toISOString(), acceptedTaskId: task.id });
    const prompt = instruction ? `${task.prompt}\n\n追加の指示:\n${instruction}` : task.prompt;
    runTask({ ...task, prompt }, { runStore, runner: runners.codex, memoryStore, liveOutput, runStops }).catch(
      (error) => {
        console.error("accept suggestion failed", error);
      },
    );
    return c.body(null, 202);
  });

  app.post("/suggestions/:id/archive", async (c) => {
    const suggestion = await suggestionStore.get(c.req.param("id"));
    if (!suggestion) {
      return c.json({ error: "not found" }, 404);
    }
    await suggestionStore.update(suggestion.id, { archivedAt: new Date().toISOString() });
    return c.body(null, 204);
  });

  app.post("/suggestions/:id/unarchive", async (c) => {
    const suggestion = await suggestionStore.get(c.req.param("id"));
    if (!suggestion) {
      return c.json({ error: "not found" }, 404);
    }
    await suggestionStore.update(suggestion.id, { archivedAt: undefined });
    return c.body(null, 204);
  });

  return app;
}
