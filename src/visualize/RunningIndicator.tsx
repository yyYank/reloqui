import type { Activity } from "./activity";
import { elapsedLabel, elapsedMs } from "./elapsed";
import { useNow } from "./useNow";

// メニューの下に出す、実行中の印。動いていることは必ず見えるように、Project の切り替えに関係なくすべての実行を数える
export function RunningIndicator({ activity, now }: { activity: Activity | undefined; now: Date }) {
  const [first, ...rest] = activity?.running ?? [];
  return (
    <a href="#/inbox" className={`running-indicator ${first ? "on" : ""}`}>
      <span className={`running-indicator-mark ${first ? "spinning" : ""}`} aria-hidden="true" />
      <span className="running-indicator-body">
        <span className="running-indicator-title">{first?.title ?? (activity ? "待機中" : "確認中")}</span>
        {first && (
          <span className="running-indicator-meta">
            {`実行中 ${elapsedLabel(elapsedMs(first.startedAt, now))}`}
            {rest.length > 0 && `・ほか ${rest.length} 件`}
          </span>
        )}
      </span>
    </a>
  );
}

// 1 秒ごとの描き直しを、メニュー全体に広げない
export function LiveRunningIndicator({ activity }: { activity: Activity | undefined }) {
  return <RunningIndicator activity={activity} now={useNow()} />;
}
