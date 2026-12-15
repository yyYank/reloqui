import { useLayoutEffect, useRef } from "react";

// 途中の出力の最後の 1 行。外から来た文章なので、文字として出す。
// 行が入れ替わったときだけ浮かび上がらせ、開いた直後や同じ行のままのときは動かさない
export function LiveOutputLine({ line }: { line: string }) {
  const ref = useRef<HTMLElement>(null);
  const previous = useRef(line);

  useLayoutEffect(() => {
    if (previous.current === line) {
      return;
    }
    previous.current = line;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      ref.current?.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 350 });
    }
  }, [line]);

  return (
    <code ref={ref} className="live-output-line" title={line}>
      {line}
    </code>
  );
}
