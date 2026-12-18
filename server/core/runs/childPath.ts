import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join, resolve } from "node:path";

export type ChildPathOptions = { shimsDir: string; ownBinDir: string; shimsExists: boolean };

// サーバーの PATH は reloqui を起動したときの mise の版で固まっているので、子プロセスには作り直した PATH を渡す。
// mise の shims は、コマンドを動かしたフォルダの mise.toml を読んで版を選ぶ。reloqui 自身の node_modules/.bin は、相対で書かれていても引き継がない
export function childPath(path: string | undefined, { shimsDir, ownBinDir, shimsExists }: ChildPathOptions): string {
  const rest = (path ?? "")
    .split(delimiter)
    .filter((dir) => dir !== "" && resolve(dir) !== ownBinDir && dir !== shimsDir);
  return [...(shimsExists ? [shimsDir] : []), ...rest].join(delimiter);
}

const defaultShimsDir = join(homedir(), ".local", "share", "mise", "shims");

// 実行のたびに shims の有無を確かめる。mise を後から入れても再起動なしで効く
export function defaultChildPathOptions(): ChildPathOptions {
  return {
    shimsDir: defaultShimsDir,
    ownBinDir: join(process.cwd(), "node_modules", ".bin"),
    shimsExists: existsSync(defaultShimsDir),
  };
}
