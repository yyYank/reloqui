import type { ExecOptions } from "./exec";
import { withStatusInstruction } from "./outcome";
import type { JsonRunStore, Run } from "./runStore";
import type { Task } from "./taskStore";

export type Agent = (prompt: string, options: ExecOptions) => Promise<string>;

// タスクをどう実行するか。AI に頼むか、コマンドを直接動かすかは実装ごとに決める
export interface Runner {
  run(prompt: string, options: ExecOptions): Promise<string>;
}

// AI には結果の申告ルールを添えて頼む
export function createAgentRunner(agent: Agent): Runner {
  return { run: (prompt, options) => agent(withStatusInstruction(prompt), options) };
}

export type RunTaskDeps = {
  runStore: JsonRunStore;
  runner: Runner;
  logError?: (message: string) => void;
};

export async function runTask(
  task: Task,
  { runStore, runner, logError = console.error }: RunTaskDeps,
  now = new Date(),
): Promise<Run> {
  const run = await runStore.start(task.id, now);
  try {
    const output = await runner.run(task.prompt, { cwd: task.cwd });
    await runStore.succeed(run.id, output);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logError(`[reloqui] 実行に失敗しました: ${task.title} (run ${run.id})\n${message}`);
    await runStore.fail(run.id, message);
  }
  return run;
}
