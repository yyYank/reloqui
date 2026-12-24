import { Brain, Calendar, Copy, Pause, Play, Plus, RotateCcw, Save, Trash2, Undo2, X } from "lucide-react";
import { type SubmitEvent, useEffect, useState } from "react";
import { AgentIcon } from "../AgentIcon";
import { renderMarkdown } from "../markdown/renderMarkdown";
import { defaultProjectId, matchesProject } from "../projects/projectFilter";
import { folderChoice, type ProjectOption, projectFolders, projectLabel } from "./folderChoice";
import { lastRunLabel } from "./lastRunLabel";
import { type MemoryChange, memoryChangeLabel } from "./memoryChangeLabel";
import { type Repeat, repeatLabel, weekdayNames } from "./repeatLabel";
import {
  type AgentName,
  addMcpServer,
  addVariable,
  duplicateForm,
  emptyForm,
  isCommand,
  type McpServer,
  type OllamaSettings,
  promptLabel,
  removeMcpServer,
  removeVariable,
  type ScheduleEntry,
  toForm,
  toRequest,
  updateMcpServer,
  updateVariable,
  type VariableRow,
} from "./scheduleForm";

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
  const folders = projectFolders(form.projectId, projects);
  const selectedFolder = customFolder ? "custom" : folderChoice(form.cwd, folders);

  const chooseFolder = (value: string) => {
    const folder = folders[Number(value)];
    setCustomFolder(!folder);
    if (folder) {
      setForm({ ...form, cwd: folder.path });
    }
  };

  // Project を変えても、入力済みの作業フォルダは消さない
  const chooseProject = (value: string) => setForm({ ...form, projectId: value === "" ? null : value });
  const [notice, setNotice] = useState<string>();
  const now = new Date();

  // 切り替えで Project を選び直したら、新規登録のフォームの Project もそれに合わせる
  useEffect(() => {
    if (!editingId) {
      setForm((current) => ({ ...current, projectId: defaultProjectId(selectedProject) }));
    }
  }, [selectedProject]);

  const setOllama = (patch: Partial<OllamaSettings>) => setForm({ ...form, ollama: { ...form.ollama, ...patch } });
  const setVariables = (variables: VariableRow[]) => setForm({ ...form, variables });
  const setMcpServers = (mcpServers: McpServer[]) => setOllama({ mcpServers });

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
  // 保存済みの記憶（表示用）と、入力中の記憶
  const [savedMemory, setSavedMemory] = useState<string>();
  const [memoryDraft, setMemoryDraft] = useState("");
  const [memoryMessage, setMemoryMessage] = useState<string>();
  const [lastChange, setLastChange] = useState<MemoryChange>();
  const showMemory = ({ memory, lastChange }: { memory: string; lastChange?: MemoryChange }) => {
    setSavedMemory(memory);
    setMemoryDraft(memory);
    setLastChange(lastChange);
  };

  useEffect(() => {
    setSavedMemory(undefined);
    setMemoryDraft("");
    setLastChange(undefined);
    setMemoryMessage(undefined);
    if (!memoryTaskId) {
      return;
    }
    fetch(`/api/schedules/${memoryTaskId}/memory`)
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then(showMemory)
      .catch(() => setMemoryMessage("記憶を読み込めませんでした"));
  }, [memoryTaskId]);

  const saveMemory = async () => {
    if (!memoryTaskId) {
      return;
    }
    const res = await fetch(`/api/schedules/${memoryTaskId}/memory`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memory: memoryDraft }),
    });
    if (!res.ok) {
      setMemoryMessage("記憶を保存できませんでした");
      return;
    }
    showMemory(await (await fetch(`/api/schedules/${memoryTaskId}/memory`)).json());
    setMemoryMessage(
      memoryDraft.trim() === ""
        ? "記憶を空にしました。次の実行から添えません。"
        : "記憶を保存しました。次の実行から添えます。",
    );
  };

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

  const undoMemory = async () => {
    if (!memoryTaskId) {
      return;
    }
    const res = await fetch(`/api/schedules/${memoryTaskId}/memory/undo`, { method: "POST" });
    if (!res.ok) {
      setMemoryMessage("記憶を元に戻せませんでした");
      return;
    }
    showMemory(await res.json());
    setMemoryMessage("記憶を元に戻しました。次の実行から戻した内容を添えます。");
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
          <label>
            名前
            <input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Notion看板の同期"
            />
          </label>
          <label>
            {promptLabel(form.agent)}
            <textarea
              rows={6}
              value={form.prompt}
              onChange={(e) => setForm({ ...form, prompt: e.target.value })}
              placeholder={
                isCommand(form.agent)
                  ? "git fetch\ngit pull"
                  : "NotionのタスクとGitHubのPR・Issueを確認し、ステータスを同期して"
              }
            />
          </label>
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
                  onChange={(e) => setForm({ ...form, repeat: { type: "weekly", weekday: Number(e.target.value) } })}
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
          <div className="form-row">
            <label>
              時刻
              <input
                type="time"
                value={form.schedule}
                onChange={(e) => setForm({ ...form, schedule: e.target.value })}
              />
            </label>
            <label>
              ランナー
              <select value={form.agent} onChange={(e) => setForm({ ...form, agent: e.target.value as AgentName })}>
                <option value="codex">codex</option>
                <option value="claude">claude</option>
                <option value="ollama">ollama（手元のモデル）</option>
                <option value="command">command（AI を介さない）</option>
              </select>
            </label>
          </div>
          {form.agent === "ollama" && (
            <fieldset className="ollama-settings">
              <legend>ollama の設定</legend>
              <div className="form-row">
                <label>
                  モデル
                  <input
                    value={form.ollama.model}
                    onChange={(e) => setOllama({ model: e.target.value })}
                    placeholder="gpt-oss:20b"
                  />
                </label>
                <label>
                  接続先（手元のみ）
                  <input
                    value={form.ollama.baseUrl}
                    onChange={(e) => setOllama({ baseUrl: e.target.value })}
                    placeholder="http://127.0.0.1:11434"
                  />
                </label>
              </div>
              <div className="mcp-servers">
                <span className="field-label">MCP サーバー</span>
                {form.ollama.mcpServers.length === 0 && <p className="muted">なし</p>}
                {form.ollama.mcpServers.map((server, index) => (
                  // 名前が空や重複の行もあるので、並び順をキーにする
                  <div className="mcp-server-row" key={index}>
                    <input
                      aria-label="MCP サーバーの名前"
                      value={server.name}
                      onChange={(e) =>
                        setMcpServers(updateMcpServer(form.ollama.mcpServers, index, { name: e.target.value }))
                      }
                      placeholder="notion"
                    />
                    <input
                      aria-label="MCP サーバーの URL"
                      value={server.url}
                      onChange={(e) =>
                        setMcpServers(updateMcpServer(form.ollama.mcpServers, index, { url: e.target.value }))
                      }
                      placeholder="https://mcp.notion.com/mcp"
                    />
                    <button
                      type="button"
                      className="secondary icon-only"
                      aria-label="MCP サーバーを消す"
                      onClick={() => setMcpServers(removeMcpServer(form.ollama.mcpServers, index))}
                    >
                      <X size={18} />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setMcpServers(addMcpServer(form.ollama.mcpServers))}
                >
                  <Plus size={18} />
                  MCP サーバーを足す
                </button>
              </div>
              <label>
                先に動かすコマンド（任意。Settings の許可リストにあるものだけ。出力を指示文に添える）
                <textarea
                  value={form.ollama.readFirst ?? ""}
                  onChange={(e) => setOllama({ readFirst: e.target.value })}
                  placeholder="slack api conversations.history channel=C0123456789 limit=50"
                  rows={2}
                />
              </label>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={form.ollama.blockOutbound}
                  onChange={(e) => setOllama({ blockOutbound: e.target.checked })}
                />
                ollama 以外への送信を止める（利用状況の送信や web 検索など）
              </label>
            </fieldset>
          )}
          <label>
            Project
            <select value={form.projectId ?? ""} onChange={(e) => chooseProject(e.target.value)}>
              <option value="">未分類</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </label>
          {folders.length > 0 && (
            <label>
              作業フォルダ
              <select value={selectedFolder} onChange={(e) => chooseFolder(e.target.value)}>
                {folders.map((folder, index) => (
                  // 名前やパスが重なることもあるので、並び順をキーにする
                  <option key={index} value={String(index)}>
                    {folder.name}（{folder.path}）
                  </option>
                ))}
                <option value="custom">パスを直接入力</option>
              </select>
            </label>
          )}
          {(folders.length === 0 || selectedFolder === "custom") && (
            <label>
              {folders.length === 0 ? "作業フォルダ" : "パス"}
              <input
                value={form.cwd}
                onChange={(e) => setForm({ ...form, cwd: e.target.value })}
                placeholder="/Users/you/ghq/github.com/you/project"
              />
            </label>
          )}
          {!isCommand(form.agent) && (
            <label className="checkbox">
              <input
                type="checkbox"
                checked={form.worktree}
                onChange={(e) => setForm({ ...form, worktree: e.target.checked })}
              />
              worktree
              で動かす（実行のたびに、リモートのデフォルトブランチから新しいブランチを作る。作業フォルダは変えない）
            </label>
          )}
          {form.agent === "claude" && (
            <label>
              許可するツール（任意。1 行に 1 つ。Bash(gh issue list:*) のように書く。確認なしで使わせる）
              <textarea
                value={form.allowedTools}
                onChange={(e) => setForm({ ...form, allowedTools: e.target.value })}
                placeholder={"Bash(gh issue create:*)\nBash(gh issue list:*)"}
                rows={3}
              />
            </label>
          )}
          {!isCommand(form.agent) && (
            <div className="mcp-servers">
              <span className="field-label">環境変数</span>
              <p className="muted">
                このスケジュールを動かすときに足す環境変数です。値は平文で保存して画面にも出すので、トークンやパスワードなどの秘密情報は入れないでください。名前に
                TOKEN・SECRET・KEY を含むものは保存できません。
              </p>
              {form.variables.length === 0 && <p className="muted">なし</p>}
              {form.variables.map((variable, index) => (
                // 名前が空や重複の行もあるので、並び順をキーにする
                <div className="mcp-server-row" key={index}>
                  <input
                    aria-label="環境変数の名前"
                    value={variable.name}
                    onChange={(e) => setVariables(updateVariable(form.variables, index, { name: e.target.value }))}
                    placeholder="LANG"
                  />
                  <input
                    aria-label="環境変数の値"
                    value={variable.value}
                    onChange={(e) => setVariables(updateVariable(form.variables, index, { value: e.target.value }))}
                    placeholder="ja_JP.UTF-8"
                  />
                  <button
                    type="button"
                    className="secondary icon-only"
                    aria-label="環境変数を消す"
                    onClick={() => setVariables(removeVariable(form.variables, index))}
                  >
                    <X size={18} />
                  </button>
                </div>
              ))}
              <button type="button" className="secondary" onClick={() => setVariables(addVariable(form.variables))}>
                <Plus size={18} />
                環境変数を足す
              </button>
            </div>
          )}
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
        {memoryTaskId && (
          <div className="task-memory">
            <h3>
              <Brain size={16} /> 記憶（次の実行で指示文の前に添える）
            </h3>
            {/* 03 からエージェントも記憶を書くので、外から来た文章として消毒して見せる */}
            {savedMemory?.trim() ? (
              <div className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(savedMemory) }} />
            ) : (
              <p className="muted">記憶はありません。</p>
            )}
            <label>
              記憶を編集（Markdown）
              <textarea
                rows={6}
                value={memoryDraft}
                onChange={(e) => setMemoryDraft(e.target.value)}
                placeholder="報告は 3 行以内で書く"
              />
            </label>
            {lastChange && (
              <div className="memory-change">
                <p className="muted">直前の変更：{memoryChangeLabel(lastChange, now)}</p>
                {/* 前後を見比べるので、Markdown にせず文字のまま並べる */}
                <div className="memory-diff">
                  <div>
                    <span className="field-label">変更前</span>
                    <pre>{lastChange.before || "（記憶なし）"}</pre>
                  </div>
                  <div>
                    <span className="field-label">変更後</span>
                    <pre>{lastChange.after || "（記憶なし）"}</pre>
                  </div>
                </div>
                <button type="button" className="secondary" onClick={undoMemory}>
                  <Undo2 size={18} />
                  元に戻す
                </button>
              </div>
            )}
            {memoryMessage && <p className="form-notice">{memoryMessage}</p>}
            <div className="actions">
              <button type="button" className="secondary" onClick={saveMemory} disabled={memoryDraft === savedMemory}>
                <Save size={18} />
                記憶を保存
              </button>
            </div>
          </div>
        )}
        {editing && (
          <div className="last-run">
            <h3>前回の実行：{lastRunLabel(editing.lastRun, now)}</h3>
            {/* 失敗のエラーは CLI の生の出力なので、そのまま等幅で見せる */}
            {editing.lastRun?.body &&
              (editing.lastRun.status === "failed" ? (
                <pre className="failed">{editing.lastRun.body}</pre>
              ) : (
                <div className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(editing.lastRun.body) }} />
              ))}
          </div>
        )}
      </section>
    </>
  );
}
