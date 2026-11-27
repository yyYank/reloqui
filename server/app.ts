import { Hono } from "hono";
import type { JsonRunStore } from "./core/runStore";
import type { JsonTaskStore } from "./core/taskStore";

export type AppDeps = {
  taskStore: JsonTaskStore;
  runStore: JsonRunStore;
};

export function createApp(_deps: AppDeps) {
  const app = new Hono().basePath("/api");

  app.get("/health", (c) => c.json({ status: "ok" }));

  return app;
}
