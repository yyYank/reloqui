import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { createClaudeAgent } from "./core/runs/agents/claudeAgent";
import { createCodexAgent } from "./core/runs/agents/codexAgent";
import { createOllamaRunner } from "./core/runs/ollamaRunner";
import { execWithStdin } from "./core/runs/exec";
import { LiveOutput } from "./core/runs/liveOutput";
import { runDueTasks } from "./core/schedules/runDueTasks";
import { createAgentRunner } from "./core/runs/runTask";
import { runSuggestions } from "./core/suggestions/runSuggestions";
import { JsonProjectStore } from "./core/projects/projectStore";
import { JsonRunStore } from "./core/runs/runStore";
import { JsonSettingsStore } from "./core/settings/settingsStore";
import { JsonSuggestionStore } from "./core/suggestions/suggestionStore";
import { JsonTaskStore } from "./core/schedules/taskStore";
import { createCommandRunner } from "./core/runs/commandRunner";
import { FileTaskMemoryStore } from "./core/schedules/taskMemory";
import { createGitWorktrees } from "./core/runs/worktree";

const port = 13100;
const dataDir = join(process.cwd(), "data");
mkdirSync(dataDir, { recursive: true });

const settingsStore = new JsonSettingsStore(join(dataDir, "settings.json"));
// command ランナーと ollama の先に動かすコマンドは、同じ許可リストを実行のたびに読み直す
const allowedCommands = async () => (await settingsStore.get()).commands.allowed;

const deps = {
  taskStore: new JsonTaskStore(join(dataDir, "tasks.json")),
  runStore: new JsonRunStore(join(dataDir, "runs.json")),
  projectStore: new JsonProjectStore(join(dataDir, "projects.json")),
  settingsStore,
  suggestionStore: new JsonSuggestionStore(join(dataDir, "suggestions.json")),
  runners: {
    claude: createAgentRunner(createClaudeAgent()),
    codex: createAgentRunner(createCodexAgent()),
    ollama: createOllamaRunner(dataDir, undefined, undefined, allowedCommands),
    command: createCommandRunner(allowedCommands),
  },
  memoryStore: new FileTaskMemoryStore(join(dataDir, "memory")),
  liveOutput: new LiveOutput(),
  worktrees: createGitWorktrees(join(dataDir, "worktrees")),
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

// 手元のブラウザからだけ使うので、同じ LAN のほかの端末からはつながらないようにする
serve({ fetch: createApp(deps).fetch, port, hostname: "127.0.0.1" }, () => {
  console.log(`reloqui server listening on http://127.0.0.1:${port}`);
});
