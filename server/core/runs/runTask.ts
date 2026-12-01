import type { Agent } from "./agents/agent";
import type { ExecOptions } from "./exec";
import { type Outcome, parseOutcome, withStatusInstruction } from "./outcome";
import type { JsonRunStore, Run } from "./runStore";
import type { Task } from "../schedules/taskStore";

// タスクをどう実行するか。AI に頼むか、コマンドを直接動かすかは実装ごとに決める
export type RunResult = { output: string; outcome: Outcome };

// task は、タスクごとの設定（ollama のモデルなど）を読むランナーのために渡す
export interface Runner {
  run(prompt: string, options: ExecOptions, task?: Task): Promise<RunResult>;
}

// AI には結果の申告ルールを添えて頼む
export function createAgentRunner(agent: Agent): Runner {
  return {
    run: async (prompt, options) => {
      const output = await agent.ask(withStatusInstruction(prompt), options);
      return { output, outcome: parseOutcome(output) };
    },
  };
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
    const { output, outcome } = await runner.run(task.prompt, { cwd: task.cwd }, task);
    await runStore.succeed(run.id, output, new Date(), outcome);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logError(`[reloqui] 実行に失敗しました: ${task.title} (run ${run.id})\n${message}`);
    await runStore.fail(run.id, message);
  }
  return run;
}
