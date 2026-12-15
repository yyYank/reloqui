import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JsonProjectStore } from "../projects/projectStore";
import { JsonRunStore } from "../runs/runStore";
import { JsonTaskStore } from "../schedules/taskStore";
import { SUGGEST_TASK_ID } from "../suggestions/suggestionStore";
import { getActivity } from "./activity";

describe("getActivity", () => {
  let dir: string;
  let taskStore: JsonTaskStore;
  let runStore: JsonRunStore;
  let projectStore: JsonProjectStore;
  const now = new Date(2026, 10, 27, 12, 0);
  const at = (hours: number, minutes = 0, day = 27) => new Date(2026, 10, day, hours, minutes);
  const activity = () => getActivity({ taskStore, runStore, projectStore }, now);

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-"));
    taskStore = new JsonTaskStore(join(dir, "tasks.json"));
    runStore = new JsonRunStore(join(dir, "runs.json"));
    projectStore = new JsonProjectStore(join(dir, "projects.json"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // 実行中は running に、終わると running から消えて today に入ることを検証する
  it("実行中の実行は running に、終わると today に移る", async () => {
    const project = await projectStore.create({ name: "認証基盤", folders: [] });
    const task = await taskStore.create({ title: "PR の確認", prompt: "p", agent: "codex", projectId: project.id });
    const run = await runStore.start(task.id, at(11));
    const common = {
      id: run.id,
      taskId: task.id,
      title: "PR の確認",
      projectId: project.id,
      startedAt: at(11).toISOString(),
    };

    expect(await activity()).toEqual({ running: [{ ...common, agent: "codex" }], today: [], timeoutMinutes: 30 });

    await runStore.succeed(run.id, "終わりました\nRELOQUI_STATUS: done", at(11, 5), "done");

    expect(await activity()).toEqual({
      running: [],
      today: [{ ...common, state: "done", finishedAt: at(11, 5).toISOString() }],
      timeoutMinutes: 30,
    });
  });

  // 手動の実行と巡回の実行が重なったとき、どちらも running に入ることを検証する。ランナーの指定がないタスクは claude で動く
  it("重なった実行は running に 2 件入る", async () => {
    const task = await taskStore.create({ title: "棚卸し", prompt: "p" });
    await runStore.start(task.id, at(11));
    await runStore.start(task.id, at(11, 1));

    expect((await activity()).running.map((run) => run.agent)).toEqual(["claude", "claude"]);
  });

  // today は手元の時刻で今日始まった実行だけで、アーカイブ済みも含み、結果が 3 つに分かれることを検証する
  it("today には今日始まった実行だけが、アーカイブ済みも含めて入る", async () => {
    const task = await taskStore.create({ title: "棚卸し", prompt: "p" });
    const yesterday = await runStore.start(task.id, at(23, 59, 26));
    await runStore.succeed(yesterday.id, "ok", at(0, 5), "done");
    const done = await runStore.start(task.id, at(0, 0));
    await runStore.succeed(done.id, "ok", at(0, 1), "done");
    await runStore.archive(done.id);
    const review = await runStore.start(task.id, at(1));
    await runStore.succeed(review.id, "ok", at(1, 1), "needs-review");
    const failed = await runStore.start(task.id, at(2));
    await runStore.fail(failed.id, "異常終了", at(2, 1));

    expect((await activity()).today.map(({ id, state }) => [id, state])).toEqual([
      [done.id, "done"],
      [review.id, "needs-review"],
      [failed.id, "failed"],
    ]);
  });

  // 削除されたタスクの実行は題が「削除されたタスク」で未分類に、提案を作った実行は題が「次の一手の提案」になることを検証する
  it("削除されたタスクと提案を作った実行の題を決める", async () => {
    await runStore.start("deleted", at(11));
    await runStore.start(SUGGEST_TASK_ID, at(11));

    expect((await activity()).running).toMatchObject([
      { title: "削除されたタスク", projectId: null, agent: null },
      { title: "次の一手の提案", projectId: null, agent: "codex" },
    ]);
  });

  // 数秒ごとに取り直しても重くないように、実行の本文（出力・エラー）を含まないことを検証する
  it("実行の本文を含まない", async () => {
    const task = await taskStore.create({ title: "棚卸し", prompt: "p" });
    const succeeded = await runStore.start(task.id, at(10));
    await runStore.succeed(succeeded.id, "ひみつの出力", at(10, 1), "done");
    const failed = await runStore.start(task.id, at(11));
    await runStore.fail(failed.id, "ひみつのエラー", at(11, 1));

    const result = await activity();

    expect(result.today).toHaveLength(2);
    expect(JSON.stringify(result)).not.toContain("ひみつ");
  });
});
