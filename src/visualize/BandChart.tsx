import type { Activity } from "./activity";
import { stateLabels } from "./stateLabels";
import { type BandBar, type BandState, clockLabel, todayBand } from "./todayBand";

const barLabels: Record<BandState, string> = { planned: "予定", waiting: "順番待ち", ...stateLabels };

// まだ終わっていないもの（実行中と、いま待っているもの）には、終わりの時刻を付けない
function barLabel({ state, startedAt, endedAt }: BandBar, now: Date): string {
  const start = `${barLabels[state]} ${clockLabel(startedAt)}`;
  if (state === "planned") {
    return start;
  }
  return endedAt.getTime() === now.getTime() ? `${start}〜` : `${start}〜${clockLabel(endedAt)}`;
}

// 仕事ごとに 1 行の、今日の帯。projectLabelOf が名前を返したときだけ、行に Project の名前を出す
export function BandChart({
  activity,
  now,
  projectLabelOf,
}: {
  activity: Omit<Activity, "timeoutMinutes">;
  now: Date;
  projectLabelOf: (projectId: string | null) => string | undefined;
}) {
  const { rows, nowLeft, ticks } = todayBand(activity, now);
  if (rows.length === 0) {
    return <p className="muted">今日の実行はまだありません</p>;
  }
  return (
    <div className="band">
      <div className="band-scroll">
        <div className="band-rows">
          {rows.map((row) => {
            const project = projectLabelOf(row.projectId);
            // 動いている仕事の行は、題を強調する
            const isRunning = row.bars.some((bar) => bar.state === "running");
            return (
              <div key={row.taskId} className={`band-row ${isRunning ? "on" : ""}`.trimEnd()}>
                <span className="band-label" title={row.title}>
                  <span className="band-title">{row.title}</span>
                  {project && <span className="band-project">{project}</span>}
                </span>
                <div className="band-track">
                  {row.bars.map((bar) => (
                    <span
                      key={bar.id}
                      role="img"
                      className={`band-bar ${bar.state}`}
                      style={{ left: `${bar.left}%`, width: `${bar.width}%` }}
                      title={barLabel(bar, now)}
                      aria-label={barLabel(bar, now)}
                    />
                  ))}
                </div>
              </div>
            );
          })}
          <div className="band-lines" aria-hidden="true">
            {ticks.map((tick) => (
              <span key={tick.label} className="band-tick" style={{ left: `${tick.left}%` }} />
            ))}
            <span className="band-now" style={{ left: `${nowLeft}%` }} />
          </div>
        </div>
      </div>
      <div className="band-axis" aria-hidden="true">
        {ticks.map((tick) => (
          <span key={tick.label} style={{ left: `${tick.left}%` }}>
            {tick.label}
          </span>
        ))}
      </div>
    </div>
  );
}

// 棒の色と模様の意味を、文字で添える
export function BandLegend() {
  return (
    <ul className="band-legend">
      {(Object.keys(barLabels) as BandState[]).map((state) => (
        <li key={state}>
          <span className={`band-swatch ${state}`} aria-hidden="true" />
          {barLabels[state]}
        </li>
      ))}
    </ul>
  );
}
