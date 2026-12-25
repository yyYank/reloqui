// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PastAnswers } from "./PastAnswers";

// React に、テストの中で描いていることを伝える
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("PastAnswers", () => {
  let container: HTMLDivElement;
  let root: Root;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    container = document.createElement("div");
    root = createRoot(container);
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    act(() => root.render(<PastAnswers runId="run-1" />));
  });

  afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  });

  const reply = (body: unknown, ok = true) => fetchMock.mockResolvedValueOnce({ ok, json: async () => body });
  const button = () => container.querySelector("button");
  const press = () => act(async () => button()?.click());

  // 開いただけでは取得せず、押すたびに 1 件ずつ古いほうへ取得して下に足し、なくなればボタンを消すことを検証する
  it("押すたびに 1 つ前の回答を下に足す", async () => {
    expect(button()?.textContent).toBe("前の回答を見る");
    expect(fetchMock).not.toHaveBeenCalled();

    reply({ answer: { body: "全員分の一覧", at: "2026-12-25T03:44:00.000Z" }, hasMore: true });
    await press();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/runs/run-1/answers?before=1");

    reply({ answer: { body: "最初の全文", at: "2026-12-25T03:43:00.000Z" }, hasMore: false });
    await press();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/runs/run-1/answers?before=2");

    const bodies = [...container.querySelectorAll(".markdown")].map((e) => e.textContent?.trim());
    expect(bodies).toEqual(["全員分の一覧", "最初の全文"]);
    expect(button()).toBeNull();
  });

  // 前の回答がない実行では、ないことを文字で伝えてボタンを消すことを検証する
  it("前の回答がなければ、ないと伝える", async () => {
    reply({ answer: null, hasMore: false });
    await press();

    expect(container.textContent).toContain("前の回答はありません");
    expect(button()).toBeNull();
  });

  // 取得に失敗したら失敗を見せ、もう一度押せるようボタンを残すことを検証する
  it("取得に失敗したら、もう一度押せる", async () => {
    reply({ error: "x" }, false);
    await press();

    expect(container.textContent).toContain("前の回答を取得できませんでした");
    expect(button()?.disabled).toBe(false);
  });
});
