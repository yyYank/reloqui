import { Hono } from "hono";
import { listInbox } from "./core/inbox";
import type { JsonRunStore } from "./core/runStore";
import { listSchedules, parseNewSchedule } from "./core/schedules";
import type { JsonTaskStore } from "./core/taskStore";

export type AppDeps = {
  taskStore: JsonTaskStore;
  runStore: JsonRunStore;
};

export function createApp({ taskStore, runStore }: AppDeps) {
  const app = new Hono().basePath("/api");

  app.get("/health", (c) => c.json({ status: "ok" }));

  app.get("/inbox", async (c) => c.json(await listInbox(taskStore, runStore)));

  app.get("/schedules", async (c) => c.json(await listSchedules(taskStore, runStore)));

  app.post("/schedules", async (c) => {
    const input = parseNewSchedule(await c.req.json().catch(() => undefined));
    if (!input) {
      return c.json({ error: "title, prompt, schedule(HH:MM), agent(claude|codex) を正しく指定してください" }, 400);
    }
    return c.json(await taskStore.create(input), 201);
  });

  return app;
}
