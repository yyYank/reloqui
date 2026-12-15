// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiveOutputLine } from "./LiveOutputLine";

// React に、テストの中で描いていることを伝える
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("LiveOutputLine", () => {
  let container: HTMLDivElement;
  let root: Root;
  let animate: ReturnType<typeof vi.fn>;
  let reduced: boolean;

  beforeEach(() => {
    container = document.createElement("div");
    root = createRoot(container);
    reduced = false;
    // jsdom にはアニメーションと matchMedia がないので、呼ばれたかだけを記録する
    animate = vi.fn();
    HTMLElement.prototype.animate = animate as unknown as HTMLElement["animate"];
    window.matchMedia = ((query: string) => ({ matches: reduced && query.includes("reduce") })) as never;
  });

  afterEach(() => {
    act(() => root.unmount());
  });

  const show = (line: string) => act(() => root.render(<LiveOutputLine line={line} />));

  // 外から来た文章なので文字として出し、点滅する入力位置の印を付けることを検証する
  it("最後の 1 行を文字として出し、入力位置の印を付ける", () => {
    show("<b>PR</b> を読んでいます");

    const code = container.querySelector("code.live-output-line");
    expect(code?.textContent).toBe("<b>PR</b> を読んでいます");
    expect(code?.querySelector("b")).toBeNull();
    expect(code?.getAttribute("title")).toBe("<b>PR</b> を読んでいます");
  });

  // 開いた直後と、同じ行のまま描き直したときは動かさず、行が入れ替わったときだけ浮かび上がらせることを検証する
  it("行が入れ替わったときだけ動かす", () => {
    show("1 行目");
    show("1 行目");
    expect(animate).not.toHaveBeenCalled();

    show("2 行目");
    expect(animate).toHaveBeenCalledTimes(1);
  });

  // 「視差効果を減らす」を選んでいるときは、行が入れ替わっても動かさないことを検証する
  it("視差効果を減らすときは動かさない", () => {
    reduced = true;
    show("1 行目");
    show("2 行目");

    expect(animate).not.toHaveBeenCalled();
    expect(container.textContent).toBe("2 行目");
  });
});
