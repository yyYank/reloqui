import { renderMarkdown } from "../markdown/renderMarkdown";
import { type LastRun, lastRunLabel } from "./lastRunLabel";

// 前回の実行の結果。失敗ならエラーを、成功なら本文を出す
export function LastRunSection({ lastRun, now }: { lastRun: LastRun | undefined; now: Date }) {
  return (
    <div className="last-run">
      <h3>前回の実行：{lastRunLabel(lastRun, now)}</h3>
      {/* 失敗のエラーは CLI の生の出力なので、そのまま等幅で見せる */}
      {lastRun?.body &&
        (lastRun.status === "failed" ? (
          <pre className="failed">{lastRun.body}</pre>
        ) : (
          <div className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(lastRun.body) }} />
        ))}
    </div>
  );
}
