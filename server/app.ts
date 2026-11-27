import { Hono } from "hono";
import { listInbox } from "./core/inbox";
import type { JsonRunStore } from "./core/runStore";
import type { Agent } from "./core/runTask";
import { listSchedules, parseNewSchedule } from "./core/schedules";
import type { AgentName, JsonTaskStore } from "./core/taskStore";

export type AppDeps = {
  taskStore: JsonTaskStore;
  runStore: JsonRunStore;
  agents: Record<AgentName, Agent>;
};

const invalidScheduleMessage = "title, prompt, schedule(HH:MM), agent(claude|codex) を正しく指定してください";

export function createApp({ taskStore, runStore }: AppDeps) {
  const app = new Hono().basePath("/api");

  app.get("/health", (c) => c.json({ status: "ok" }));

  app.get("/inbox", async (c) => c.json(await listInbox(taskStore, runStore)));

  app.get("/schedules", async (c) => c.json(await listSchedules(taskStore, runStore)));

  app.post("/schedules", async (c) => {
    const input = parseNewSchedule(await c.req.json().catch(() => undefined));
    if (!input) {
      return c.json({ error: invalidScheduleMessage }, 400);
    }
    return c.json(await taskStore.create(input), 201);
  });

  app.put("/schedules/:id", async (c) => {
    const input = parseNewSchedule(await c.req.json().catch(() => undefined));
    if (!input) {
      return c.json({ error: invalidScheduleMessage }, 400);
    }
    const updated = await taskStore.update(c.req.param("id"), input);
    return updated ? c.json(updated) : c.json({ error: "not found" }, 404);
  });

  // 過去の実行結果は Inbox に残すため、タスクだけを消す
  app.delete("/schedules/:id", async (c) =>
    (await taskStore.delete(c.req.param("id"))) ? c.body(null, 204) : c.json({ error: "not found" }, 404),
  );

  return app;
}
