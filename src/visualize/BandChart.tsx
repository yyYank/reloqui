import type { Activity } from "./activity";
import { type BandBar, clockLabel, todayBand } from "./todayBand";

const stateLabels: Record<BandBar["state"], string> = {
  running: "実行中",
  done: "完了",
  "needs-review": "要確認",
  failed: "失敗",
};

function barLabel({ state, startedAt, endedAt }: BandBar): string {
  return `${stateLabels[state]} ${clockLabel(startedAt)}〜${state === "running" ? "" : clockLabel(endedAt)}`;
}

// 仕事ごとに 1 行の、今日の帯。projectLabelOf が名前を返したときだけ、行に Project の名前を出す
export function BandChart({
  activity,
  now,
  projectLabelOf,
}: {
  activity: Pick<Activity, "running" | "today">;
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
            return (
              <div key={row.taskId} className="band-row">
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
                      title={barLabel(bar)}
                      aria-label={barLabel(bar)}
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
      {(Object.keys(stateLabels) as BandBar["state"][]).map((state) => (
        <li key={state}>
          <span className={`band-swatch ${state}`} aria-hidden="true" />
          {stateLabels[state]}
        </li>
      ))}
    </ul>
  );
}
