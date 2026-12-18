import type { Runner } from "./runTask";

// Settings の variable を、CLI を動かすときの環境変数に足す。保存し直したら再起動なしで効くよう、実行のたびに読み直す。
// ランナー自身が決める環境変数（ollama の CODEX_HOME など）は createCliAgent が後から重ねるので、こちらでは上書きできない
export function withVariables(runner: Runner, variables: () => Promise<Record<string, string> | undefined>): Runner {
  return {
    run: async (prompt, options, task) => {
      const env = await variables();
      return runner.run(prompt, env ? { ...options, env: { ...options.env, ...env } } : options, task);
    },
  };
}
