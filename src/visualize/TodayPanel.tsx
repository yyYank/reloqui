import { ALL_PROJECTS, matchesProject } from "../projects/projectFilter";
import { projectLabel } from "../schedules/folderChoice";
import type { Activity } from "./activity";
import { BandChart, BandLegend } from "./BandChart";
import { useNow } from "./useNow";

// Inbox の一覧の下に出す、今日の帯。Project の切り替えに従う
export function TodayPanel({
  activity,
  selectedProject,
  projects,
}: {
  activity: Activity;
  selectedProject: string;
  projects: { id: string; name: string }[];
}) {
  const now = useNow();
  const selected = (run: { projectId: string | null }) => matchesProject(run.projectId, selectedProject);
  return (
    <section className="today-panel panel" aria-label="今日の実行">
      <div className="today-head">
        <h2>今日</h2>
        <BandLegend />
      </div>
      <BandChart
        activity={{
          planned: activity.planned.filter(selected),
          queued: activity.queued.filter(selected),
          running: activity.running.filter(selected),
          today: activity.today.filter(selected),
        }}
        now={now}
        projectLabelOf={(id) => (selectedProject === ALL_PROJECTS ? projectLabel(id, projects) : undefined)}
      />
    </section>
  );
}
