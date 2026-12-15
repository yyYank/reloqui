import { type RefObject, useLayoutEffect, useRef } from "react";

// 件数が変わった瞬間だけ弾ませ、変わったことに気づけるようにする。出した直後と、同じ数のままのときは動かさない
export function useBump(ref: RefObject<HTMLElement | null>, value: unknown, enabled: boolean): void {
  const previous = useRef(value);
  useLayoutEffect(() => {
    if (previous.current === value) {
      return;
    }
    previous.current = value;
    if (enabled && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      ref.current?.animate(
        [{ transform: "scale(1)" }, { transform: "scale(1.55)", offset: 0.35 }, { transform: "scale(1)" }],
        { duration: 500, easing: "ease-out" },
      );
    }
  }, [value]);
}
