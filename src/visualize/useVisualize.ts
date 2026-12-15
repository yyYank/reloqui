import { useEffect, useState } from "react";

// 切り替えの状態はサーバーに保存するので、別のブラウザで開いても同じになる
export function useVisualize(): { visualize: boolean; toggle: () => Promise<void> } {
  const [visualize, setVisualize] = useState(false);
  useEffect(() => {
    fetch("/api/settings/visualize")
      .then((res) => res.json())
      .then((body: { visualize: boolean }) => setVisualize(body.visualize))
      .catch(() => setVisualize(false));
  }, []);
  const toggle = async () => {
    const res = await fetch("/api/settings/visualize", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visualize: !visualize }),
    }).catch(() => undefined);
    if (res?.ok) {
      setVisualize(!visualize);
    }
  };
  return { visualize, toggle };
}
