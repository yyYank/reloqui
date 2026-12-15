import { FolderGit2, Plus, Save, Trash2, X } from "lucide-react";
import { type SubmitEvent, useEffect, useState } from "react";
import { deleteConfirmMessage, type ProjectFolder, type ProjectForm, toProjectBody } from "./projectForm";

export type ProjectEntry = {
  id: string;
  name: string;
  folders: ProjectFolder[];
  scheduleCount: number;
};

const emptyForm: ProjectForm = { name: "", folders: [] };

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
    setForm({ name: project.name, folders: project.folders });
    setError(undefined);
  };

  const setFolders = (folders: ProjectFolder[]) => setForm({ ...form, folders });
  const updateFolder = (index: number, patch: Partial<ProjectFolder>) =>
    setFolders(form.folders.map((folder, i) => (i === index ? { ...folder, ...patch } : folder)));

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(undefined);
    const res = await fetch(editingId ? `/api/projects/${editingId}` : "/api/projects", {
      method: editingId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(toProjectBody(form)),
    });
    if (!res.ok) {
      setError((await res.json()).error ?? "保存できませんでした");
      return;
    }
    reset();
    await load();
  };

  const remove = async () => {
    const scheduleCount = projects?.find((project) => project.id === editingId)?.scheduleCount ?? 0;
    if (!editingId || !window.confirm(deleteConfirmMessage(form.name, scheduleCount))) {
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
                  <span className="inbox-row-excerpt">
                    フォルダ {project.folders.length}個・定期実行 {project.scheduleCount}件
                  </span>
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
              placeholder="xxx 開発"
            />
          </label>
          <div className="project-folders">
            <span className="field-label">フォルダ（なくてもよい）</span>
            {form.folders.length === 0 && <p className="muted">なし</p>}
            {form.folders.map((folder, index) => (
              // 名前が空や重複の行もあるので、並び順をキーにする
              <div className="project-folder-row" key={index}>
                <input
                  aria-label="フォルダの名前"
                  value={folder.name}
                  onChange={(e) => updateFolder(index, { name: e.target.value })}
                  placeholder="apps"
                />
                <input
                  aria-label="フォルダのパス"
                  value={folder.path}
                  onChange={(e) => updateFolder(index, { path: e.target.value })}
                  placeholder="/Users/you/ghq/github.com/you/project"
                />
                <button
                  type="button"
                  className="secondary icon-only"
                  aria-label="フォルダを消す"
                  onClick={() => setFolders(form.folders.filter((_, i) => i !== index))}
                >
                  <X size={18} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="secondary"
              onClick={() => setFolders([...form.folders, { name: "", path: "" }])}
            >
              <Plus size={18} />
              フォルダを足す
            </button>
          </div>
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
