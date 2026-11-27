import type { JsonRunStore, Run } from "./runStore";
import type { Task } from "./taskStore";

export type Agent = (prompt: string) => Promise<string>;

export type RunTaskDeps = {
  runStore: JsonRunStore;
  agent: Agent;
};

export async function runTask(task: Task, { runStore, agent }: RunTaskDeps): Promise<Run> {
  const run = await runStore.start(task.id);
  const output = await agent(task.prompt);
  await runStore.succeed(run.id, output);
  return run;
}
