import {
  Archive,
  Brain,
  Lightbulb,
  Calendar,
  Clock,
  FileText,
  Hand,
  Inbox as InboxIcon,
  LayoutPanelLeft,
  type LucideIcon,
  Play,
  Settings,
  Sun,
  TriangleAlert,
  User,
  WandSparkles,
} from "lucide-react";
import { type MouseEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import "./App.css";
import { PastAnswers } from "./answers/PastAnswers";
import { isActiveFailure } from "./failure/failures";
import { HistoryPage } from "./history/HistoryPage";
import { archiveUrl, menuPosition, type Point, unarchiveUrl } from "./inbox/contextMenu";
import { formatInboxTime } from "./inbox/formatInboxTime";
import { type ApiInboxEntry, fromApi } from "./inbox/fromApi";
import { needsReviewCount } from "./inbox/inboxCount";
import type { InboxItem, InboxKind, InboxStatus } from "./inbox/types";
import { renderMarkdown } from "./markdown/renderMarkdown";
import { ALL_PROJECTS, matchesProject } from "./projects/projectFilter";
import { ProjectSwitcher } from "./projects/ProjectSwitcher";
import { ProjectsPage } from "./projects/ProjectsPage";
import { parseRoute, type Route } from "./route";
import { projectLabel } from "./schedules/folderChoice";
import { ManualPage } from "./manual/ManualPage";
import { SchedulesPage } from "./schedules/SchedulesPage";
import { SettingsPage } from "./settings/SettingsPage";
import { ActivityPanel } from "./visualize/ActivityPanel";
import { LiveRunningIndicator } from "./visualize/RunningIndicator";
import { TodayPanel } from "./visualize/TodayPanel";
import { useBump } from "./visualize/useBump";
import { useActivity } from "./visualize/useActivity";
import { useVisualize } from "./visualize/useVisualize";
import { VisualizeToggle } from "./visualize/VisualizeToggle";
import { WorktreeInfo } from "./worktree/WorktreeInfo";
import "./visualize/visualize.css";

const navItems: { route: Route; label: string; icon: LucideIcon }[] = [
  { route: "inbox", label: "Inbox", icon: InboxIcon },
  { route: "projects", label: "Projects", icon: LayoutPanelLeft },
  { route: "schedules", label: "Schedules", icon: Calendar },
  { route: "manual", label: "Manual", icon: Hand },
  { route: "history", label: "History", icon: Clock },
  { route: "failure", label: "Failure", icon: TriangleAlert },
];

function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const onHashChange = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  return route;
}

// 実行は裏で終わるので、Inbox を開いたときと 30 秒ごとに取り直す
function loadInbox(): Promise<InboxItem[]> {
  return fetch("/api/inbox")
    .then((res) => res.json())
    .then((entries: ApiInboxEntry[]) => entries.map(fromApi))
    .catch(() => []);
}

function useInbox(route: Route): { items: InboxItem[] | undefined; reload: () => Promise<void> } {
  const [items, setItems] = useState<InboxItem[]>();
  const reload = () => loadInbox().then(setItems);
  useEffect(() => {
    if (route !== "inbox") {
      return;
    }
    reload();
    const timer = setInterval(reload, 30_000);
    return () => clearInterval(timer);
  }, [route]);
  return { items, reload };
}

type ProjectChoice = { id: string; name: string };

// 切り替えで選んだ Project はサーバーに保存する。Project の登録や削除を映すため、画面を移るたびに取り直す
function useSelectedProject(route: Route): {
  projects: ProjectChoice[];
  selectedProject: string;
  select: (value: string) => Promise<void>;
} {
  const [projects, setProjects] = useState<ProjectChoice[]>([]);
  const [selectedProject, setSelectedProject] = useState(ALL_PROJECTS);
  useEffect(() => {
    fetch("/api/projects")
      .then((res) => res.json())
      .then(setProjects)
      .catch(() => setProjects([]));
    fetch("/api/settings/selected-project")
      .then((res) => res.json())
      .then((body: { selectedProject: string }) => setSelectedProject(body.selectedProject))
      .catch(() => setSelectedProject(ALL_PROJECTS));
  }, [route]);
  const select = async (value: string) => {
    const res = await fetch("/api/settings/selected-project", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ selectedProject: value }),
    });
    if (res.ok) {
      setSelectedProject(value);
    }
  };
  return { projects, selectedProject, select };
}

// Failure の件数は、選んだ Project に関係なく、すべての Project の失敗を数える。画面を移るたびと 30 秒ごとに取り直す
function useFailureCount(route: Route): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const load = () =>
      fetch("/api/history")
        .then((res) => res.json())
        .then((entries: { state: string; archived: boolean }[]) => setCount(entries.filter(isActiveFailure).length))
        .catch(() => setCount(0));
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [route]);
  return count;
}

