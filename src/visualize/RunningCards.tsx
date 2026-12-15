import type { RunningRun } from "./activity";
import { ElapsedRing } from "./ElapsedRing";
import { elapsedLabel, elapsedMs, ringRatio } from "./elapsed";

export function RunningCards({
  runs,
  timeoutMinutes,
  now,
  projectLabelOf,
}: {
  runs: RunningRun[];
  timeoutMinutes: number;
  now: Date;
  projectLabelOf: (projectId: string | null) => string;
}) {
  if (runs.length === 0) {
    return <p className="muted">動いているものはありません</p>;
  }
  return (
    <ul className="running-cards">
      {runs.map((run) => {
        const elapsed = elapsedMs(run.startedAt, now);
        return (
          <li key={run.id} className="activity-card running">
            <ElapsedRing ratio={ringRatio(elapsed, timeoutMinutes)} />
            <div className="activity-card-body">
              <strong>{run.title}</strong>
              <span className="activity-card-meta">
                <span className="activity-project">{projectLabelOf(run.projectId)}</span>
                <span>{`${elapsedLabel(elapsed)} ／ ${timeoutMinutes}分で打ち切り`}</span>
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
