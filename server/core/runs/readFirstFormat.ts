// ollama ランナーで先に動かしたコマンドの出力を、モデルに渡す前に整える。いまは何もせずに通す
export function formatReadFirst(stdout: string): string {
  return stdout;
}
