import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Activity, RunningRun } from "./activity";
import { FlowDiagram } from "./FlowDiagram";

const run = (id: string, title: string): RunningRun => ({
  id,
  taskId: id,
  title,
  projectId: "p1",
  agent: "codex",
  startedAt: "2026-11-27T09:00:00.000Z",
});
const plan = (taskId: string, scheduledAt: string) => ({
  taskId,
  title: `仕事 ${taskId}`,
  projectId: null,
  scheduledAt,
});

const render = (part: Partial<Activity>, stoppingIds: string[] = []) =>
  renderToStaticMarkup(
    <FlowDiagram
      activity={{ planned: [], queued: [], running: [], today: [], timeoutMinutes: 30, ...part }}
      now={new Date("2026-11-27T09:03:12.000Z")}
      scope="all"
      projectLabelOf={() => "認証基盤"}
      stoppingIds={stoppingIds}
      onStop={() => {}}
    />,
  );

describe("FlowDiagram", () => {
  // 実行中の実行 1 件につき札が 1 枚出て、題・Project の名前・経過時間・打ち切りまでの分が文字で分かることを検証する
  it("実行中の実行を 1 件 1 枚の札で出す", () => {
    const html = render({ running: [run("a", "PR の確認"), run("b", "Issue の棚卸し")] });

    expect(html.match(/<li /g)).toHaveLength(2);
    expect(html).toContain("PR の確認");
    expect(html).toContain("Issue の棚卸し");
    expect(html).toContain("認証基盤");
    expect(html).toContain("3分12秒 ／ 30分で打ち切り");
  });

  // 停止のボタンは実行中の札にだけ出て、頼んだあとは終わるまで押せないことを検証する
  it("実行中の札にだけ停止のボタンを出す", () => {
    const html = render(
      {
        running: [run("a", "PR の確認"), run("b", "同期")],
        queued: [plan("c", "2026-11-27T09:00:00.000Z")],
        today: [{ ...run("r", "棚卸し"), state: "done", finishedAt: "2026-11-27T09:01:00.000Z" }],
      },
      ["b"],
    );

    expect(html.match(/<button/g)).toHaveLength(2);
    expect(html).toContain('aria-label="「PR の確認」を停止"');
    expect(html.match(/disabled=""/g)).toHaveLength(1);
    expect(html).toContain("停止しています");
  });

  // 途中の出力がある札にだけ最後の 1 行と届いてからの時間が出て、HTML として解釈されないことを検証する
  it("途中の出力の最後の 1 行を、文字として出す", () => {
    const line = "<img src=x onerror=alert(1)> を読んでいます";
    const html = render({
      running: [{ ...run("a", "PR の確認"), lastOutput: { line, at: "2026-11-27T09:03:00.000Z" } }, run("b", "同期")],
    });

    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt; を読んでいます");
    expect(html).not.toContain("<img src=x");
    expect(html.match(/最後の出力から 12秒/g)).toHaveLength(1);
    expect(html.match(/class="live-output"/g)).toHaveLength(1);
  });

  // 空の駅には、空であることを文字で出すことを検証する
  it("空の駅には空であることを文字で出す", () => {
    const html = render({});

    expect(html).toContain("今日の予定はありません");
    expect(html).toContain("待っているものはありません");
    expect(html).toContain("動いているものはありません");
    expect(html).toContain("まだ届いていません");
  });

  // 順番待ちは待っている分、届いたものは結果が文字で分かり、出しきれない予定は「ほか N 件」になることを検証する
  it("待っている分・結果・ほか N 件を文字で出す", () => {
    const html = render({
      planned: ["a", "b", "c", "d", "e"].map((id) => plan(id, "2026-11-27T10:00:00.000Z")),
      queued: [plan("f", "2026-11-27T08:50:00.000Z"), plan("g", "2026-11-27T09:03:00.000Z")],
      today: [{ ...run("r", "同期"), state: "failed", finishedAt: "2026-11-27T09:01:00.000Z" }],
    });

    expect(html).toContain("ほか 2 件");
    expect(html).toContain("13分待ち");
    expect(html).toContain("1分未満待ち");
    expect(html).toContain("失敗");
  });

  // 線の粒は、実行中のものがあり、先へ流れるものがあるあいだだけ流れることを検証する。何も動いていなければ画面は止まっている
  it("何も動いていなければ、予定があっても線の粒を流さない", () => {
    const planned = [plan("a", "2026-11-27T10:00:00.000Z")];

    expect(render({ planned })).not.toContain("flowing");
    expect(render({ planned, running: [run("r", "同期")] }).match(/flowing/g)).toHaveLength(2);
  });

  // 実行中の札に、エージェントが claude か codex と分かるときだけアイコンが出ることを検証する
  it("実行中の札にエージェントのアイコンを出す", () => {
    const html = render({ running: [run("a", "PR の確認"), { ...run("b", "Issue の棚卸し"), agent: null }] });

    expect(html.match(/src="\/icons\/codex.svg"/g)).toHaveLength(1);
  });
});
