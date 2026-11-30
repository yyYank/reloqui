import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { writeFile } from "node:fs/promises";
import { JsonSettingsStore } from "./settingsStore";

describe("JsonSettingsStore", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // 何も保存していなければ、次の一手の提案はオンで 09:00 と 18:00、許可するコマンドは初期の一覧になることを検証する
  it("保存前は初期値を返す", async () => {
    const store = new JsonSettingsStore(join(dir, "settings.json"));

    expect(await store.get()).toEqual({
      suggestions: { enabled: true, times: ["09:00", "18:00"] },
      commands: { allowed: ["git pull", "git fetch", "ls", "mkdir -p", "mv"] },
    });
  });

  // 保存した設定を読み出せることを検証する
  it("保存した設定を返す", async () => {
    const store = new JsonSettingsStore(join(dir, "settings.json"));
    const settings = { suggestions: { enabled: false, times: ["12:00"] }, commands: { allowed: ["git pull"] } };

    await store.save(settings);

    expect(await store.get()).toEqual(settings);
  });

  // 許可するコマンドが無い古い設定ファイルは、許可するコマンドを初期の一覧で補うことを検証する
  it("古い設定には許可するコマンドの初期値を補う", async () => {
    const path = join(dir, "settings.json");
    await writeFile(path, JSON.stringify({ suggestions: { enabled: false, times: ["12:00"] } }));

    expect(await new JsonSettingsStore(path).get()).toEqual({
      suggestions: { enabled: false, times: ["12:00"] },
      commands: { allowed: ["git pull", "git fetch", "ls", "mkdir -p", "mv"] },
    });
  });
});
