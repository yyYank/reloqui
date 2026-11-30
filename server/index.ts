import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { createClaudeAgent } from "./core/claudeAgent";
import { createCodexAgent } from "./core/codexAgent";
import { execWithStdin } from "./core/exec";
import { runDueTasks } from "./core/runDueTasks";
import { createAgentRunner } from "./core/runTask";
import { runSuggestions } from "./core/runSuggestions";
import { JsonProjectStore } from "./core/projectStore";
import { JsonRunStore } from "./core/runStore";
import { JsonSettingsStore } from "./core/settingsStore";
import { JsonSuggestionStore } from "./core/suggestionStore";
import { JsonTaskStore } from "./core/taskStore";
import { createCommandRunner } from "./core/commandRunner";

const port = 13100;
const dataDir = join(process.cwd(), "data");
mkdirSync(dataDir, { recursive: true });

const settingsStore = new JsonSettingsStore(join(dataDir, "settings.json"));

const deps = {
  taskStore: new JsonTaskStore(join(dataDir, "tasks.json")),
  runStore: new JsonRunStore(join(dataDir, "runs.json")),
  projectStore: new JsonProjectStore(join(dataDir, "projects.json")),
  settingsStore,
  suggestionStore: new JsonSuggestionStore(join(dataDir, "suggestions.json")),
  runners: {
    claude: createAgentRunner(createClaudeAgent()),
    codex: createAgentRunner(createCodexAgent()),
    command: createCommandRunner(async () => (await settingsStore.get()).commands.allowed),
  },
};

const suggestDeps = { ...deps, exec: execWithStdin, agent: createCodexAgent(execWithStdin, { readOnly: true }) };

const interrupted = await deps.runStore.failRunning("サーバーの再起動で中断されました");
if (interrupted > 0) {
  console.error(`[reloqui] 実行中だった ${interrupted} 件を中断として記録しました`);
}

// 前回の実行が終わる前に次を始めると JSON の読み書きが競合するので、重ねて動かさない
let ticking = false;
setInterval(async () => {
  if (ticking) {
    return;
  }
  ticking = true;
  try {
    await runDueTasks(deps, new Date());
    await runSuggestions(suggestDeps, new Date());
  } catch (error) {
    console.error("scheduled work failed", error);
  } finally {
    ticking = false;
  }
}, 60_000);

serve({ fetch: createApp(deps).fetch, port }, () => {
  console.log(`reloqui server listening on http://localhost:${port}`);
});
