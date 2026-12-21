import type { Agent } from "./agents/agent";
import type { ExecOptions } from "./exec";
import type { LiveOutput } from "./liveOutput";
import { type Outcome, parseOutcome, withStatusInstruction } from "./outcome";
import type { JsonRunStore, Run } from "./runStore";
import type { RunStops } from "./runStops";
import type { Task } from "../schedules/taskStore";
import { extractMemory, type TaskMemoryStore, withMemory } from "../schedules/taskMemory";
import { isCommand } from "./commandRunner";
import type { Worktree, Worktrees } from "./worktree";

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
  // 省略すると途中の出力を持たない
  liveOutput?: LiveOutput;
  // 省略すると人が途中で止められない
  runStops?: RunStops;
  logError?: (message: string) => void;
  // worktree で動かすタスクの worktree を作る。省略すると worktree で動かすタスクは失敗する
  worktrees?: Worktrees;
  // 「進める」で続きを頼むときだけ渡す。前の実行の worktree で動かす
  reuseWorktree?: Worktree;
};

// worktree で動かすなら、前の実行の worktree か、作業フォルダから新しく作った worktree を返す
async function prepareWorktree(
  task: Task,
  runId: string,
  { worktrees, reuseWorktree }: Pick<RunTaskDeps, "worktrees" | "reuseWorktree">,
): Promise<Worktree | undefined> {
  if (reuseWorktree) {
    // 片付け済みなら、残したブランチから作り直す
    await worktrees?.restore(reuseWorktree);
    return reuseWorktree;
  }
  if (!task.worktree) {
    return undefined;
  }
  if (!worktrees || !task.cwd) {
    throw new Error("worktree で動かすには、作業フォルダの指定が必要です");
  }
  return worktrees.create(task.cwd, runId);
}

export async function runTask(
  task: Task,
  {
    runStore,
    runner,
    memoryStore,
    liveOutput,
    runStops,
    logError = console.error,
    worktrees,
    reuseWorktree,
  }: RunTaskDeps,
  now = new Date(),
  // 巡回から動かすときだけ渡す
  scheduledAt?: Date,
): Promise<Run> {
  const run = await runStore.start(task.id, now, scheduledAt);
  const options: ExecOptions = {
    cwd: task.cwd,
    // スケジュールに保存した環境変数は AI のランナーだけに渡す。ollama の CODEX_HOME などランナーが決めるものは上書きできない
    ...(task.variables && !isCommand(task.agent) && { env: task.variables }),
    ...(liveOutput && { onOutput: (text) => liveOutput.append(run.id, text) }),
    ...(runStops && { signal: runStops.begin(run.id) }),
  };
  let worktree: Worktree | undefined;
  try {
    worktree = await prepareWorktree(task, run.id, { worktrees, reuseWorktree });
    if (worktree) {
      if (reuseWorktree) {
        await runStore.markWorktreeRestored(worktree.path);
      }
      await runStore.setWorktree(run.id, worktree);
      options.cwd = worktree.path;
    }
    // command は AI を介さないので、記憶を添える相手も、記憶を書く相手もいない
    if (isCommand(task.agent) || !memoryStore) {
      liveOutput?.begin(run.id, withStatusInstruction(task.prompt));
      const { output, outcome } = await runner.run(task.prompt, options, task);
      await runStore.succeed(run.id, output, new Date(), outcome);
    } else {
      const prompt = withMemory(task.prompt, await memoryStore.read(task.id));
      liveOutput?.begin(run.id, withStatusInstruction(prompt));
      const { output, outcome } = await runner.run(prompt, options, task);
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
  } finally {
    liveOutput?.clear(run.id);
    runStops?.clear(run.id);
  }
  if (worktree && worktrees) {
    await removeIfUnchanged(worktree, { runStore, worktrees, logError });
  }
  return run;
}

// 受け取る変更が何も残らなかった worktree は、増え続けないよう直後に片付ける。片付けの失敗は実行の結果を変えない
async function removeIfUnchanged(
  worktree: Worktree,
  {
    runStore,
    worktrees,
    logError,
  }: { runStore: JsonRunStore; worktrees: Worktrees; logError: (message: string) => void },
): Promise<void> {
  try {
    const { uncommitted, commits } = await worktrees.pending(worktree);
    if (uncommitted.length > 0 || commits.length > 0) {
      return;
    }
    await worktrees.remove(worktree);
    await runStore.markWorktreeRemoved(worktree.path);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logError(`[reloqui] worktree を片付けられませんでした: ${worktree.path}\n${message}`);
  }
}
