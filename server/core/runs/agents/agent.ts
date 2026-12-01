import { type Exec, type ExecOptions, execWithStdin } from "../exec";

// AI に指示文を渡し、返ってきた文章を受け取る
export interface Agent {
  ask(prompt: string, options: ExecOptions): Promise<string>;
}

// 指示文は stdin で渡す。argv に入れると - 始まりの指示文がオプションとして解釈される
// env を渡すと、CLI を動かすときの環境変数に足す
export function createCliAgent(
  command: string,
  args: string[],
  exec: Exec = execWithStdin,
  env?: Record<string, string>,
): Agent {
  return {
    ask: async (prompt, options) =>
      (await exec(command, args, prompt, env ? { ...options, env: { ...options.env, ...env } } : options)).stdout,
  };
}
