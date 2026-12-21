import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JsonProjectStore } from "../projects/projectStore";
import { LiveOutput } from "../runs/liveOutput";
import { JsonRunStore } from "../runs/runStore";
import { JsonTaskStore } from "../schedules/taskStore";
import { JsonSettingsStore } from "../settings/settingsStore";
import { SUGGEST_TASK_ID } from "../suggestions/suggestionStore";
import { getActivity } from "./activity";

describe("getActivity", () => {
  let dir: string;
  let taskStore: JsonTaskStore;
  let runStore: JsonRunStore;
  let projectStore: JsonProjectStore;
  let settingsStore: JsonSettingsStore;
  const now = new Date(2026, 10, 27, 12, 0);
  const at = (hours: number, minutes = 0, day = 27) => new Date(2026, 10, day, hours, minutes);
  const activity = (when = now) => getActivity({ taskStore, runStore, projectStore, settingsStore }, when);

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-"));
    taskStore = new JsonTaskStore(join(dir, "tasks.json"));
    runStore = new JsonRunStore(join(dir, "runs.json"));
    projectStore = new JsonProjectStore(join(dir, "projects.json"));
    settingsStore = new JsonSettingsStore(join(dir, "settings.json"));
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

    expect(await activity()).toMatchObject({ running: [{ ...common, agent: "codex" }], today: [], timeoutMinutes: 60 });

    await runStore.succeed(run.id, "終わりました\nRELOQUI_STATUS: done", at(11, 5), "done");

    expect(await activity()).toMatchObject({
      running: [],
      today: [{ ...common, state: "done", finishedAt: at(11, 5).toISOString() }],
      timeoutMinutes: 60,
    });
  });

  // 停止中のタスクと、再開した日の過ぎた予定は、予定にも順番待ちにも出ないことを検証する
  it("停止中のタスクは planned にも queued にも出ない", async () => {
    const later = await taskStore.create({ title: "夕方", prompt: "p", schedule: "18:00" });
    const passed = await taskStore.create({ title: "朝", prompt: "p", schedule: "09:00" });
    await taskStore.pause(later.id);
    await taskStore.pause(passed.id);
    expect(await activity()).toMatchObject({ planned: [], queued: [] });

    await taskStore.resume(later.id, at(11));
    await taskStore.resume(passed.id, at(11));
    expect(await activity()).toMatchObject({ planned: [{ taskId: later.id }], queued: [] });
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

  // 予定の時刻の前は planned、時刻が来てまだ始まっていなければ queued、始まると running だけに入ることを検証する
  it("定期実行は planned から queued、running へ移る", async () => {
    const project = await projectStore.create({ name: "認証基盤", folders: [] });
    const task = await taskStore.create({
      title: "PR の確認",
      prompt: "p",
      schedule: "12:00",
      agent: "codex",
      projectId: project.id,
    });
    const entry = { taskId: task.id, title: "PR の確認", projectId: project.id, scheduledAt: at(12).toISOString() };

    expect(await activity(at(11, 59))).toMatchObject({ planned: [entry], queued: [], running: [] });
    expect(await activity(at(12, 0))).toMatchObject({ planned: [], queued: [entry], running: [] });

    const run = await runStore.start(task.id, at(12, 5));
    expect(await activity(at(12, 6))).toMatchObject({ planned: [], queued: [], running: [{ id: run.id }] });

    // 今日の分をもう動かしたので、どちらにも入らない
    await runStore.succeed(run.id, "ok", at(12, 7), "done");
    expect(await activity(at(12, 8))).toMatchObject({ planned: [], queued: [], running: [] });
  });

  // 巡回が始めた実行は予定の時刻を返し、手動の実行と古い実行は予定の時刻を持たないことを検証する
  it("予定の時刻を残した実行は scheduledAt を返す", async () => {
    const task = await taskStore.create({ title: "棚卸し", prompt: "p" });
    const finished = await runStore.start(task.id, at(9, 20), at(9));
    await runStore.succeed(finished.id, "ok", at(9, 30), "done");
    await runStore.start(task.id, at(11, 5), at(11));
    await runStore.start(task.id, at(11, 30));

    const { running, today } = await activity();

    expect(today.map((run) => run.scheduledAt)).toEqual([at(9).toISOString()]);
    expect(running.map((run) => run.scheduledAt)).toEqual([at(11).toISOString(), undefined]);
    expect(running[1]).not.toHaveProperty("scheduledAt");
  });

  // 途中の出力がある実行だけ、最後の 1 行と届いた時刻が付くことを検証する
  it("実行中の実行に、途中の出力の最後の 1 行を付ける", async () => {
    const task = await taskStore.create({ title: "棚卸し", prompt: "p" });
    const run = await runStore.start(task.id, at(11));
    await runStore.start(task.id, at(11, 1));
    const liveOutput = new LiveOutput();
    liveOutput.append(run.id, "PR を読んでいます\n", at(11, 30));

    const { running } = await getActivity({ taskStore, runStore, projectStore, settingsStore, liveOutput }, now);

    expect(running[0].lastOutput).toEqual({ line: "PR を読んでいます", at: at(11, 30).toISOString() });
    expect(running[1]).not.toHaveProperty("lastOutput");
  });

  // 今日が予定の日でない定期実行と、定期実行でないタスクは、どちらにも入らないことを検証する
  it("今日動かないものは planned にも queued にも入らない", async () => {
    // 2026-11-27 は金曜日
    const monday = { type: "weekly", weekday: 1 } as const;
    await taskStore.create({ title: "月曜（前）", prompt: "p", schedule: "09:00", repeat: monday });
    await taskStore.create({ title: "月曜（後）", prompt: "p", schedule: "15:00", repeat: monday });
    await taskStore.create({ title: "毎月", prompt: "p", schedule: "15:00", repeat: { type: "monthly", day: 1 } });
    await taskStore.create({ title: "手動", prompt: "p" });

    expect(await activity()).toMatchObject({ planned: [], queued: [] });
  });

  // 予定の時刻より前に手動で動かしても、時刻が来ればもう一度動くので、planned に残ることを検証する
  it("予定の時刻より前に手動で動かしても planned に残る", async () => {
    const task = await taskStore.create({ title: "棚卸し", prompt: "p", schedule: "15:00" });
    const run = await runStore.start(task.id, at(10));
    await runStore.succeed(run.id, "ok", at(10, 5), "done");

    expect((await activity()).planned.map((entry) => entry.taskId)).toEqual([task.id]);
  });

  // 動かせなかった分は翌日に持ち越さず、日付が変わると queued から消えて次の予定になることを検証する
  it("日付が変わると queued から消える", async () => {
    await taskStore.create({ title: "棚卸し", prompt: "p", schedule: "11:00" });

    expect((await activity(at(23, 59))).queued).toHaveLength(1);
    expect(await activity(at(0, 0, 28))).toMatchObject({
      queued: [],
      planned: [{ scheduledAt: at(11, 0, 28).toISOString() }],
    });
  });

  // planned は予定の時刻の早い順、queued は巡回が動かす順（登録した順）に並ぶことを検証する
  it("planned は時刻の順、queued は巡回が動かす順に並ぶ", async () => {
    await taskStore.create({ title: "16時", prompt: "p", schedule: "16:00" });
    await taskStore.create({ title: "11時", prompt: "p", schedule: "11:00" });
    await taskStore.create({ title: "15時", prompt: "p", schedule: "15:00" });
    await taskStore.create({ title: "10時", prompt: "p", schedule: "10:00" });

    const { planned, queued } = await activity();

    expect(planned.map((entry) => entry.title)).toEqual(["15時", "16時"]);
    expect(queued.map((entry) => entry.title)).toEqual(["11時", "10時"]);
  });

  // 提案を作る実行の予定も入り、時刻が来た分は定期実行の後ろに 1 件だけ並ぶ。提案がオフなら入らないことを検証する
  it("次の一手の提案の予定も入り、オフなら入らない", async () => {
    await projectStore.create({ name: "認証基盤", folders: [{ name: "", path: dir }] });
    await taskStore.create({ title: "10時", prompt: "p", schedule: "10:00" });
    const settings = await settingsStore.get();
    const times = ["09:00", "11:00", "18:00"];
    await settingsStore.save({ ...settings, suggestions: { enabled: true, times } });

    const on = await activity();
    expect(on.planned).toEqual([
      { taskId: SUGGEST_TASK_ID, title: "次の一手の提案", projectId: null, scheduledAt: at(18).toISOString() },
    ]);
    // 1 回の実行で、過ぎた時刻の分はすべて済むので、いちばん早い時刻で 1 件にする
    expect(on.queued.map(({ title, scheduledAt }) => [title, scheduledAt])).toEqual([
      ["10時", at(10).toISOString()],
      ["次の一手の提案", at(9).toISOString()],
    ]);

    await runStore.start(SUGGEST_TASK_ID, at(11, 1));
    expect((await activity()).queued.map((entry) => entry.title)).toEqual(["10時"]);

    await settingsStore.save({ ...settings, suggestions: { enabled: false, times } });
    expect((await activity()).planned).toEqual([]);
  });

  // 動かせるフォルダがないと提案は作られないので、提案の予定を出さないことを検証する
  it("動かせるフォルダがなければ提案の予定を出さない", async () => {
    await projectStore.create({ name: "採用", folders: [] });

    expect(await activity()).toMatchObject({ planned: [], queued: [] });
  });
});
