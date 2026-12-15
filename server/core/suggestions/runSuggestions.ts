import type { Agent } from "../runs/agents/agent";
import type { Exec } from "../runs/exec";
import { runBody } from "../inbox/inbox";
import { outcomeOf } from "../runs/outcome";
import { type JsonProjectStore, projectPath } from "../projects/projectStore";
import type { JsonRunStore, Run } from "../runs/runStore";
import { isDue } from "../schedules/schedule";
import type { JsonSettingsStore } from "../settings/settingsStore";
import { collectProjectState, type RecentRun, suggestionPrompt } from "./suggestionContext";
import { type JsonSuggestionStore, SUGGEST_TASK_ID } from "./suggestionStore";
import { parseSuggestions } from "./suggestions";
import type { JsonTaskStore, Task } from "../schedules/taskStore";

export { SUGGEST_TASK_ID };

const maxRecentRuns = 10;

export type RunSuggestionsDeps = {
  settingsStore: JsonSettingsStore;
  projectStore: JsonProjectStore;
  taskStore: JsonTaskStore;
  runStore: JsonRunStore;
  suggestionStore: JsonSuggestionStore;
  exec: Exec;
  agent: Agent;
  logError?: (message: string) => void;
};

function needsAttention(run: Run): boolean {
  if (run.taskId === SUGGEST_TASK_ID || run.archivedAt) {
    return false;
  }
  return run.status === "failed" || (run.status === "succeeded" && outcomeOf(run) === "needs-review");
}

// 提案は外の AI（codex）が作るので、手元のモデル（ollama）で扱った内容は渡さない。
// 削除したタスクの実行は ollama だったかどうか分からないので、これも渡さない
function canShareOutside(task: Task | undefined): task is Task {
  return task !== undefined && task.agent !== "ollama";
}

async function recentRuns({ taskStore, runStore }: RunSuggestionsDeps): Promise<RecentRun[]> {
  const tasks = await taskStore.list();
  return (await runStore.list())
    .filter(needsAttention)
    .flatMap((run) => {
      const task = tasks.find((t) => t.id === run.taskId);
      return canShareOutside(task) ? [{ run, task }] : [];
    })
    .slice(-maxRecentRuns)
    .reverse()
    .map(({ run, task }) => ({
      title: task.title,
      state: run.status === "failed" ? "失敗" : "要確認",
      body: runBody(run),
    }));
}

export async function runSuggestions(deps: RunSuggestionsDeps, now: Date): Promise<void> {
  const { settingsStore, projectStore, runStore, suggestionStore, exec, agent, logError = console.error } = deps;
  const { suggestions } = await settingsStore.get();
  const projects = await projectStore.list();
  if (!suggestions.enabled || projects.length === 0) {
    return;
  }
  const latest = await runStore.latestByTask(SUGGEST_TASK_ID);
  const lastRunAt = latest ? new Date(latest.startedAt) : undefined;
  if (!suggestions.times.some((time) => isDue(time, lastRunAt, now))) {
    return;
  }

  const run = await runStore.start(SUGGEST_TASK_ID, now);
  try {
    const states = await Promise.all(projects.map((project) => collectProjectState(project, exec)));
    // codex は信頼されたフォルダ（git リポジトリ）でないと動かないので、最初のプロジェクトで動かす
    const output = await agent.ask(suggestionPrompt(states, await recentRuns(deps)), { cwd: projectPath(projects[0]) });
    await runStore.succeed(run.id, output);
    await suggestionStore.addMany(parseSuggestions(output, projects), run.id);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logError(`[reloqui] 次の一手の提案に失敗しました (run ${run.id})\n${message}`);
    await runStore.fail(run.id, message);
  }
}
