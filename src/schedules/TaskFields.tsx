import { Plus, X } from "lucide-react";
import type { ReactNode } from "react";
import { folderChoice, type ProjectOption, projectFolders } from "./folderChoice";
import {
  type AgentName,
  addMcpServer,
  addVariable,
  isCommand,
  type McpServer,
  type OllamaSettings,
  promptLabel,
  removeMcpServer,
  removeVariable,
  type ScheduleForm,
  updateMcpServer,
  updateVariable,
  type VariableRow,
} from "./scheduleForm";

// 定期実行と手動実行に共通する入力欄。繰り返しと時刻の欄は、定期実行の画面から差し込む
export function TaskFields({
  form,
  setForm,
  projects,
  customFolder,
  setCustomFolder,
  repeatFields,
  timeField,
}: {
  form: ScheduleForm;
  setForm: (form: ScheduleForm) => void;
  projects: ProjectOption[];
  // 登録済みのパスと同じでも、直接入力を選んだら入力欄を出したままにする
  customFolder: boolean;
  setCustomFolder: (custom: boolean) => void;
  repeatFields?: ReactNode;
  timeField?: ReactNode;
}) {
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

  const setOllama = (patch: Partial<OllamaSettings>) => setForm({ ...form, ollama: { ...form.ollama, ...patch } });
  const setVariables = (variables: VariableRow[]) => setForm({ ...form, variables });
  const setMcpServers = (mcpServers: McpServer[]) => setOllama({ mcpServers });

  return (
    <>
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
      {repeatFields}
      <div className="form-row">
        {timeField}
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
    </>
  );
}
