import type { Activity, FinishedState, PlannedRun, RunningRun } from "./activity";

export type FlowStation = "planned" | "queued" | "running" | "arrived";

// 流れの図の札。key は、予定と順番待ちのあいだ・実行中と届いたもののあいだで変わらない
export type FlowCard = { key: string; taskId: string; title: string; projectId: string | null } & (
  | { station: "planned" | "queued"; scheduledAt: string }
  | {
      station: "running";
      runId: string;
      agent: RunningRun["agent"];
      startedAt: string;
      lastOutput?: RunningRun["lastOutput"];
    }
  | { station: "arrived"; state: FinishedState; finishedAt: string }
);

// cards は駅に出す札。count は、出しきれないものも含めた件数
export type Flow = Record<FlowStation, { cards: FlowCard[]; count: number }>;

// 多い日も、Inbox の一覧を押し出しすぎない数にする
const maxWaitingCards = 3;
const maxArrivedCards = 4;

const planKeyPrefix = (taskId: string) => `plan:${taskId}:`;

function waitingStation(station: "planned" | "queued", runs: PlannedRun[]) {
  const cards = runs.slice(0, maxWaitingCards).map(
    ({ taskId, title, projectId, scheduledAt }): FlowCard => ({
      key: `${planKeyPrefix(taskId)}${scheduledAt}`,
      station,
      taskId,
      title,
      projectId,
      scheduledAt,
    }),
  );
  return { cards, count: runs.length };
}

// 札をどの駅に置くかを決める
export function flowOf({ planned, queued, running, today }: Activity): Flow {
  const arrived = [...today].sort((a, b) => b.finishedAt.localeCompare(a.finishedAt)).slice(0, maxArrivedCards);
  return {
    planned: waitingStation("planned", planned),
    queued: waitingStation("queued", queued),
    running: {
      cards: running.map(({ id, taskId, title, projectId, agent, startedAt, lastOutput }) => ({
        key: `run:${id}`,
        station: "running",
        runId: id,
        taskId,
        title,
        projectId,
        agent,
        startedAt,
        lastOutput,
      })),
      count: running.length,
    },
    arrived: {
      cards: arrived.map(({ id, taskId, title, projectId, state, finishedAt }) => ({
        key: `run:${id}`,
        station: "arrived",
        taskId,
        title,
        projectId,
        state,
        finishedAt,
      })),
      count: today.length,
    },
  };
}

export function cardsOf(flow: Flow): FlowCard[] {
  return [flow.planned, flow.queued, flow.running, flow.arrived].flatMap((station) => station.cards);
}

// from は、取り直す前に同じ仕事の札があった位置の key。entered は、いまの駅に入ったばかりかどうか
export type FlowMove = { key: string; from?: string; entered: boolean };

// 取り直す前と後の札をくらべて、どの位置から動かすかを決める。
// 実行が始まると予定の札は消えて実行の札になるので、同じ仕事の消えた札を、1 枚ずつ前の位置として使う
export function flowMoves(before: FlowCard[], after: FlowCard[]): FlowMove[] {
  const afterKeys = new Set(after.map((card) => card.key));
  const gone = before.filter((card) => !afterKeys.has(card.key));
  return after.map((card) => {
    const same = before.find((b) => b.key === card.key);
    if (same) {
      return { key: card.key, from: same.key, entered: same.station !== card.station };
    }
    const index = card.key.startsWith("run:")
      ? gone.findIndex((b) => b.key.startsWith(planKeyPrefix(card.taskId)))
      : -1;
    const from = index === -1 ? undefined : gone.splice(index, 1)[0].key;
    return { key: card.key, from, entered: true };
  });
}