async function postJson(url: string, body?: unknown): Promise<boolean> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  return res.ok;
}

function NavLink({
  to,
  current,
  label,
  icon: Icon,
  count,
  alert = false,
  bump = false,
}: {
  to: Route;
  current: Route;
  label: string;
  icon: LucideIcon;
  count?: number;
  // 失敗の件数のように、人間に気づいてほしい数は赤で出す
  alert?: boolean;
  // 件数が変わった瞬間に弾ませるか（Visualize がオンのときだけ）
  bump?: boolean;
}) {
  const countRef = useRef<HTMLSpanElement>(null);
  useBump(countRef, count, bump);
  return (
    <a href={`#/${to}`} className={`nav-item ${to === current ? "active" : ""}`}>
      <Icon size={20} />
      <span>{label}</span>
      {count !== undefined && (
        <span ref={countRef} className={`nav-count ${alert ? "alert" : ""}`}>
          {count}
        </span>
      )}
    </a>
  );
}

const statusLabels: Record<InboxStatus, string> = {
  "needs-review": "要確認",
  done: "完了",
  suggestion: "提案",
};

// lucide-react にはブランドアイコンがないので GitHub だけ SVG で描く
function GithubIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.82 1.19 3.08 0 4.41-2.7 5.38-5.26 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

function KindIcon({ kind, size }: { kind: InboxKind; size: number }) {
  if (kind === "pull-request") {
    return <GithubIcon size={size} />;
  }
  const Icon = kind === "report" ? Sun : kind === "suggestion" ? Lightbulb : FileText;
  return <Icon size={size} />;
}

function minutesBetween(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / 60_000);
}

