import { useState } from "react";
import { matchesProject } from "../projects/projectFilter";
import { projectLabel } from "../schedules/folderChoice";
import type { Activity } from "./activity";
import { FlowDiagram } from "./FlowDiagram";
import { stopRun } from "./stopRun";
import { useNow } from "./useNow";

// Inbox の一覧の上に出す、進行中の様子。Project の切り替えに従う
export function ActivityPanel({
  activity,
  selectedProject,
  projects,
}: {
  activity: Activity | undefined;
  selectedProject: string;
  projects: { id: string; name: string }[];
}) {
  const now = useNow();
  const selected = (run: { projectId: string | null }) => matchesProject(run.projectId, selectedProject);
  // 止まった実行は実行中から消えるので、頼んだ ID は残したままでよい
  const [stoppingIds, setStoppingIds] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const stop = async ({ id, title }: { id: string; title: string }) => {
    if (!window.confirm(`実行中の「${title}」を停止しますか？途中までの変更は元に戻りません。`)) {
      return;
    }
    setError(undefined);
    setStoppingIds((ids) => [...ids, id]);
    const result = await stopRun(id);
    if (!result.ok) {
      setStoppingIds((ids) => ids.filter((stoppingId) => stoppingId !== id));
      setError(`「${title}」を停止できませんでした：${result.message}`);
    }
  };
  return (
    <section className="activity-panel panel" aria-label="進行中の様子">
      {error && <p className="form-error">{error}</p>}
      {activity ? (
        <FlowDiagram
          activity={{
            ...activity,
            planned: activity.planned.filter(selected),
            queued: activity.queued.filter(selected),
            running: activity.running.filter(selected),
            today: activity.today.filter(selected),
          }}
          now={now}
          scope={selectedProject}
          projectLabelOf={(projectId) => projectLabel(projectId, projects)}
          stoppingIds={stoppingIds}
          onStop={stop}
        />
      ) : (
        <p className="muted">進行中の様子を読み込んでいます</p>
      )}
    </section>
  );
}
