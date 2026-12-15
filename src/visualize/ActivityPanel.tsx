import { matchesProject } from "../projects/projectFilter";
import { projectLabel } from "../schedules/folderChoice";
import type { Activity } from "./activity";
import { RunningCards } from "./RunningCards";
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
  return (
    <section className="activity-panel panel" aria-label="進行中の様子">
      <h2>実行中</h2>
      {activity ? (
        <RunningCards
          runs={activity.running.filter((run) => matchesProject(run.projectId, selectedProject))}
          timeoutMinutes={activity.timeoutMinutes}
          now={now}
          projectLabelOf={(projectId) => projectLabel(projectId, projects)}
        />
      ) : (
        <p className="muted">進行中の様子を読み込んでいます</p>
      )}
    </section>
  );
}