function formatClock(date: Date): string {
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function App() {
  const route = useRoute();
  const { items, reload } = useInbox(route);
  const { projects, selectedProject, select } = useSelectedProject(route);
  const failureCount = useFailureCount(route);
  const { visualize, toggle } = useVisualize();
  const visualizing = visualize && route === "inbox";
  // メニューの印はどの画面でも出すので、Inbox 以外でも取り直す
  const activity = useActivity(visualize);
  const reviewCount = needsReviewCount(items ?? [], selectedProject);
  const visibleItems = items?.filter((item) => matchesProject(item.projectId, selectedProject));
  // 「すべて」で見ているときは、各行に Project の名前を出す
  const rowProjectLabel = (item: InboxItem) =>
    selectedProject === ALL_PROJECTS ? projectLabel(item.projectId, projects) : undefined;

  return (
    <div className={`app ${visualizing ? "visualizing" : ""}`}>
      <header className="app-header">
        <div className="logo">
          <span className="logo-mark" aria-hidden="true" />
          reloqui
        </div>
        <button type="button" className="avatar" aria-label="アカウント">
          <User size={22} />
        </button>
      </header>

      <nav className="sidebar">
        <div className="sidebar-main">
          <ProjectSwitcher projects={projects} selectedProject={selectedProject} onSelect={select} />
          <ul>
            {navItems.map((item) => (
              <li key={item.route}>
                <NavLink
                  to={item.route}
                  current={route}
                  label={item.label}
                  icon={item.icon}
                  count={
                    item.route === "inbox"
                      ? reviewCount
                      : item.route === "failure" && failureCount > 0
                        ? failureCount
                        : undefined
                  }
                  alert={item.route === "failure"}
                  bump={visualize}
                />
              </li>
            ))}
          </ul>
        </div>
        <div className="sidebar-bottom">
          {visualize && <LiveRunningIndicator activity={activity} />}
          <NavLink to="settings" current={route} label="Settings" icon={Settings} />
        </div>
      </nav>

      {visualizing && <ActivityPanel activity={activity} selectedProject={selectedProject} projects={projects} />}
      {route === "inbox" && (
        <InboxPage
          items={visibleItems}
          reload={reload}
          projectLabelOf={rowProjectLabel}
          visualizeToggle={<VisualizeToggle on={visualize} onToggle={toggle} />}
        />
      )}
      {visualizing && activity && (
        <TodayPanel activity={activity} selectedProject={selectedProject} projects={projects} />
      )}
      {route === "schedules" && <SchedulesPage selectedProject={selectedProject} />}
      {route === "manual" && <ManualPage selectedProject={selectedProject} />}
      {route === "history" && <HistoryPage selectedProject={selectedProject} projects={projects} />}
      {route === "failure" && (
        <HistoryPage
          selectedProject={ALL_PROJECTS}
          projects={projects}
          title="Failure"
          emptyMessage="失敗した実行はありません。"
          include={isActiveFailure}
        />
      )}
      {route === "projects" && <ProjectsPage />}
      {route === "settings" && <SettingsPage />}
    </div>
  );
}

function InboxPage({
  items,
  reload,
  projectLabelOf,
  visualizeToggle,
}: {
  items: InboxItem[] | undefined;
  reload: () => Promise<void>;
  projectLabelOf: (item: InboxItem) => string | undefined;
  // 見出しの横に置く、進行中の様子の切り替え
  visualizeToggle: ReactNode;
}) {
  const [selectedId, setSelectedId] = useState<string>();
  const [menu, setMenu] = useState<{ item: InboxItem; at: Point }>();
  const [error, setError] = useState<string>();
  const [archived, setArchived] = useState<InboxItem>();
  const now = new Date();
  const selected = items?.find((item) => item.id === selectedId) ?? items?.[0];

  const archive = async (item: InboxItem) => {
    setMenu(undefined);
    setError(undefined);
    if (!(await postJson(archiveUrl(item)))) {
      setError("アーカイブできませんでした");
      return;
    }
    setArchived(item);
    await reload();
  };

  const undoArchive = async (item: InboxItem) => {
    setArchived(undefined);
    if (!(await postJson(unarchiveUrl(item)))) {
      setError("元に戻せませんでした");
      return;
    }
    setSelectedId(item.id);
    await reload();
  };

  const openMenu = (item: InboxItem, event: MouseEvent) => {
    event.preventDefault();
    setSelectedId(item.id);
    setMenu({ item, at: { x: event.clientX, y: event.clientY } });
  };

  return (
    <>
      <section className="inbox-list panel">
        <div className="inbox-head">
          <h1>
            Inbox <span className="count">{items?.length ?? 0}</span>
          </h1>
          {visualizeToggle}
        </div>
        {items?.length === 0 && <p className="muted empty">まだ届いたものはありません。</p>}
        {error && <p className="form-error">{error}</p>}
        <ul>
          {items?.map((item) => (
            <li key={item.id}>
              <InboxRow
                item={item}
                projectLabel={projectLabelOf(item)}
                now={now}
                selected={item.id === selected?.id}
                onSelect={() => setSelectedId(item.id)}
                onContextMenu={(event) => openMenu(item, event)}
                onArchive={() => archive(item)}
              />
            </li>
          ))}
        </ul>
      </section>

      <section className="inbox-detail panel">
        {selected && <InboxDetail key={selected.id} item={selected} now={now} reload={reload} />}
      </section>

      {menu && (
        <InboxContextMenu at={menu.at} onClose={() => setMenu(undefined)} onArchive={() => archive(menu.item)} />
      )}
      {archived && (
        <Snackbar
          key={archived.id}
          message="アーカイブしました"
          actionLabel="元に戻す"
          onAction={() => undoArchive(archived)}
          onClose={() => setArchived(undefined)}
        />
      )}
    </>
  );
}

const snackbarMs = 6000;

// 画面の下に一定時間だけ出す通知。操作を取り消せるようにボタンを1つ添える
function Snackbar({
  message,
  actionLabel,
  onAction,
  onClose,
}: {
  message: string;
  actionLabel: string;
  onAction: () => void;
  onClose: () => void;
}) {
  // 親が描き直されても時間を数え直さないように、最新の onClose は ref で持つ
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const timer = setTimeout(() => closeRef.current(), snackbarMs);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="snackbar" role="status">
      <span>{message}</span>
      <button type="button" onClick={onAction}>
        {actionLabel}
      </button>
    </div>
  );
}

// 右クリックの位置に出すメニュー。popover で最前面に出すので、ほかの要素に隠れたり切れたりしない
function InboxContextMenu({ at, onClose, onArchive }: { at: Point; onClose: () => void; onArchive: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(at);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    element.showPopover();
    const { width, height } = element.getBoundingClientRect();
    setPosition(menuPosition(at, { width, height }, { width: window.innerWidth, height: window.innerHeight }));
    element.querySelector("button")?.focus();
  }, [at]);

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) {
        onClose();
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", onClose);
    window.addEventListener("scroll", onClose, true);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("scroll", onClose, true);
    };
  }, [onClose]);

  return (
    <div ref={ref} popover="manual" className="context-menu" role="menu" style={{ left: position.x, top: position.y }}>
      <button type="button" role="menuitem" onClick={onArchive}>
        <Archive size={18} />
        アーカイブ
        <kbd>E</kbd>
      </button>
    </div>
  );
}

