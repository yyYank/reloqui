// @vitest-environment jsdom
import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBump } from "./useBump";

// React に、テストの中で描いていることを伝える
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Count({ value, enabled }: { value: number; enabled: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useBump(ref, value, enabled);
  return <span ref={ref}>{value}</span>;
}

describe("useBump", () => {
  let root: Root;
  let animate: ReturnType<typeof vi.fn>;
  let reduced: boolean;

  beforeEach(() => {
    root = createRoot(document.createElement("div"));
    reduced = false;
    // jsdom にはアニメーションと matchMedia がないので、呼ばれたかだけを記録する
    animate = vi.fn();
    HTMLElement.prototype.animate = animate as unknown as HTMLElement["animate"];
    window.matchMedia = ((query: string) => ({ matches: reduced && query.includes("reduce") })) as never;
  });

  afterEach(() => {
    act(() => root.unmount());
  });

  const show = (value: number, enabled = true) => act(() => root.render(<Count value={value} enabled={enabled} />));

  // 件数は、変わった瞬間だけ弾ませ、出した直後と同じ数のままのときは動かさないことを検証する
  it("件数が変わったときだけ弾ませる", () => {
    show(2);
    show(2);
    expect(animate).not.toHaveBeenCalled();

    show(3);
    expect(animate).toHaveBeenCalledTimes(1);
  });

  // Visualize がオフのとき（enabled が false）は、件数が変わっても動かさないことを検証する
  it("オフのときは動かさない", () => {
    show(2, false);
    show(3, false);

    expect(animate).not.toHaveBeenCalled();
  });

  // 「視差効果を減らす」を選んでいるときは、件数が変わっても動かさないことを検証する
  it("視差効果を減らすときは動かさない", () => {
    reduced = true;
    show(2);
    show(3);

    expect(animate).not.toHaveBeenCalled();
  });
});
