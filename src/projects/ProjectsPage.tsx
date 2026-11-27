import { FolderGit2, Plus, Save, Trash2, X } from "lucide-react";
import { type SubmitEvent, useEffect, useState } from "react";

export type ProjectEntry = {
  id: string;
  name: string;
  path: string;
  scheduleCount: number;
};

const emptyForm = { name: "", path: "" };

export function ProjectsPage() {
  const [projects, setProjects] = useState<ProjectEntry[]>();
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string>();
  const [error, setError] = useState<string>();

  const load = () =>
    fetch("/api/projects")
      .then((res) => res.json())
      .then(setProjects)
      .catch(() => setProjects([]));

  useEffect(() => {
    load();
  }, []);

  const reset = () => {
    setEditingId(undefined);
    setForm(emptyForm);
    setError(undefined);
  };

  const startEdit = (project: ProjectEntry) => {
    setEditingId(project.id);
    setForm({ name: project.name, path: project.path });
    setError(undefined);
  };

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(undefined);
    const res = await fetch(editingId ? `/api/projects/${editingId}` : "/api/projects", {
      method: editingId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (!res.ok) {
      setError((await res.json()).error ?? "保存できませんでした");
      return;
    }
    reset();
    await load();
  };

  const remove = async () => {
    if (!editingId || !window.confirm(`「${form.name}」を削除しますか？定期実行はそのまま残ります。`)) {
      return;
    }
    const res = await fetch(`/api/projects/${editingId}`, { method: "DELETE" });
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
          Projects <span className="count">{projects?.length ?? 0}</span>
        </h1>
        {projects?.length === 0 && <p className="muted empty">まだプロジェクトはありません。</p>}
        <ul>
          {projects?.map((project) => (
            <li key={project.id}>
              <button
                type="button"
                className={`schedule-row ${project.id === editingId ? "selected" : ""}`}
                onClick={() => startEdit(project)}
              >
                <span className="kind-icon">
                  <FolderGit2 size={22} />
                </span>
                <span className="schedule-row-body">
                  <span className="inbox-row-title">{project.name}</span>
                  <span className="inbox-row-excerpt">{project.path}</span>
                  <span className="inbox-row-excerpt">定期実行 {project.scheduleCount}件</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="schedule-form panel">
        <h2>{editingId ? "プロジェクトを編集" : "新しいプロジェクト"}</h2>
        <form onSubmit={submit}>
          <label>
            名前
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="reloqui"
            />
          </label>
          <label>
            パス
            <input
              value={form.path}
              onChange={(e) => setForm({ ...form, path: e.target.value })}
              placeholder="/Users/you/ghq/github.com/you/project"
            />
          </label>
          {error && <p className="form-error">{error}</p>}
          <div className="actions">
            <button type="submit" className="primary">
              {editingId ? <Save size={18} /> : <Plus size={18} />}
              {editingId ? "更新する" : "登録する"}
            </button>
            {editingId && (
              <>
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
      </section>
    </>
  );
}
