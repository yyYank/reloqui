import { Plus, Save, X } from "lucide-react";
import { useEffect, useState } from "react";
import { addCommand, removeCommand } from "./commands";
import { defaultMaxParallelRuns, parseMaxParallelRuns } from "./parallel";
import { addTime, removeTime } from "./times";
import { addVariable, type RunnerName, removeVariable } from "./variables";

const runnerNames: RunnerName[] = ["claude", "codex", "ollama"];

type Settings = {
  suggestions: { enabled: boolean; times: string[] };
  commands: { allowed: string[] };
  // 未保存なら既定値（3）
  maxParallelRuns?: number;
  // ランナーごとの環境変数（variable）。平文で保存する
  runnerVariables?: Partial<Record<RunnerName, Record<string, string>>>;
};

export function SettingsPage() {
  const [settings, setSettings] = useState<Settings>();
  const [newTime, setNewTime] = useState("12:00");
  const [newCommand, setNewCommand] = useState("");
  const [newVariable, setNewVariable] = useState<{ runner: RunnerName; name: string; value: string }>({
    runner: "claude",
    name: "",
    value: "",
  });
  const [variableError, setVariableError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    fetch("/api/settings")
      .then((res) => res.json())
      .then(setSettings)
      .catch(() => setError("設定を読み込めませんでした"));
  }, []);

  if (!settings) {
    return <section className="panel coming-soon">{error && <p className="form-error">{error}</p>}</section>;
  }

  const { enabled, times } = settings.suggestions;
  const { allowed } = settings.commands;
  const update = (suggestions: Settings["suggestions"]) => {
    setSettings({ ...settings, suggestions });
    setNotice(undefined);
  };
  const updateAllowed = (next: string[]) => {
    setSettings({ ...settings, commands: { allowed: next } });
    setNotice(undefined);
  };
  const addNewCommand = () => {
    updateAllowed(addCommand(allowed, newCommand));
    setNewCommand("");
  };

  const runnerVariables = settings.runnerVariables ?? {};
  const updateVariables = (runner: RunnerName, next: Record<string, string>) => {
    setSettings({ ...settings, runnerVariables: { ...runnerVariables, [runner]: next } });
    setNotice(undefined);
  };
  const addNewVariable = () => {
    const { runner, name, value } = newVariable;
    const result = addVariable(runnerVariables[runner] ?? {}, runner, name, value);
    if ("error" in result) {
      setVariableError(result.error);
      return;
    }
    setVariableError(undefined);
    updateVariables(runner, result.variables);
    setNewVariable({ runner, name: "", value: "" });
  };

  const save = async () => {
    setError(undefined);
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    if (!res.ok) {
      setError((await res.json()).error ?? "保存できませんでした");
      return;
    }
    setSettings(await res.json());
    setNotice("保存しました。");
  };

  return (
    <section className="panel coming-soon settings">
      <h1>Settings</h1>

      <div className="settings-section">
        <h2>次の一手の提案</h2>
        <p className="muted">
          登録したプロジェクトと最近の実行結果をもとに、codex が次にやるべきことを Inbox
          に提案します。提案を作るときは何も変更しません。
        </p>

        <label className="toggle">
          <input type="checkbox" checked={enabled} onChange={(e) => update({ enabled: e.target.checked, times })} />
          提案を作る
        </label>

        <div className="time-list">
          <span className="muted">毎日の時刻</span>
          <ul>
            {times.map((time) => (
              <li key={time}>
                {time}
                <button
                  type="button"
                  aria-label={`${time} を外す`}
                  onClick={() => update({ enabled, times: removeTime(times, time) })}
                >
                  <X size={16} />
                </button>
              </li>
            ))}
            {times.length === 0 && <li className="muted">時刻がありません（提案は作られません）</li>}
          </ul>
          <div className="time-add">
            <input type="time" value={newTime} onChange={(e) => setNewTime(e.target.value)} />
            <button
              type="button"
              className="secondary"
              onClick={() => newTime && update({ enabled, times: addTime(times, newTime) })}
            >
              <Plus size={16} />
              時刻を追加
            </button>
          </div>
        </div>
      </div>

      <div className="settings-section">
        <h2>AI を介さずに動かせるコマンド</h2>
        <p className="muted">
          ランナーに command を選んだスケジュールは、ここにあるコマンドだけを動かせます。シェルは通さず、1
          行ずつそのまま実行します。git pull と書けば git pull origin main も動かせますが、ここに書いていない -
          で始まるオプションは使えません。
        </p>

        <div className="time-list">
          <ul>
            {allowed.map((command) => (
              <li key={command}>
                <code>{command}</code>
                <button
                  type="button"
                  aria-label={`${command} を外す`}
                  onClick={() => updateAllowed(removeCommand(allowed, command))}
                >
                  <X size={16} />
                </button>
              </li>
            ))}
            {allowed.length === 0 && (
              <li className="muted">コマンドがありません（command のスケジュールは動きません）</li>
            )}
          </ul>
          <div className="time-add">
            <input
              value={newCommand}
              onChange={(e) => setNewCommand(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addNewCommand()}
              placeholder="git fetch"
            />
            <button type="button" className="secondary" onClick={addNewCommand}>
              <Plus size={16} />
              コマンドを追加
            </button>
          </div>
        </div>
      </div>

      <div className="settings-section">
        <h2>ランナーの環境変数</h2>
        <p className="muted">
          claude・codex・ollama
          のスケジュールを動かすときに足す環境変数（variable）です。値は平文で保存して画面にも出すので、トークンやパスワードなどの秘密情報は入れないでください。名前に
          TOKEN・SECRET・KEY を含むものは保存できません。次の一手の提案には渡しません。
        </p>

        {runnerNames.map((runner) => {
          const variables = runnerVariables[runner] ?? {};
          const names = Object.keys(variables);
          return (
            <div className="time-list" key={runner}>
              <span className="muted">{runner}</span>
              <ul>
                {names.map((name) => (
                  <li key={name}>
                    <code>
                      {name}={variables[name]}
                    </code>
                    <button
                      type="button"
                      aria-label={`${runner} の ${name} を外す`}
                      onClick={() => updateVariables(runner, removeVariable(variables, name))}
                    >
                      <X size={16} />
                    </button>
                  </li>
                ))}
                {names.length === 0 && <li className="muted">環境変数はありません</li>}
              </ul>
            </div>
          );
        })}
        <div className="time-add">
          <select
            aria-label="ランナー"
            value={newVariable.runner}
            onChange={(e) => setNewVariable({ ...newVariable, runner: e.target.value as RunnerName })}
          >
            {runnerNames.map((runner) => (
              <option key={runner} value={runner}>
                {runner}
              </option>
            ))}
          </select>
          <input
            aria-label="名前"
            value={newVariable.name}
            onChange={(e) => setNewVariable({ ...newVariable, name: e.target.value })}
            placeholder="LANG"
          />
          <input
            aria-label="値"
            value={newVariable.value}
            onChange={(e) => setNewVariable({ ...newVariable, value: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && addNewVariable()}
            placeholder="ja_JP.UTF-8"
          />
          <button type="button" className="secondary" onClick={addNewVariable}>
            <Plus size={16} />
            環境変数を追加
          </button>
        </div>
        {variableError && <p className="form-error">{variableError}</p>}
      </div>

      <div className="settings-section">
        <h2>同時に動かす数</h2>
        <p className="muted">
          worktree で動かすスケジュールは、ここまで並べて動かします（1〜10）。worktree を使わないスケジュールと ollama
          は、いままでどおり 1 件ずつ動かします。今すぐ実行・進めるは数えません。
        </p>
        <input
          type="number"
          min={1}
          max={10}
          defaultValue={settings.maxParallelRuns ?? defaultMaxParallelRuns}
          onChange={(e) => {
            const value = parseMaxParallelRuns(e.target.value);
            if (value !== undefined) {
              setSettings({ ...settings, maxParallelRuns: value });
            }
          }}
        />

        {error && <p className="form-error">{error}</p>}
        {notice && <p className="form-notice">{notice}</p>}
        <div className="actions">
          <button type="button" className="primary" onClick={save}>
            <Save size={18} />
            保存する
          </button>
        </div>
      </div>
    </section>
  );
}
