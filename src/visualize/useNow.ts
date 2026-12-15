import { useEffect, useState } from "react";

// 経過時間を進めるための、1 秒ごとに変わる現在の時刻
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
