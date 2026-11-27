import {
  Calendar,
  Clock,
  Ellipsis,
  FileText,
  Inbox as InboxIcon,
  LayoutPanelLeft,
  type LucideIcon,
  Play,
  Settings,
  Sun,
  User,
  WandSparkles,
} from "lucide-react";
import { useState } from "react";
import "./App.css";
import { dummyItems } from "./inbox/dummyItems";
import { formatInboxTime } from "./inbox/formatInboxTime";
import type { InboxItem, InboxKind, InboxStatus } from "./inbox/types";

const navItems: { label: string; icon: LucideIcon }[] = [
  { label: "Inbox", icon: InboxIcon },
  { label: "Projects", icon: LayoutPanelLeft },
  { label: "Schedules", icon: Calendar },
  { label: "History", icon: Clock },
];

const statusLabels: Record<InboxStatus, string> = {
  "needs-review": "要確認",
  done: "完了",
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
  const Icon = kind === "report" ? Sun : FileText;
  return <Icon size={size} />;
}

function minutesBetween(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / 60_000);
}

function formatClock(date: Date): string {
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function App() {
  const [selectedId, setSelectedId] = useState(dummyItems[0]?.id);
  const now = new Date();
  const selected = dummyItems.find((item) => item.id === selectedId);
  const reviewCount = dummyItems.filter((item) => item.status === "needs-review").length;

  return (
    <div className="app">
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
        <ul>
          {navItems.map(({ label, icon: Icon }) => (
            <li key={label}>
              <button type="button" className={`nav-item ${label === "Inbox" ? "active" : ""}`}>
                <Icon size={20} />
                <span>{label}</span>
                {label === "Inbox" && <span className="nav-count">{reviewCount}</span>}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="nav-item">
          <Settings size={20} />
          <span>Settings</span>
        </button>
      </nav>

      <section className="inbox-list panel">
        <h1>
          Inbox <span className="count">{dummyItems.length}</span>
        </h1>
        <ul>
          {dummyItems.map((item) => (
            <li key={item.id}>
              <InboxRow
                item={item}
                now={now}
                selected={item.id === selectedId}
                onSelect={() => setSelectedId(item.id)}
              />
            </li>
          ))}
        </ul>
      </section>

      <section className="inbox-detail panel">{selected && <InboxDetail item={selected} now={now} />}</section>
    </div>
  );
}

function InboxRow({
  item,
  now,
  selected,
  onSelect,
}: {
  item: InboxItem;
  now: Date;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button type="button" className={`inbox-row ${selected ? "selected" : ""}`} onClick={onSelect}>
      <span className={`kind-icon ${item.kind}`}>
        <KindIcon kind={item.kind} size={22} />
      </span>
      <span className="inbox-row-body">
        <span className="inbox-row-head">
          <span className="inbox-row-title">{item.title}</span>
          <time>{formatInboxTime(item.receivedAt, now)}</time>
        </span>
        <span className="inbox-row-excerpt">{item.excerpt}</span>
        <span className={`status ${item.status}`}>{statusLabels[item.status]}</span>
      </span>
    </button>
  );
}

function InboxDetail({ item, now }: { item: InboxItem; now: Date }) {
  const { startedAt, finishedAt } = item.run;
  const runLabel = `実行：${formatInboxTime(startedAt, now)} – ${formatClock(finishedAt)}（${minutesBetween(startedAt, finishedAt)}分）`;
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

      <div className="summary">
        <h3>サマリー</h3>
        <p>{item.summary}</p>
      </div>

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

      <div className="actions">
        <button type="button" className="primary">
          <Play size={18} fill="currentColor" />
          進める
        </button>
        <button type="button" className="secondary">
          <WandSparkles size={18} />
          指示を追加
        </button>
        <button type="button" className="secondary icon-only" aria-label="その他の操作">
          <Ellipsis size={20} />
        </button>
      </div>
    </>
  );
}
