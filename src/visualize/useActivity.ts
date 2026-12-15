import { useEffect, useState } from "react";
import type { Activity } from "./activity";

const reloadMs = 5_000;

// 進行中の様子を 5 秒ごとに取り直す。enabled が false のあいだは取り直さない。
// 取得できなかったときは古い様子を見せ続けず、undefined にする
export function useActivity(enabled: boolean): Activity | undefined {
  const [activity, setActivity] = useState<Activity>();
  useEffect(() => {
    if (!enabled) {
      return;
    }
    let active = true;
    const load = () =>
      fetch("/api/activity")
        .then((res) => (res.ok ? res.json() : undefined))
        .catch(() => undefined)
        .then((next: Activity | undefined) => active && setActivity(next));
    load();
    const timer = setInterval(load, reloadMs);
    return () => {
      active = false;
      clearInterval(timer);
      setActivity(undefined);
    };
  }, [enabled]);
  return activity;
}
