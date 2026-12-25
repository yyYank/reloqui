import { Copy, Hand, Play, Plus, Save, Trash2, X } from "lucide-react";
import { type SubmitEvent, useEffect, useState } from "react";
import { AgentIcon } from "../AgentIcon";
import { defaultProjectId, matchesProject } from "../projects/projectFilter";
import { type ProjectOption, projectLabel } from "../schedules/folderChoice";
import { LastRunSection } from "../schedules/LastRunSection";
import { lastRunLabel } from "../schedules/lastRunLabel";
import { duplicateForm, emptyForm, isCommand, type ScheduleEntry, toForm, toRequest } from "../schedules/scheduleForm";
import { TaskFields } from "../schedules/TaskFields";
import { TaskMemory } from "../schedules/TaskMemory";

// 手動実行。時刻と繰り返しを持たず、「実行」を押したときだけ動く
type ManualEntry = Omit<ScheduleEntry, "schedule" | "repeat" | "paused">;

// 入力欄は定期実行と共有する。時刻と繰り返しは使わないので、既定値のまま持つ
const toManualForm = (entry: ManualEntry) =>
  toForm({ ...entry, schedule: emptyForm.schedule, repeat: emptyForm.repeat });

export function ManualPage({ selectedProject }: { selectedProject: string }) {
  const [allEntries, setEntries] = useState<ManualEntry[]>();
  const entries = allEntries?.filter((entry) => matchesProject(entry.projectId, selectedProject));
  const newForm = () => ({ ...emptyForm, projectId: defaultProjectId(selectedProject) });
  const [form, setForm] = useState(newForm);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [editingId, setEditingId] = useState<string>();
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [customFolder, setCustomFolder] = useState(false);
  const now = new Date();

  // 切り替えで Project を選び直したら、新規登録のフォームの Project もそれに合わせる
  useEffect(() => {
    if (!editingId) {
      setForm((current) => ({ ...current, projectId: defaultProjectId(selectedProject) }));
    }
  }, [selectedProject]);

  const load = () =>
    fetch("/api/manual")
      .then((res) => res.json())
      .then(setEntries)
      .catch(() => setEntries([]));

  useEffect(() => {
    fetch("/api/projects")
      .then((res) => res.json())
      .then(setProjects)
      .catch(() => setProjects([]));
  }, []);

  // 前回の結果が変わるので、定期的に取り直す
  useEffect(() => {
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, []);

  const editing = entries?.find((entry) => entry.id === editingId);
  // command のタスクは AI を介さないので、記憶を持たない。保存済みのランナーで決める（API と同じ）
  const memoryTaskId = editing && !isCommand(editing.agent) ? editing.id : undefined;

  const startEdit = (entry: ManualEntry) => {
    setEditingId(entry.id);
    setCustomFolder(false);
    setForm(toManualForm(entry));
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

  const run = async () => {
    if (!editingId) {
      return;
    }
    setError(undefined);
    const res = await fetch(`/api/manual/${editingId}/run`, { method: "POST" });
    if (!res.ok) {
      setError("実行を始められませんでした");
      return;
    }
    setNotice("実行を始めました。結果は Inbox に届きます。");
    await load();
  };

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(undefined);
    const res = await fetch(editingId ? `/api/manual/${editingId}` : "/api/manual", {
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
    const res = await fetch(`/api/manual/${editingId}`, { method: "DELETE" });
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
          Manual <span className="count">{entries?.length ?? 0}</span>
        </h1>
        {entries?.length === 0 && <p className="muted empty">まだ手動実行はありません。</p>}
        <ul>
          {entries?.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                className={`schedule-row ${entry.id === editingId ? "selected" : ""}`}
                onClick={() => startEdit(entry)}
              >
                <span className="kind-icon">
                  <Hand size={22} />
                </span>
                <span className="schedule-row-body">
                  <span className="inbox-row-head">
                    <span className="inbox-row-title">{entry.title}</span>
                    <span className="agent-badge">
                      <AgentIcon agent={entry.agent} />
                      {entry.agent}
                    </span>
                    <span className="agent-badge">{projectLabel(entry.projectId ?? null, projects)}</span>
                    {entry.worktree && <span className="agent-badge">worktree</span>}
                  </span>
                  <span className="inbox-row-excerpt">{entry.cwd ?? "作業フォルダ未設定"}</span>
                  <span className="inbox-row-excerpt">前回：{lastRunLabel(entry.lastRun, now)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="schedule-form panel">
        <h2>{editingId ? "手動実行を編集" : "新しい手動実行"}</h2>
        <form onSubmit={submit}>
          <TaskFields
            form={form}
            setForm={setForm}
            projects={projects}
            customFolder={customFolder}
            setCustomFolder={setCustomFolder}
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
                <button type="button" className="secondary" onClick={run}>
                  <Play size={18} />
                  実行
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
