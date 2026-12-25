import { Calendar, Copy, Pause, Play, Plus, RotateCcw, Save, Trash2, X } from "lucide-react";
import { type SubmitEvent, useEffect, useState } from "react";
import { AgentIcon } from "../AgentIcon";
import { defaultProjectId, matchesProject } from "../projects/projectFilter";
import { type ProjectOption, projectLabel } from "./folderChoice";
import { LastRunSection } from "./LastRunSection";
import { lastRunLabel } from "./lastRunLabel";
import { type Repeat, repeatLabel, weekdayNames } from "./repeatLabel";
import { duplicateForm, emptyForm, isCommand, type ScheduleEntry, toForm, toRequest } from "./scheduleForm";
import { TaskFields } from "./TaskFields";
import { TaskMemory } from "./TaskMemory";

function defaultRepeat(type: Repeat["type"]): Repeat {
  if (type === "weekly") {
    return { type, weekday: 1 };
  }
  if (type === "monthly") {
    return { type, day: 1 };
  }
  return { type };
}

export function SchedulesPage({ selectedProject }: { selectedProject: string }) {
  const [allSchedules, setSchedules] = useState<ScheduleEntry[]>();
  const schedules = allSchedules?.filter((entry) => matchesProject(entry.projectId, selectedProject));
  const newForm = () => ({ ...emptyForm, projectId: defaultProjectId(selectedProject) });
  const [form, setForm] = useState(newForm);
  const [error, setError] = useState<string>();
  const [editingId, setEditingId] = useState<string>();
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  // 登録済みのパスと同じでも、直接入力を選んだら入力欄を出したままにする
  const [customFolder, setCustomFolder] = useState(false);
  const [notice, setNotice] = useState<string>();
  const now = new Date();

  // 切り替えで Project を選び直したら、新規登録のフォームの Project もそれに合わせる
  useEffect(() => {
    if (!editingId) {
      setForm((current) => ({ ...current, projectId: defaultProjectId(selectedProject) }));
    }
  }, [selectedProject]);

  const load = () =>
    fetch("/api/schedules")
      .then((res) => res.json())
      .then(setSchedules)
      .catch(() => setSchedules([]));

  // 実行中の状態や結果が変わるので、定期的に取り直す
  useEffect(() => {
    fetch("/api/projects")
      .then((res) => res.json())
      .then(setProjects)
      .catch(() => setProjects([]));
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, []);

  const editing = schedules?.find((entry) => entry.id === editingId);
  // command のタスクは AI を介さないので、記憶を持たない。保存済みのランナーで決める（API と同じ）
  const memoryTaskId = editing && !isCommand(editing.agent) ? editing.id : undefined;

  const startEdit = (entry: ScheduleEntry) => {
    setEditingId(entry.id);
    setCustomFolder(false);
    setForm(toForm(entry));
    setError(undefined);
    setNotice(undefined);
  };

  const reset = () => {
    setEditingId(undefined);
    setCustomFolder(false);
    setForm(newForm());
    setError(undefined);
    setNotice(undefined);
  };

  // 編集中の内容を引き継いだ新規登録のフォームに切り替える
  const duplicate = () => {
    setEditingId(undefined);
    setForm(duplicateForm(form));
    setError(undefined);
    setNotice("複製しました。内容を直して「登録する」で保存してください。");
  };

  const runNow = async () => {
    if (!editingId) {
      return;
    }
    setError(undefined);
    const res = await fetch(`/api/schedules/${editingId}/run`, { method: "POST" });
    if (!res.ok) {
      setError("実行を始められませんでした");
      return;
    }
    setNotice("実行を始めました。結果は Inbox に届きます。");
    await load();
  };

  // 入力中の内容は保存せず、停止中かどうかだけを切り替える
  const togglePaused = async () => {
    if (!editing) {
      return;
    }
    setError(undefined);
    setNotice(undefined);
    const action = editing.paused ? "resume" : "pause";
    const res = await fetch(`/api/schedules/${editing.id}/${action}`, { method: "POST" });
    if (!res.ok) {
      setError(editing.paused ? "再開できませんでした" : "停止できませんでした");
      return;
    }
    setNotice(
      editing.paused
        ? "再開しました。過ぎた分は飛ばし、次の予定から動きます。"
        : "停止しました。再開するまで、予定の時刻が来ても動きません。",
    );
    await load();
  };

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(undefined);
    const res = await fetch(editingId ? `/api/schedules/${editingId}` : "/api/schedules", {
      method: editingId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(toRequest(form)),
    });
    if (!res.ok) {
      setError((await res.json()).error ?? "保存できませんでした");
      return;
    }
    reset();
    await load();
  };

  const remove = async () => {
    if (!editingId || !window.confirm(`「${form.title}」を削除しますか？過去の実行結果は残ります。`)) {
      return;
    }
    const res = await fetch(`/api/schedules/${editingId}`, { method: "DELETE" });
    if (!res.ok) {
      setError("削除できませんでした");
      return;
    }
    reset();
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
            <li key={entry.id}>
              <button
                type="button"
                className={`schedule-row ${entry.id === editingId ? "selected" : ""}`}
                onClick={() => startEdit(entry)}
              >
                <span className="kind-icon">
                  <Calendar size={22} />
                </span>
                <span className="schedule-row-body">
                  <span className="inbox-row-head">
                    <span className="inbox-row-title">{entry.title}</span>
                    {entry.paused && <span className="agent-badge">停止中</span>}
                    <span className="agent-badge">
                      <AgentIcon agent={entry.agent} />
                      {entry.agent}
                    </span>
                    <span className="agent-badge">{projectLabel(entry.projectId ?? null, projects)}</span>
                    {entry.worktree && <span className="agent-badge">worktree</span>}
                  </span>
                  <span className="inbox-row-excerpt">
                    {repeatLabel(entry.repeat, entry.schedule)}・{entry.cwd ?? "作業フォルダ未設定"}
                  </span>
                  <span className="inbox-row-excerpt">前回：{lastRunLabel(entry.lastRun, now)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="schedule-form panel">
        <h2>{editingId ? "定期実行を編集" : "新しい定期実行"}</h2>
        <form onSubmit={submit}>
          <TaskFields
            form={form}
            setForm={setForm}
            projects={projects}
            customFolder={customFolder}
            setCustomFolder={setCustomFolder}
            repeatFields={
              <div className="form-row">
                <label>
                  繰り返し
                  <select
                    value={form.repeat.type}
                    onChange={(e) => setForm({ ...form, repeat: defaultRepeat(e.target.value as Repeat["type"]) })}
                  >
                    <option value="daily">毎日</option>
                    <option value="weekdays">平日（月〜金）</option>
                    <option value="weekly">毎週</option>
                    <option value="monthly">毎月</option>
                  </select>
                </label>
                {form.repeat.type === "weekly" && (
                  <label>
                    曜日
                    <select
                      value={form.repeat.weekday}
                      onChange={(e) =>
                        setForm({ ...form, repeat: { type: "weekly", weekday: Number(e.target.value) } })
                      }
                    >
                      {weekdayNames.map((name, weekday) => (
                        <option key={name} value={weekday}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {form.repeat.type === "monthly" && (
                  <label>
                    日にち（月にない日は月末）
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={form.repeat.day}
                      onChange={(e) => setForm({ ...form, repeat: { type: "monthly", day: Number(e.target.value) } })}
                    />
                  </label>
                )}
              </div>
            }
            timeField={
              <label>
                時刻
                <input
                  type="time"
                  value={form.schedule}
                  onChange={(e) => setForm({ ...form, schedule: e.target.value })}
                />
              </label>
            }
          />
          {error && <p className="form-error">{error}</p>}
          {notice && <p className="form-notice">{notice}</p>}
          <div className="actions">
            <button type="submit" className="primary">
              {editingId ? <Save size={18} /> : <Plus size={18} />}
              {editingId ? "更新する" : "登録する"}
            </button>
            {editingId && (
              <>
                <button type="button" className="secondary" onClick={runNow}>
                  <Play size={18} />
                  今すぐ実行
                </button>
                <button type="button" className="secondary" onClick={togglePaused}>
                  {editing?.paused ? <RotateCcw size={18} /> : <Pause size={18} />}
                  {editing?.paused ? "再開" : "停止"}
                </button>
                <button type="button" className="secondary" onClick={duplicate}>
                  <Copy size={18} />
                  複製
                </button>
                <button type="button" className="secondary" onClick={reset}>
                  <X size={18} />
                  キャンセル
                </button>
                <button type="button" className="secondary icon-only danger" aria-label="削除" onClick={remove}>
                  <Trash2 size={20} />
                </button>
              </>
            )}
          </div>
        </form>
        <TaskMemory taskId={memoryTaskId} now={now} />
        {editing && <LastRunSection lastRun={editing.lastRun} now={now} />}
      </section>
    </>
  );
}
