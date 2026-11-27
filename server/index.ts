import { serve } from "@hono/node-server";
import { app } from "./app";

const port = 13100;

serve({ fetch: app.fetch, port }, () => {
  console.log(`reloqui server listening on http://localhost:${port}`);
});
