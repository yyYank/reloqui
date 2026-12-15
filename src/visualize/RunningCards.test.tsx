import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RunningRun } from "./activity";
import { RunningCards } from "./RunningCards";

const run = (id: string, title: string): RunningRun => ({
  id,
  taskId: id,
  title,
  projectId: "p1",
  agent: "codex",
  startedAt: "2026-11-27T09:00:00.000Z",
});

const render = (runs: RunningRun[]) =>
  renderToStaticMarkup(
    <RunningCards
      runs={runs}
      timeoutMinutes={30}
      now={new Date("2026-11-27T09:03:12.000Z")}
      projectLabelOf={() => "認証基盤"}
    />,
  );

describe("RunningCards", () => {
  // 実行中の実行 1 件につき札が 1 枚出て、題・Project の名前・経過時間・打ち切りまでの分が文字で分かることを検証する
  it("実行中の実行を 1 件 1 枚の札で出す", () => {
    const html = render([run("a", "PR の確認"), run("b", "Issue の棚卸し")]);

    expect(html.match(/<li/g)).toHaveLength(2);
    expect(html).toContain("PR の確認");
    expect(html).toContain("Issue の棚卸し");
    expect(html).toContain("認証基盤");
    expect(html).toContain("3分12秒 ／ 30分で打ち切り");
  });

  // 実行中の実行がないときは、空であることを文字で伝えることを検証する
  it("実行中の実行がなければ、動いているものはありませんと出す", () => {
    expect(render([])).toContain("動いているものはありません");
  });
});
