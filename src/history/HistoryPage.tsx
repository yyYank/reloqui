import { Clock } from "lucide-react";
import { useEffect, useState } from "react";
import { PastAnswers } from "../answers/PastAnswers";
import { renderMarkdown } from "../markdown/renderMarkdown";
import { ALL_PROJECTS, matchesProject } from "../projects/projectFilter";
import { projectLabel } from "../schedules/folderChoice";
import { type WorktreeView, WorktreeInfo } from "../worktree/WorktreeInfo";
import { runTimeLabel } from "./runTimeLabel";

type HistoryState = "running" | "done" | "needs-review" | "failed";

type HistoryEntry = {
  id: string;
  title: string;
  state: HistoryState;
  archived: boolean;
  body: string;
  // 属する Project。null は未分類
  projectId: string | null;
  // worktree で動いた実行の、ブランチと場所
  worktree?: WorktreeView;
  startedAt: string;
  finishedAt?: string;
};

const stateLabels: Record<HistoryState, string> = {
  running: "実行中",
  done: "完了",
  "needs-review": "要確認",
  failed: "失敗",
};

export function HistoryPage({
  selectedProject,
  projects,
  title = "History",
  emptyMessage = "まだ実行の記録はありません。",
  include = () => true,
}: {
  selectedProject: string;
  projects: { id: string; name: string }[];
  title?: string;
  emptyMessage?: string;
  // Failure のように、実行の記録の一部だけを出すときに使う
  include?: (entry: HistoryEntry) => boolean;
}) {
  const [allEntries, setEntries] = useState<HistoryEntry[]>();
  const entries = allEntries?.filter((entry) => include(entry) && matchesProject(entry.projectId, selectedProject));
  const [selectedId, setSelectedId] = useState<string>();
  const now = new Date();
  const selected = entries?.find((entry) => entry.id === selectedId) ?? entries?.[0];

  // 実行中のものが終わると状態が変わるので、定期的に取り直す
  useEffect(() => {
    const load = () =>
      fetch("/api/history")
        .then((res) => res.json())
        .then(setEntries)
        .catch(() => setEntries([]));
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <>
      <section className="inbox-list panel">
        <h1>
          {title} <span className="count">{entries?.length ?? 0}</span>
        </h1>
        {entries?.length === 0 && <p className="muted empty">{emptyMessage}</p>}
        <ul>
          {entries?.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                className={`inbox-row ${entry.id === selected?.id ? "selected" : ""}`}
                onClick={() => setSelectedId(entry.id)}
              >
                <span className="kind-icon">
                  <Clock size={22} />
                </span>
                <span className="inbox-row-body">
                  <span className="inbox-row-head">
                    <span className="inbox-row-title">{entry.title}</span>
                    <time>{runTimeLabel(entry.startedAt, entry.finishedAt, now)}</time>
                  </span>
                  <span className="badges">
                    <span className={`status ${entry.state}`}>{stateLabels[entry.state]}</span>
                    {entry.archived && <span className="status archived">アーカイブ済み</span>}
                    {selectedProject === ALL_PROJECTS && (
                      <span className="status project">{projectLabel(entry.projectId, projects)}</span>
                    )}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="inbox-detail panel">
        {selected && (
          <>
            <div className="detail-head">
              <span className="kind-icon large">
                <Clock size={28} />
              </span>
              <div>
                <h2>{selected.title}</h2>
                <p className="muted">実行：{runTimeLabel(selected.startedAt, selected.finishedAt, now)}</p>
              </div>
            </div>
            <div className="badges">
              <span className={`status ${selected.state}`}>{stateLabels[selected.state]}</span>
              {selected.archived && <span className="status archived">アーカイブ済み</span>}
            </div>
            {selected.worktree && <WorktreeInfo key={selected.id} runId={selected.id} worktree={selected.worktree} />}
            <div className="summary">
              <h3>出力</h3>
              {selected.body ? (
                <div className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(selected.body) }} />
              ) : (
                <p>{selected.state === "running" ? "実行中です。" : "出力はありません。"}</p>
              )}
              {selected.state !== "running" && <PastAnswers key={selected.id} runId={selected.id} />}
            </div>
          </>
        )}
      </section>
    </>
  );
}
