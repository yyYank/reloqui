import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { childPath } from "./childPath";

const options = { shimsDir: "/mise/shims", ownBinDir: "/reloqui/node_modules/.bin", shimsExists: true };

describe("childPath", () => {
  // 作業フォルダの mise.toml に合う版で動くよう、shims を先頭に置き、reloqui 自身の node_modules/.bin を外すことを検証する
  it("shims を先頭に置き、reloqui の node_modules/.bin を外す", () => {
    expect(childPath("/reloqui/node_modules/.bin:/mise/installs/node/25/bin:/usr/bin", options)).toBe(
      "/mise/shims:/mise/installs/node/25/bin:/usr/bin",
    );
  });

  // PATH の途中にすでに shims があっても、先頭の 1 つだけにすることを検証する
  it("shims を重ねない", () => {
    expect(childPath("/usr/bin:/mise/shims", options)).toBe("/mise/shims:/usr/bin");
  });

  // pnpm exec が入れる ./node_modules/.bin のような相対の書き方でも、reloqui のフォルダを指すなら外すことを検証する
  it("相対で書かれた reloqui の node_modules/.bin も外す", () => {
    const ownBinDir = join(process.cwd(), "node_modules", ".bin");
    expect(childPath("./node_modules/.bin:/usr/bin", { ...options, ownBinDir })).toBe("/mise/shims:/usr/bin");
  });

  // shims のフォルダがない環境では shims を足さず、node_modules/.bin だけを外すことを検証する
  it("shims がなければ足さない", () => {
    expect(childPath("/reloqui/node_modules/.bin:/usr/bin", { ...options, shimsExists: false })).toBe("/usr/bin");
  });
});
