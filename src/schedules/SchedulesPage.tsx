import { Calendar, Plus } from "lucide-react";
import { type SubmitEvent, useEffect, useState } from "react";
import { type LastRun, lastRunLabel } from "./lastRunLabel";

type AgentName = "claude" | "codex";

type ScheduleEntry = {
  id: string;
  title: string;
  prompt: string;
  schedule: string;
  agent: AgentName;
  cwd?: string;
  lastRun?: LastRun;
};

const emptyForm = { title: "", prompt: "", schedule: "09:00", agent: "codex" as AgentName, cwd: "" };

export function SchedulesPage() {
  const [schedules, setSchedules] = useState<ScheduleEntry[]>();
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState<string>();
  const now = new Date();

  const load = () =>
    fetch("/api/schedules")
      .then((res) => res.json())
      .then(setSchedules)
      .catch(() => setSchedules([]));

  useEffect(() => {
    load();
  }, []);

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(undefined);
    const res = await fetch("/api/schedules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (!res.ok) {
      setError((await res.json()).error ?? "登録できませんでした");
      return;
    }
    setForm(emptyForm);
    await load();
  };

  return (
    <>
      <section className="schedule-list panel">
        <h1>
          Schedules <span className="count">{schedules?.length ?? 0}</span>
        </h1>
        {schedules?.length === 0 && <p className="muted empty">まだ定期実行はありません。</p>}
        <ul>
          {schedules?.map((entry) => (
            <li key={entry.id} className="schedule-row">
              <span className="kind-icon">
                <Calendar size={22} />
              </span>
              <span className="schedule-row-body">
                <span className="inbox-row-head">
                  <span className="inbox-row-title">{entry.title}</span>
                  <span className="agent-badge">{entry.agent}</span>
                </span>
                <span className="inbox-row-excerpt">
                  毎日 {entry.schedule}・{entry.cwd || "ホーム"}
                </span>
                <span className="inbox-row-excerpt">前回：{lastRunLabel(entry.lastRun, now)}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="schedule-form panel">
        <h2>新しい定期実行</h2>
        <form onSubmit={submit}>
          <label>
            名前
            <input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Notion看板の同期"
            />
          </label>
          <label>
            指示文
            <textarea
              rows={6}
              value={form.prompt}
              onChange={(e) => setForm({ ...form, prompt: e.target.value })}
              placeholder="NotionのタスクとGitHubのPR・Issueを確認し、ステータスを同期して"
            />
          </label>
          <div className="form-row">
            <label>
              時刻（毎日）
              <input
                type="time"
                value={form.schedule}
                onChange={(e) => setForm({ ...form, schedule: e.target.value })}
              />
            </label>
            <label>
              エージェント
              <select value={form.agent} onChange={(e) => setForm({ ...form, agent: e.target.value as AgentName })}>
                <option value="codex">codex</option>
                <option value="claude">claude</option>
              </select>
            </label>
          </div>
          <label>
            作業フォルダ
            <input
              value={form.cwd}
              onChange={(e) => setForm({ ...form, cwd: e.target.value })}
              placeholder="空ならホーム"
            />
          </label>
          {error && <p className="form-error">{error}</p>}
          <div className="actions">
            <button type="submit" className="primary">
              <Plus size={18} />
              登録する
            </button>
          </div>
        </form>
      </section>
    </>
  );
}
