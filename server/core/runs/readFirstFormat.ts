// ollama ランナーで先に動かしたコマンドの出力を、モデルに渡す前に整える。
// JSON の日本語は符号（ラ など）のままだと小さいモデルには読めないので、読み直して書き出すことで日本語に戻す。
// 文字列の置き換えで戻すと、本文の中の \ や " を壊しうるので使わない
export function formatReadFirst(stdout: string): string {
  try {
    return JSON.stringify(JSON.parse(stdout), null, 2);
  } catch {
    return stdout;
  }
}
