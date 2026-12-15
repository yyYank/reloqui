import { matchesProject } from "../projects/projectFilter";
import { projectLabel } from "../schedules/folderChoice";
import type { Activity } from "./activity";
import { FlowDiagram } from "./FlowDiagram";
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
  return (
    <section className="activity-panel panel" aria-label="進行中の様子">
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
        />
      ) : (
        <p className="muted">進行中の様子を読み込んでいます</p>
      )}
    </section>
  );
}
