import { Brain, Save, Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import { renderMarkdown } from "../markdown/renderMarkdown";
import { type MemoryChange, memoryChangeLabel } from "./memoryChangeLabel";

// 次の実行で指示文の前に添える記憶。taskId がなければ（command のタスクなど）何も出さない
export function TaskMemory({ taskId: memoryTaskId, now }: { taskId: string | undefined; now: Date }) {
  // 保存済みの記憶（表示用）と、入力中の記憶
  const [savedMemory, setSavedMemory] = useState<string>();
  const [memoryDraft, setMemoryDraft] = useState("");
  const [memoryMessage, setMemoryMessage] = useState<string>();
  const [lastChange, setLastChange] = useState<MemoryChange>();
  const showMemory = ({ memory, lastChange }: { memory: string; lastChange?: MemoryChange }) => {
    setSavedMemory(memory);
    setMemoryDraft(memory);
    setLastChange(lastChange);
  };

  useEffect(() => {
    setSavedMemory(undefined);
    setMemoryDraft("");
    setLastChange(undefined);
    setMemoryMessage(undefined);
    if (!memoryTaskId) {
      return;
    }
    fetch(`/api/schedules/${memoryTaskId}/memory`)
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then(showMemory)
      .catch(() => setMemoryMessage("記憶を読み込めませんでした"));
  }, [memoryTaskId]);

  const saveMemory = async () => {
    if (!memoryTaskId) {
      return;
    }
    const res = await fetch(`/api/schedules/${memoryTaskId}/memory`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memory: memoryDraft }),
    });
    if (!res.ok) {
      setMemoryMessage("記憶を保存できませんでした");
      return;
    }
    showMemory(await (await fetch(`/api/schedules/${memoryTaskId}/memory`)).json());
    setMemoryMessage(
      memoryDraft.trim() === ""
        ? "記憶を空にしました。次の実行から添えません。"
        : "記憶を保存しました。次の実行から添えます。",
    );
  };

  const undoMemory = async () => {
    if (!memoryTaskId) {
      return;
    }
    const res = await fetch(`/api/schedules/${memoryTaskId}/memory/undo`, { method: "POST" });
    if (!res.ok) {
      setMemoryMessage("記憶を元に戻せませんでした");
      return;
    }
    showMemory(await res.json());
    setMemoryMessage("記憶を元に戻しました。次の実行から戻した内容を添えます。");
  };

  if (!memoryTaskId) {
    return null;
  }
  return (
    <div className="task-memory">
      <h3>
        <Brain size={16} /> 記憶（次の実行で指示文の前に添える）
      </h3>
      {/* 03 からエージェントも記憶を書くので、外から来た文章として消毒して見せる */}
      {savedMemory?.trim() ? (
        <div className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(savedMemory) }} />
      ) : (
        <p className="muted">記憶はありません。</p>
      )}
      <label>
        記憶を編集（Markdown）
        <textarea
          rows={6}
          value={memoryDraft}
          onChange={(e) => setMemoryDraft(e.target.value)}
          placeholder="報告は 3 行以内で書く"
        />
      </label>
      {lastChange && (
        <div className="memory-change">
          <p className="muted">直前の変更：{memoryChangeLabel(lastChange, now)}</p>
          {/* 前後を見比べるので、Markdown にせず文字のまま並べる */}
          <div className="memory-diff">
            <div>
              <span className="field-label">変更前</span>
              <pre>{lastChange.before || "（記憶なし）"}</pre>
            </div>
            <div>
              <span className="field-label">変更後</span>
              <pre>{lastChange.after || "（記憶なし）"}</pre>
            </div>
          </div>
          <button type="button" className="secondary" onClick={undoMemory}>
            <Undo2 size={18} />
            元に戻す
          </button>
        </div>
      )}
      {memoryMessage && <p className="form-notice">{memoryMessage}</p>}
      <div className="actions">
        <button type="button" className="secondary" onClick={saveMemory} disabled={memoryDraft === savedMemory}>
          <Save size={18} />
          記憶を保存
        </button>
      </div>
    </div>
  );
}
