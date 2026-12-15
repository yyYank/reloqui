import { type RefObject, useLayoutEffect, useRef } from "react";
import { type FlowCard, flowMoves } from "./flow";

type Position = { left: number; top: number };

const slide: KeyframeAnimationOptions = { duration: 650, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" };

// 取り直して札の駅や並びが変わったら、前の位置から今の位置へ滑らせる。
// 開いた直後と、scope（選んだ Project）が変わったときは、動かさずに入れ替える
export function useFlowMotion(container: RefObject<HTMLElement | null>, cards: FlowCard[], scope: string): void {
  const last = useRef<{ cards: FlowCard[]; scope: string; positions: Map<string, Position> }>(undefined);

  useLayoutEffect(() => {
    const elements = new Map<string, HTMLElement>();
    const positions = new Map<string, Position>();
    for (const element of container.current?.querySelectorAll<HTMLElement>("[data-card]") ?? []) {
      const key = element.dataset.card as string;
      elements.set(key, element);
      // offset は、動いている途中でも、動き終えたあとの位置を返す
      positions.set(key, { left: element.offsetLeft, top: element.offsetTop });
    }
    const before = last.current;
    last.current = { cards, scope, positions };
    if (!before || before.scope !== scope || isSameLayout(before.cards, cards) || prefersReducedMotion()) {
      return;
    }
    for (const { key, from, entered } of flowMoves(before.cards, cards)) {
      const element = elements.get(key);
      const to = positions.get(key);
      const start = from === undefined ? undefined : before.positions.get(from);
      if (element && to && start && (start.left !== to.left || start.top !== to.top)) {
        const offset = `translate(${start.left - to.left}px, ${start.top - to.top}px)`;
        element.animate([{ transform: offset }, { transform: "none" }], slide);
      }
      if (element && entered) {
        emphasize(element);
      }
    }
  });
}

function isSameLayout(a: FlowCard[], b: FlowCard[]): boolean {
  const layout = (cards: FlowCard[]) => cards.map((card) => `${card.station} ${card.key}`).join("\n");
  return layout(a) === layout(b);
}

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// 実行中に入った札は光らせ、届いた札は結果の印を弾ませる
function emphasize(element: HTMLElement): void {
  if (element.classList.contains("running")) {
    element.animate([{ boxShadow: "0 0 0 0 var(--accent)" }, { boxShadow: "0 0 0 12px transparent" }], {
      duration: 1100,
      easing: "ease-out",
    });
  }
  element
    .querySelector(".flow-result")
    ?.animate(
      [
        { transform: "scale(0.4)", opacity: 0 },
        { transform: "scale(1.2)", opacity: 1, offset: 0.6 },
        { transform: "scale(1)" },
      ],
      { duration: 450, easing: "ease-out" },
    );
}
