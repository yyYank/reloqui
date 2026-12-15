import type { Agent } from "./agents/agent";
import type { ExecOptions } from "./exec";
import { type Outcome, parseOutcome, withStatusInstruction } from "./outcome";
import type { JsonRunStore, Run } from "./runStore";
import type { Task } from "../schedules/taskStore";
import { extractMemory, type TaskMemoryStore, withMemory } from "../schedules/taskMemory";
import { isCommand } from "./commandRunner";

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
  // 省略すると記憶を添えない
  memoryStore?: TaskMemoryStore;
  logError?: (message: string) => void;
};

export async function runTask(
  task: Task,
  { runStore, runner, memoryStore, logError = console.error }: RunTaskDeps,
  now = new Date(),
  // 巡回から動かすときだけ渡す
  scheduledAt?: Date,
): Promise<Run> {
  const run = await runStore.start(task.id, now, scheduledAt);
  try {
    // command は AI を介さないので、記憶を添える相手も、記憶を書く相手もいない
    if (isCommand(task.agent) || !memoryStore) {
      const { output, outcome } = await runner.run(task.prompt, { cwd: task.cwd }, task);
      await runStore.succeed(run.id, output, new Date(), outcome);
    } else {
      const prompt = withMemory(task.prompt, await memoryStore.read(task.id));
      const { output, outcome } = await runner.run(prompt, { cwd: task.cwd }, task);
      // 記憶は本文から除いて保存するので、Inbox にも「進める」に添える前回の結果にも混ざらない
      const { body, memory } = extractMemory(output);
      if (memory !== undefined) {
        await memoryStore.write(task.id, memory, { kind: "run", runId: run.id });
      }
      await runStore.succeed(run.id, body, new Date(), outcome, memory !== undefined);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logError(`[reloqui] 実行に失敗しました: ${task.title} (run ${run.id})\n${message}`);
    await runStore.fail(run.id, message);
  }
  return run;
}
