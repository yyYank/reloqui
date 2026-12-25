import { History } from "lucide-react";
import { useState } from "react";
import { renderMarkdown } from "../markdown/renderMarkdown";

type PastAnswer = { body: string; at: string };
type PastAnswerPage = { answer: PastAnswer | null; hasMore: boolean };

// 同じ実行の中の、前の回答。最新の回答は上に出ているので、押すたびに 1 件ずつ古いほうへ取得して下に足す
export function PastAnswers({ runId }: { runId: string }) {
  const [answers, setAnswers] = useState<PastAnswer[]>([]);
  const [hasMore, setHasMore] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const loadOne = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/runs/${runId}/answers?before=${answers.length + 1}`);
      if (!res.ok) {
        throw new Error("failed to load");
      }
      const { answer, hasMore: more } = (await res.json()) as PastAnswerPage;
      if (answer) {
        setAnswers([...answers, answer]);
      }
      setHasMore(more);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="past-answers">
      {answers.map((answer, index) => (
        <section key={answer.at} className="past-answer">
          <h3>
            {index + 1} つ前の回答 <time className="muted">{new Date(answer.at).toLocaleString("ja-JP")}</time>
          </h3>
          <div className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(answer.body) }} />
        </section>
      ))}
      {!hasMore && answers.length === 0 && <p className="muted">前の回答はありません。</p>}
      {failed && <p className="form-error">前の回答を取得できませんでした。</p>}
      {hasMore && (
        <button type="button" className="secondary" disabled={busy} onClick={loadOne}>
          <History size={16} />
          前の回答を見る
        </button>
      )}
    </div>
  );
}
