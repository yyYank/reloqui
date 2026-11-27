import type { ExecOptions } from "./exec";
import type { JsonRunStore, Run } from "./runStore";
import type { Task } from "./taskStore";

export type Agent = (prompt: string, options: ExecOptions) => Promise<string>;

export type RunTaskDeps = {
  runStore: JsonRunStore;
  agent: Agent;
};

export async function runTask(task: Task, { runStore, agent }: RunTaskDeps, now = new Date()): Promise<Run> {
  const run = await runStore.start(task.id, now);
  try {
    const output = await agent(task.prompt, { cwd: task.cwd });
    await runStore.succeed(run.id, output);
  } catch (error) {
    await runStore.fail(run.id, error instanceof Error ? error.message : String(error));
  }
  return run;
}
