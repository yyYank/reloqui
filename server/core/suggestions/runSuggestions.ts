import type { Agent } from "../runs/agents/agent";
import type { Exec } from "../runs/exec";
import { runBody } from "../inbox/inbox";
import { outcomeOf } from "../runs/outcome";
import type { LiveOutput } from "../runs/liveOutput";
import type { JsonProjectStore, Project } from "../projects/projectStore";
import { projectIdOf } from "../projects/taskProject";
import type { JsonRunStore, Run } from "../runs/runStore";
import type { RunStops } from "../runs/runStops";
import { earliestDue } from "../schedules/schedule";
import type { JsonSettingsStore } from "../settings/settingsStore";
import { collectFolderState, type RecentRun, suggestionPrompt } from "./suggestionContext";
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
  // 省略すると途中の出力を持たない
  liveOutput?: LiveOutput;
  // 省略すると人が途中で止められない
  runStops?: RunStops;
  logError?: (message: string) => void;
};

// 提案は外の AI（codex）が作るので、手元のモデル（ollama）で扱った内容は渡さない。
// 削除したタスクの実行は ollama だったかどうか分からないので、これも渡さない
function canShareOutside(task: Task | undefined): task is Task {
  return task !== undefined && task.agent !== "ollama";
}

function stateLabel(run: Run): string {
  if (run.status === "failed") {
    return "失敗";
  }
  return outcomeOf(run) === "done" ? "完了" : "要確認";
}

// Project で動かせるフォルダ。Project のフォルダと、属するタスクの作業フォルダ（登録時に実在を確かめている）
function workFolders(project: Project, tasks: Task[], projects: Project[]): string[] {
  const taskFolders = tasks
    .filter((task) => task.cwd && projectIdOf(task, projects) === project.id)
    .map((task) => task.cwd as string);
  return [...new Set([...project.folders.map((folder) => folder.path), ...taskFolders])];
}

// 提案を作る codex を動かすフォルダ。codex は信頼されたフォルダ（git リポジトリ）でないと動かないので、
// 動かせるフォルダがどこにもなければ undefined で、提案は作らない
export function suggestionFolder(projects: Project[], tasks: Task[]): string | undefined {
  return projects.flatMap((project) => workFolders(project, tasks, projects))[0];
}

// Project に属するタスクの、終わった実行（成功を含む）を新しい順に maxRecentRuns 件
function projectRuns(project: Project, tasks: Task[], projects: Project[], runs: Run[]): RecentRun[] {
  return runs
    .filter((run) => run.status !== "running" && run.taskId !== SUGGEST_TASK_ID)
    .flatMap((run) => {
      const task = tasks.find((t) => t.id === run.taskId);
      return canShareOutside(task) && projectIdOf(task, projects) === project.id ? [{ run, task }] : [];
    })
    .sort((a, b) => b.run.startedAt.localeCompare(a.run.startedAt))
    .slice(0, maxRecentRuns)
    .map(({ run, task }) => ({ title: task.title, state: stateLabel(run), body: runBody(run) }));
}

export async function runSuggestions(deps: RunSuggestionsDeps, now: Date): Promise<void> {
  const {
    settingsStore,
    projectStore,
    taskStore,
    runStore,
    suggestionStore,
    exec,
    agent,
    liveOutput,
    runStops,
    logError = console.error,
  } = deps;
  const { suggestions } = await settingsStore.get();
  const projects = await projectStore.list();
  if (!suggestions.enabled || projects.length === 0) {
    return;
  }
  const latest = await runStore.latestByTask(SUGGEST_TASK_ID);
  const lastRunAt = latest ? new Date(latest.startedAt) : undefined;
  const scheduledAt = earliestDue(suggestions.times, lastRunAt, now);
  if (!scheduledAt) {
    return;
  }

  const tasks = await taskStore.list();
  const targets = projects.map((project) => ({ project, folders: workFolders(project, tasks, projects) }));
  const codexFolder = suggestionFolder(projects, tasks);
  if (codexFolder === undefined) {
    return;
  }

  const run = await runStore.start(SUGGEST_TASK_ID, now, scheduledAt);
  const signal = runStops?.begin(run.id);
  try {
    const runs = await runStore.list();
    const states = await Promise.all(
      targets.map(async ({ project, folders }) => ({
        project,
        folders: await Promise.all(folders.map((folder) => collectFolderState(folder, exec))),
        runs: projectRuns(project, tasks, projects, runs),
      })),
    );
    const prompt = suggestionPrompt(states);
    liveOutput?.begin(run.id, prompt);
    const output = await agent.ask(prompt, {
      cwd: codexFolder,
      ...(liveOutput && { onOutput: (text) => liveOutput.append(run.id, text) }),
      ...(signal && { signal }),
    });
    await runStore.succeed(run.id, output);
    await suggestionStore.addMany(
      parseSuggestions(
        output,
        targets.map(({ project, folders }) => ({ projectId: project.id, folders })),
      ),
      run.id,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logError(`[reloqui] 次の一手の提案に失敗しました (run ${run.id})\n${message}`);
    await runStore.fail(run.id, message);
  } finally {
    liveOutput?.clear(run.id);
    runStops?.clear(run.id);
  }
}
