import type { ExecOptions } from "./exec";
import { withStatusInstruction } from "./outcome";
import type { JsonRunStore, Run } from "./runStore";
import type { Task } from "./taskStore";

export type Agent = (prompt: string, options: ExecOptions) => Promise<string>;

export type RunTaskDeps = {
  runStore: JsonRunStore;
  agent: Agent;
  logError?: (message: string) => void;
};

export async function runTask(
  task: Task,
  { runStore, agent, logError = console.error }: RunTaskDeps,
  now = new Date(),
): Promise<Run> {
  const run = await runStore.start(task.id, now);
  try {
    const output = await agent(withStatusInstruction(task.prompt), { cwd: task.cwd });
    await runStore.succeed(run.id, output);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logError(`[reloqui] 実行に失敗しました: ${task.title} (run ${run.id})\n${message}`);
    await runStore.fail(run.id, message);
  }
  return run;
}
