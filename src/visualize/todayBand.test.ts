import { describe, expect, it } from "vitest";
import type { Activity, FinishedRun, RunningRun } from "./activity";
import { todayBand } from "./todayBand";

const at = (hours: number, minutes = 0, seconds = 0, day = 27) => new Date(2026, 10, day, hours, minutes, seconds);

const finished = (id: string, taskId: string, start: Date, end: Date, state: FinishedRun["state"] = "done") => ({
  id,
  taskId,
  title: `仕事 ${taskId}`,
  projectId: null,
  state,
  startedAt: start.toISOString(),
  finishedAt: end.toISOString(),
});

const running = (id: string, taskId: string, start: Date): RunningRun => ({
  id,
  taskId,
  title: `仕事 ${taskId}`,
  projectId: null,
  agent: "codex",
  startedAt: start.toISOString(),
});

// 予定と順番待ちは、渡さなければないものとする
const band = (part: Partial<Activity>, now: Date) =>
  todayBand({ planned: [], queued: [], running: [], today: [], ...part }, now);

describe("todayBand", () => {
  // 今日の実行がなければ行を出さないことを検証する
  it("実行がなければ行がない", () => {
    expect(band({ running: [], today: [] }, at(12)).rows).toEqual([]);
  });

  // 同じ仕事が今日 2 回動いたら 1 行に棒を 2 本出し、行は最初に動いた順に並ぶことを検証する
  it("仕事ごとに 1 行にまとめ、最初に動いた順に並べる", () => {
    const result = band(
      {
        running: [running("r3", "a", at(11))],
        today: [finished("r1", "a", at(9), at(9, 10)), finished("r2", "b", at(8), at(8, 10), "failed")],
      },
      at(11, 30),
    );

    expect(result.rows.map((row) => [row.taskId, row.bars.map((bar) => [bar.id, bar.state])])).toEqual([
      ["b", [["r2", "failed"]]],
      [
        "a",
        [
          ["r1", "done"],
          ["r3", "running"],
        ],
      ],
    ]);
  });

  // 横の範囲は、最初の実行の 10 分前から現在の 10 分先までで、棒の位置と長さがかかった時間に合うことを検証する
  it("棒の位置と幅が時刻とかかった時間に合う", () => {
    // 範囲は 8:00〜12:00 の 240 分
    const result = band({ running: [], today: [finished("r1", "a", at(8, 10), at(8, 34))] }, at(11, 50));

    expect(result.rows[0].bars[0].left).toBeCloseTo((10 / 240) * 100);
    expect(result.rows[0].bars[0].width).toBeCloseTo((24 / 240) * 100);
    expect(result.nowLeft).toBeCloseTo((230 / 240) * 100);
  });

  // 動き始めたばかりの日でも、最低 2 時間ぶんの幅を取ることを検証する
  it("範囲が短いときは 2 時間ぶんの幅を取る", () => {
    // 範囲は 8:50〜10:50 の 120 分
    const result = band({ running: [running("r1", "a", at(9))], today: [] }, at(9, 12));

    expect(result.rows[0].bars[0].left).toBeCloseTo((10 / 120) * 100);
    expect(result.rows[0].bars[0].width).toBeCloseTo((12 / 120) * 100);
    expect(result.nowLeft).toBeCloseTo((22 / 120) * 100);
  });

  // 実行中の棒は、現在の時刻が進むと伸びることを検証する
  it("実行中の棒は現在まで伸びる", () => {
    const activity = { running: [running("r1", "a", at(9))], today: [] };

    const before = band(activity, at(9, 10)).rows[0].bars[0];
    const after = band(activity, at(9, 20)).rows[0].bars[0];

    expect(after.left).toBe(before.left);
    expect(after.width).toBeGreaterThan(before.width);
  });

  // 数秒で終わった実行も、見える最小の幅で出ることを検証する
  it("数秒で終わった実行も最小の幅で出る", () => {
    const result = band({ running: [], today: [finished("r1", "a", at(1), at(1, 0, 2))] }, at(22));

    expect(result.rows[0].bars[0].width).toBe(0.5);
  });

  // 日付をまたいで動いている実行は、今日の 0 時から先だけを出すことを検証する
  it("昨日から動いている実行は 0 時から出す", () => {
    const result = band({ running: [running("r1", "a", at(23, 50, 0, 26))], today: [] }, at(0, 12));

    expect(result.rows[0].bars[0].left).toBe(0);
    expect(result.rows[0].bars[0].width).toBeCloseTo((12 / 120) * 100);
  });

  // 目盛りは切りのよい時刻に付き、1 日ぶんの長さでも多くなりすぎないことを検証する
  it("目盛りは切りのよい時刻に 8 つまで付く", () => {
    const short = band({ running: [running("r1", "a", at(9))], today: [] }, at(9, 12));
    expect(short.ticks.map((tick) => tick.label)).toEqual(["9:00", "9:30", "10:00", "10:30"]);

    const long = band({ running: [], today: [finished("r1", "a", at(0, 5), at(0, 6))] }, at(23, 40));
    expect(long.ticks.length).toBeLessThanOrEqual(8);
    expect(long.ticks.every((tick) => tick.left >= 0 && tick.left <= 100)).toBe(true);
  });
});

