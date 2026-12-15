import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RunningRun } from "./activity";
import { RunningIndicator } from "./RunningIndicator";

const run = (id: string, title: string, projectId: string | null): RunningRun => ({
  id,
  taskId: id,
  title,
  projectId,
  agent: "codex",
  startedAt: "2026-11-27T09:00:00.000Z",
});

const render = (running: RunningRun[] | undefined) =>
  renderToStaticMarkup(
    <RunningIndicator
      activity={running && { planned: [], queued: [], running, today: [], timeoutMinutes: 30 }}
      now={new Date("2026-11-27T09:03:12.000Z")}
    />,
  );

describe("RunningIndicator", () => {
  // 実行中の題と経過時間が出て、押すと Inbox に移ることを検証する
  it("実行中の題と経過時間を出し、Inbox へのリンクにする", () => {
    const html = render([run("a", "PR の確認", null)]);

    expect(html).toContain('href="#/inbox"');
    expect(html).toContain("PR の確認");
    expect(html).toContain("実行中 3分12秒");
    expect(html).not.toContain("ほか");
  });

  // 2 件以上あるときは、Project に関係なく残りの件数を出すことを検証する
  it("2 件以上あるときは、ほか N 件と出す", () => {
    const html = render([run("a", "PR の確認", "p1"), run("b", "同期", "p2"), run("c", "棚卸し", null)]);

    expect(html).toContain("PR の確認");
    expect(html).toContain("ほか 2 件");
  });

  // 実行中の実行がないときは待機中と出し、印を回さないことを検証する
  it("実行中の実行がなければ待機中と出し、印を回さない", () => {
    const html = render([]);

    expect(html).toContain("待機中");
    expect(html).not.toContain("spinning");
  });

  // 様子が分からないとき（読み込み中・取得できないとき）に、待機中と言い切らないことを検証する
  it("様子が取れていないときは、待機中と出さない", () => {
    const html = render(undefined);

    expect(html).toContain("確認中");
    expect(html).not.toContain("待機中");
  });
});
