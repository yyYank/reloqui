import { Hono } from "hono";
import { continuationPrompt } from "./core/continuation";
import { listHistory } from "./core/history";
import { listInbox, runBody } from "./core/inbox";
import type { JsonProjectStore } from "./core/projectStore";
import type { JsonRunStore } from "./core/runStore";
import { type Agent, runTask } from "./core/runTask";
import { isDirectory, listSchedules, parseNewSchedule } from "./core/schedules";
import type { AgentName, JsonTaskStore } from "./core/taskStore";

export type AppDeps = {
  taskStore: JsonTaskStore;
  runStore: JsonRunStore;
  projectStore: JsonProjectStore;
  agents: Record<AgentName, Agent>;
};

const invalidScheduleMessage = "名前・指示文・時刻(HH:MM)・エージェント・作業フォルダを正しく指定してください";
const missingFolderMessage = "作業フォルダが見つかりません";

export function createApp({ taskStore, runStore, agents }: AppDeps) {
  const app = new Hono().basePath("/api");

  app.get("/health", (c) => c.json({ status: "ok" }));

  app.get("/inbox", async (c) => c.json(await listInbox(taskStore, runStore)));

  app.get("/schedules", async (c) => c.json(await listSchedules(taskStore, runStore)));

  app.post("/schedules", async (c) => {
    const input = parseNewSchedule(await c.req.json().catch(() => undefined));
    if (!input) {
      return c.json({ error: invalidScheduleMessage }, 400);
    }
    if (!(await isDirectory(input.cwd))) {
      return c.json({ error: missingFolderMessage }, 400);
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
    const updated = await taskStore.update(c.req.param("id"), input);
    return updated ? c.json(updated) : c.json({ error: "not found" }, 404);
  });

  // 過去の実行結果は Inbox に残すため、タスクだけを消す
  app.delete("/schedules/:id", async (c) =>
    (await taskStore.delete(c.req.param("id"))) ? c.body(null, 204) : c.json({ error: "not found" }, 404),
  );

  // CLI の実行は数分かかるので待たずに返し、結果は実行の記録（Inbox）に残す
  app.post("/schedules/:id/run", async (c) => {
    const task = await taskStore.get(c.req.param("id"));
    if (!task) {
      return c.json({ error: "not found" }, 404);
    }
    runTask(task, { runStore, agent: agents[task.agent ?? "claude"] }).catch((error) => {
      console.error("run now failed", error);
    });
    return c.body(null, 202);
  });

  app.post("/inbox/:id/archive", async (c) => {
    const run = await runStore.get(c.req.param("id"));
    if (!run) {
      return c.json({ error: "not found" }, 404);
    }
    await runStore.archive(run.id);
    return c.body(null, 204);
  });

  app.post("/inbox/:id/continue", async (c) => {
    const previous = await runStore.get(c.req.param("id"));
    const task = previous && (await taskStore.get(previous.taskId));
    if (!previous || !task) {
      return c.json({ error: "not found" }, 404);
    }
    const { instruction } = ((await c.req.json().catch(() => ({}))) ?? {}) as { instruction?: unknown };
    const prompt = continuationPrompt(
      task.prompt,
      runBody(previous),
      typeof instruction === "string" && instruction.trim() !== "" ? instruction.trim() : undefined,
    );
    runTask({ ...task, prompt }, { runStore, agent: agents[task.agent ?? "claude"] }).catch((error) => {
      console.error("continue failed", error);
    });
    return c.body(null, 202);
  });

  app.get("/history", async (c) => c.json(await listHistory(taskStore, runStore)));

  return app;
}