describe("todayBand（予定と待った時間）", () => {
  const plan = (taskId: string, scheduledAt: Date) => ({
    taskId,
    title: `仕事 ${taskId}`,
    projectId: null,
    scheduledAt: scheduledAt.toISOString(),
  });
  const statesOf = (part: Partial<Activity>, now: Date) =>
    band(part, now).rows.map((row) => [row.taskId, row.bars.map((bar) => bar.state)]);

  // これから動く予定が、予定の時刻の位置に決まった幅の枠で出て、横の範囲も予定が入るまで広がることを検証する
  it("予定を予定の時刻の位置に出す", () => {
    // 範囲は 8:50〜14:10 の 320 分
    const result = band({ planned: [plan("a", at(14))], running: [running("r1", "b", at(9))] }, at(9, 10));
    const planned = result.rows[1].bars[0];

    expect(planned.state).toBe("planned");
    expect(planned.left).toBeCloseTo((310 / 320) * 100);
    expect(planned.width).toBe(1.5);
  });

  // 実行がまだなくても、予定があれば帯が出ることを検証する
  it("予定だけでも行が出る", () => {
    expect(statesOf({ planned: [plan("a", at(14))] }, at(9))).toEqual([["a", ["planned"]]]);
  });

  // 順番待ちのものは、予定の時刻から現在まで伸びる斜線になることを検証する
  it("順番待ちは予定の時刻から現在まで伸びる", () => {
    // 範囲は 8:50〜10:50 の 120 分
    const result = band({ queued: [plan("a", at(9))] }, at(9, 24));

    expect(result.rows[0].bars).toMatchObject([{ state: "waiting" }]);
    expect(result.rows[0].bars[0].left).toBeCloseTo((10 / 120) * 100);
    expect(result.rows[0].bars[0].width).toBeCloseTo((24 / 120) * 100);
  });

  // 実行が始まると、待った時間の斜線は開始の時刻で止まり、続けて実行の棒が伸びることを検証する
  it("待って始まった実行は、斜線の続きに実行の棒を出す", () => {
    const waited = { ...running("r1", "a", at(9, 20)), scheduledAt: at(9).toISOString() };

    const [wait, run] = band({ running: [waited] }, at(9, 40)).rows[0].bars;

    expect([wait.state, run.state]).toEqual(["waiting", "running"]);
    expect(wait.left + wait.width).toBeCloseTo(run.left);
    expect(wait.width).toBeCloseTo((20 / 120) * 100);
  });

  // 待ちが 1 分に満たない実行と、予定の時刻を持たない実行（手動・古い実行）には斜線が出ないことを検証する
  it("待たずに始まった実行には斜線を出さない", () => {
    const soon = { ...finished("r1", "a", at(9, 0, 59), at(9, 10)), scheduledAt: at(9).toISOString() };

    expect(statesOf({ today: [soon, finished("r2", "b", at(9, 5), at(9, 10))] }, at(10))).toEqual([
      ["a", ["done"]],
      ["b", ["done"]],
    ]);
  });

  // 今日もう動いた仕事の次の予定は、同じ行に並ぶことを検証する
  it("同じ仕事の予定と実行は同じ行に出す", () => {
    expect(statesOf({ planned: [plan("a", at(14))], today: [finished("r1", "a", at(9), at(9, 5))] }, at(10))).toEqual([
      ["a", ["done", "planned"]],
    ]);
  });
});
