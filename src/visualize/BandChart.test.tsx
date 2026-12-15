import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Activity } from "./activity";
import { BandChart, BandLegend } from "./BandChart";

const now = new Date(2026, 10, 27, 12, 0);
const failed: Activity["today"][number] = {
  id: "r1",
  taskId: "a",
  title: "Issue の棚卸し",
  projectId: "p1",
  state: "failed",
  startedAt: new Date(2026, 10, 27, 11, 0).toISOString(),
  finishedAt: new Date(2026, 10, 27, 11, 12).toISOString(),
};

const render = (today: Activity["today"], label: string | undefined, queued: Activity["queued"] = []) =>
  renderToStaticMarkup(
    <BandChart activity={{ planned: [], queued, running: [], today }} now={now} projectLabelOf={() => label} />,
  );

describe("BandChart", () => {
  // 今日の実行がないときは帯を出さず、ないことを文字で伝えることを検証する
  it("今日の実行がなければ、まだありませんと出す", () => {
    const html = render([], undefined);

    expect(html).toContain("今日の実行はまだありません");
    expect(html).not.toContain("band-row");
  });

  // 棒の結果と時刻が、色だけでなく文字でも分かることを検証する
  it("棒に結果と時刻の文字を添える", () => {
    expect(render([failed], undefined)).toContain("失敗 11:00〜11:12");
  });

  // 「すべて」で見ているとき（Project の名前を渡したとき）だけ、行に Project の名前が出ることを検証する
  it("Project の名前を渡すと行に出す", () => {
    expect(render([failed], "認証基盤")).toContain("認証基盤");
    expect(render([failed], undefined)).not.toContain("認証基盤");
  });

  // 順番待ちの斜線と、凡例の「予定」「順番待ち」が文字で分かることを検証する
  it("順番待ちと凡例を文字で出す", () => {
    const scheduledAt = new Date(2026, 10, 27, 11, 40).toISOString();
    const html = render([], undefined, [{ taskId: "b", title: "同期", projectId: null, scheduledAt }]);
    const legend = renderToStaticMarkup(<BandLegend />);

    expect(html).toContain("順番待ち 11:40〜");
    expect(legend).toContain("予定");
    expect(legend).toContain("順番待ち");
  });

  // 実行中の棒がある行だけ、どの仕事が動いているかが分かるように強調し、その棒に光を流す印が付くことを検証する
  it("実行中の行を強調する", () => {
    const running = { ...failed, id: "r2", taskId: "b", title: "同期", agent: "codex" };
    const html = renderToStaticMarkup(
      <BandChart
        activity={{ planned: [], queued: [], running: [running], today: [failed] }}
        now={now}
        projectLabelOf={() => undefined}
      />,
    );

    expect(html.match(/class="band-row on"/g)).toHaveLength(1);
    expect(html).toMatch(/class="band-row on"><span class="band-label" title="同期"/);
    expect(html.match(/class="band-bar running"/g)).toHaveLength(1);
  });
});
