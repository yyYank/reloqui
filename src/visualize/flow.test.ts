import { describe, expect, it } from "vitest";
import type { Activity } from "./activity";
import { cardsOf, flowMoves, flowOf } from "./flow";

const iso = (hours: number, minutes = 0) => new Date(2026, 10, 27, hours, minutes).toISOString();
const base = (taskId: string) => ({ taskId, title: `仕事 ${taskId}`, projectId: null });
const plan = (taskId: string, scheduledAt = iso(9)) => ({ ...base(taskId), scheduledAt });
const running = (id: string, taskId: string) => ({ ...base(taskId), id, agent: "codex", startedAt: iso(9) });
const finished = (id: string, taskId: string, finishedAt = iso(10)) => ({
  ...base(taskId),
  id,
  state: "done" as const,
  startedAt: iso(9),
  finishedAt,
});
const activity = (part: Partial<Activity>): Activity => ({
  planned: [],
  queued: [],
  running: [],
  today: [],
  timeoutMinutes: 30,
  ...part,
});
const moves = (before: Partial<Activity>, after: Partial<Activity>) =>
  flowMoves(cardsOf(flowOf(activity(before))), cardsOf(flowOf(activity(after))));

describe("flowOf", () => {
  // 予定・順番待ち・実行中・終わった実行が、それぞれの駅に置かれることを検証する
  it("状態ごとの駅に札を置く", () => {
    const flow = flowOf(
      activity({
        planned: [plan("a")],
        queued: [plan("b")],
        running: [running("r1", "c")],
        today: [finished("r2", "d")],
      }),
    );

    expect(
      Object.entries(flow).map(([station, { cards, count }]) => [station, cards.map((c) => c.taskId), count]),
    ).toEqual([
      ["planned", ["a"], 1],
      ["queued", ["b"], 1],
      ["running", ["c"], 1],
      ["arrived", ["d"], 1],
    ]);
  });

  // 届いたものは、終わった時刻の新しい順に 4 件までで、件数は全部を数えることを検証する
  it("届いたものは新しい 4 件まで", () => {
    const today = [10, 14, 12, 11, 13].map((hours) => finished(`r${hours}`, `t${hours}`, iso(hours)));

    const { arrived } = flowOf(activity({ today }));

    expect(arrived.cards.map((card) => card.taskId)).toEqual(["t14", "t13", "t12", "t11"]);
    expect(arrived.count).toBe(5);
  });

  // 予定と順番待ちが多い日は、先に動く 3 件だけを札にし、件数は全部を数えることを検証する
  it("予定と順番待ちは先の 3 件まで", () => {
    const many = ["a", "b", "c", "d", "e"].map((id) => plan(id));

    const flow = flowOf(activity({ planned: many, queued: many }));

    expect(flow.planned.cards.map((card) => card.taskId)).toEqual(["a", "b", "c"]);
    expect(flow.planned.count).toBe(5);
    expect(flow.queued.cards).toHaveLength(3);
    expect(flow.queued.count).toBe(5);
  });
});

describe("flowMoves", () => {
  // 予定 → 順番待ち → 実行中 → 届いたもの と駅が変わるたびに、前の札の位置から動かすことを検証する
  it("同じ仕事の札を、前の駅の位置から動かす", () => {
    const [toQueued] = moves({ planned: [plan("a")] }, { queued: [plan("a")] });
    expect(toQueued).toEqual({ key: toQueued.key, from: toQueued.key, entered: true });

    const [toRunning] = moves({ queued: [plan("a")] }, { running: [running("r1", "a")] });
    expect(toRunning.from).toBe(toQueued.key);
    expect(toRunning.entered).toBe(true);

    const [toArrived] = moves({ running: [running("r1", "a")] }, { today: [finished("r1", "a")] });
    expect(toArrived).toEqual({ key: toRunning.key, from: toRunning.key, entered: true });
  });

  // 取り直すあいだに始まって終わった短い実行も、予定や順番待ちの位置から届いたものへ動くことを検証する
  it("すぐ終わった実行は、順番待ちから届いたものへ直接動く", () => {
    const [move] = moves({ queued: [plan("a")] }, { today: [finished("r1", "a")] });

    expect(move.from).toBeDefined();
    expect(move.entered).toBe(true);
  });

  // 手動の実行のように予定や順番待ちを通らない実行は、前の位置を持たずに実行中へ出ることを検証する。
  // 同じ仕事の予定が残っているときは、予定の札を動かさない
  it("予定を通らずに始まった実行は、その場に出る", () => {
    const result = moves({ planned: [plan("a")] }, { planned: [plan("a")], running: [running("r1", "a")] });

    expect(result.find((move) => move.entered)).toMatchObject({ from: undefined });
    expect(result.find((move) => !move.entered)?.from).toBeDefined();
  });

  // 1 つの予定の札からは、1 つの実行の札だけが動くことを検証する
  it("1 つの札の位置から 2 つの札を動かさない", () => {
    const result = moves({ queued: [plan("a")] }, { running: [running("r1", "a"), running("r2", "a")] });

    expect(result.filter((move) => move.from !== undefined)).toHaveLength(1);
  });
});
