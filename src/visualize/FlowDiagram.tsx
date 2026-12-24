import { Fragment, useRef } from "react";
import { AgentIcon } from "../AgentIcon";
import type { Activity } from "./activity";
import { clockLabel } from "./todayBand";
import { ElapsedRing } from "./ElapsedRing";
import { elapsedLabel, elapsedMs, ringRatio } from "./elapsed";
import { cardsOf, type FlowCard, type FlowStation, flowOf } from "./flow";
import { LiveOutputLine } from "./LiveOutputLine";
import { stateLabels } from "./stateLabels";
import { useFlowMotion } from "./useFlowMotion";

const stations: { station: FlowStation; label: string; empty: string }[] = [
  { station: "planned", label: "予定", empty: "今日の予定はありません" },
  { station: "queued", label: "順番待ち", empty: "待っているものはありません" },
  { station: "running", label: "実行中", empty: "動いているものはありません" },
  { station: "arrived", label: "届いたもの", empty: "まだ届いていません" },
];

function waitLabel(scheduledAt: string, now: Date): string {
  const minutes = Math.floor(elapsedMs(scheduledAt, now) / 60_000);
  return minutes < 1 ? "1分未満待ち" : `${minutes}分待ち`;
}

function CardStatus({ card, now, timeoutMinutes }: { card: FlowCard; now: Date; timeoutMinutes: number }) {
  switch (card.station) {
    case "planned":
      return <span>{clockLabel(new Date(card.scheduledAt))}</span>;
    case "queued":
      return <span className="flow-wait">{waitLabel(card.scheduledAt, now)}</span>;
    case "running":
      return <span>{`${elapsedLabel(elapsedMs(card.startedAt, now))} ／ ${timeoutMinutes}分で打ち切り`}</span>;
    case "arrived":
      return (
        <>
          <span className={`flow-result ${card.state}`}>{stateLabels[card.state]}</span>
          <span>{`${clockLabel(new Date(card.finishedAt))} に終了`}</span>
        </>
      );
  }
}

// 仕事の札が「予定 → 順番待ち → 実行中 → 届いたもの」を流れていく図。scope が変わったときは、札を動かさずに入れ替える
export function FlowDiagram({
  activity,
  now,
  scope,
  projectLabelOf,
  stoppingIds,
  onStop,
}: {
  activity: Activity;
  now: Date;
  scope: string;
  projectLabelOf: (projectId: string | null) => string;
  // 停止を頼んで、まだ終わっていない実行
  stoppingIds: string[];
  onStop: (run: { id: string; title: string }) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const flow = flowOf(activity);
  useFlowMotion(ref, cardsOf(flow), scope);
  // 何も動いていなければ画面を止めておくので、粒を流すのは実行中のものがあるあいだだけ
  const isFlowing = (from: FlowStation) => flow.running.count > 0 && flow[from].count > 0;

  return (
    <div className="flow-scroll">
      <div className="flow" ref={ref}>
        {stations.map(({ station, label, empty }, index) => {
          const { cards, count } = flow[station];
          const previous = stations[index - 1]?.station;
          return (
            <Fragment key={station}>
              {previous && <div className={`flow-pipe ${isFlowing(previous) ? "flowing" : ""}`} aria-hidden="true" />}
              <section className={`flow-station ${station}`}>
                <h3>
                  {label} <span>{count}</span>
                </h3>
                {count === 0 && <p>{empty}</p>}
                <ul>
                  {cards.map((card) => (
                    <li key={card.key} data-card={card.key} className={`activity-card ${card.station}`}>
                      {card.station === "running" && (
                        <ElapsedRing ratio={ringRatio(elapsedMs(card.startedAt, now), activity.timeoutMinutes)} />
                      )}
                      <div className="activity-card-body">
                        <strong title={card.title}>
                          {card.station === "running" && <AgentIcon agent={card.agent} />}
                          {card.title}
                        </strong>
                        <span className="activity-card-meta">
                          <span className="activity-project">{projectLabelOf(card.projectId)}</span>
                          <CardStatus card={card} now={now} timeoutMinutes={activity.timeoutMinutes} />
                        </span>
                        {card.station === "running" && card.lastOutput && (
                          <span className="live-output">
                            <LiveOutputLine line={card.lastOutput.line} />
                            <span>{`最後の出力から ${elapsedLabel(elapsedMs(card.lastOutput.at, now))}`}</span>
                          </span>
                        )}
                      </div>
                      {card.station === "running" && (
                        <button
                          type="button"
                          className="activity-stop"
                          aria-label={`「${card.title}」を停止`}
                          disabled={stoppingIds.includes(card.runId)}
                          onClick={() => onStop({ id: card.runId, title: card.title })}
                        >
                          {stoppingIds.includes(card.runId) ? "停止しています" : "停止"}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {station !== "arrived" && count > cards.length && <p>{`ほか ${count - cards.length} 件`}</p>}
              </section>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
