import { Hono } from "hono";
import { listInbox } from "./core/inbox";
import type { JsonRunStore } from "./core/runStore";
import type { JsonTaskStore } from "./core/taskStore";

export type AppDeps = {
  taskStore: JsonTaskStore;
  runStore: JsonRunStore;
};

export function createApp({ taskStore, runStore }: AppDeps) {
  const app = new Hono().basePath("/api");

  app.get("/health", (c) => c.json({ status: "ok" }));

  app.get("/inbox", async (c) => c.json(await listInbox(taskStore, runStore)));

  return app;
}