function InboxRow({
  item,
  projectLabel,
  now,
  selected,
  onSelect,
  onContextMenu,
  onArchive,
}: {
  item: InboxItem;
  projectLabel?: string;
  now: Date;
  selected: boolean;
  onSelect: () => void;
  onContextMenu: (event: MouseEvent) => void;
  onArchive: () => void;
}) {
  return (
    <button
      type="button"
      className={`inbox-row ${selected ? "selected" : ""}`}
      onClick={onSelect}
      onContextMenu={onContextMenu}
      // メールソフトと同じく、選んだ項目は e キーでもアーカイブできる
      onKeyDown={(event) => {
        if (event.key === "e" && !event.metaKey && !event.ctrlKey && !event.altKey) {
          onArchive();
        }
      }}
    >
      <span className={`kind-icon ${item.kind}`}>
        <KindIcon kind={item.kind} size={22} />
      </span>
      <span className="inbox-row-body">
        <span className="inbox-row-head">
          <span className="inbox-row-title">{item.title}</span>
          <time>{formatInboxTime(item.receivedAt, now)}</time>
        </span>
        <span className="inbox-row-excerpt">{item.excerpt}</span>
        <span className="inbox-row-badges">
          <span className={`status ${item.status}`}>{statusLabels[item.status]}</span>
          {projectLabel && <span className="status project">{projectLabel}</span>}
          {item.memoryUpdated && (
            <span className="status memory">
              <Brain size={12} />
              記憶を更新
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

function InboxDetail({ item, now, reload }: { item: InboxItem; now: Date; reload: () => Promise<void> }) {
  const [instructionOpen, setInstructionOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string>();

  // 提案は「進める」でその指示文を実行し、実行結果は前回の続きを実行する
  const isSuggestion = item.kind === "suggestion";
  const base = isSuggestion ? `/api/suggestions/${item.id}` : `/api/inbox/${item.id}`;

  const proceed = async (extra?: string) => {
    setError(undefined);
    if (!(await postJson(isSuggestion ? `${base}/accept` : `${base}/continue`, { instruction: extra }))) {
      setError("実行を始められませんでした");
      return;
    }
    setInstructionOpen(false);
    setInstruction("");
    if (isSuggestion) {
      await reload();
      return;
    }
    setNotice("続きの実行を始めました。結果は Inbox に届きます。");
  };

  const { startedAt, finishedAt } = item.run;
  const runLabel = isSuggestion
    ? `提案：${formatInboxTime(startedAt, now)}`
    : `実行：${formatInboxTime(startedAt, now)} – ${formatClock(finishedAt)}（${minutesBetween(startedAt, finishedAt)}分）`;
  return (
    <>
      <div className="detail-head">
        <span className="kind-icon large">
          <KindIcon kind={item.kind} size={28} />
        </span>
        <div>
          <h2>{item.title}</h2>
          <p className="muted">{runLabel}</p>
        </div>
      </div>

      {item.worktree && <WorktreeInfo key={item.id} runId={item.id} worktree={item.worktree} />}
      {item.memoryUpdated && (
        <p className="memory-updated">
          <Brain size={16} />
          記憶を更新しました。元に戻すときは Schedules のタスクから行います。
        </p>
      )}
      {item.memoryChange && (
        <div className="memory-diff">
          <div>
            <span className="field-label">記憶（変更前）</span>
            <pre>{item.memoryChange.before || "（記憶なし）"}</pre>
          </div>
          <div>
            <span className="field-label">記憶（変更後）</span>
            <pre>{item.memoryChange.after || "（記憶なし）"}</pre>
          </div>
        </div>
      )}

      <div className="summary">
        <h3>サマリー</h3>
        <div className="markdown" dangerouslySetInnerHTML={{ __html: renderMarkdown(item.summary) }} />
        {item.kind !== "suggestion" && <PastAnswers key={item.id} runId={item.id} />}
      </div>

      {item.sections.length > 0 && (
        <div className="details">
          <h3>詳細</h3>
          <ul>
            {item.sections.map((section) => (
              <li key={section.heading}>
                <strong>{section.heading}</strong>
                <ul>
                  {section.items.map((text) => (
                    <li key={text}>{text}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      )}

      {item.canContinue && instructionOpen && (
        <div className="instruction">
          <textarea
            rows={4}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder="追加の指示（例：edit モードで進めて）"
          />
          <button
            type="button"
            className="primary"
            disabled={instruction.trim() === ""}
            onClick={() => proceed(instruction)}
          >
            指示を添えて実行
          </button>
        </div>
      )}
      {error && <p className="form-error">{error}</p>}
      {notice && <p className="form-notice">{notice}</p>}

      {item.canContinue && (
        <div className="actions">
          <button type="button" className="primary" onClick={() => proceed()}>
            <Play size={18} fill="currentColor" />
            進める
          </button>
          <button type="button" className="secondary" onClick={() => setInstructionOpen(!instructionOpen)}>
            <WandSparkles size={18} />
            指示を追加
          </button>
        </div>
      )}
    </>
  );
}
