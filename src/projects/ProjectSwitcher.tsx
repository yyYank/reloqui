import { Check, ChevronsUpDown, Search } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { filterChoices, isPaletteShortcut, moveCursor, paletteChoices, selectedLabel } from "./projectPalette";

type ProjectChoice = { id: string; name: string };

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

// 左のメニューの上に置く Project の切り替え。ボタンを押すか ⌘K（Ctrl+K）でパレットを開く
export function ProjectSwitcher({
  projects,
  selectedProject,
  onSelect,
}: {
  projects: ProjectChoice[];
  selectedProject: string;
  onSelect: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (isPaletteShortcut(event)) {
        event.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <button type="button" className="project-switcher" onClick={() => setOpen(true)}>
        <span className="project-switcher-label">
          <span className="project-switcher-caption">Project</span>
          <span className="project-switcher-name">{selectedLabel(selectedProject, projects)}</span>
        </span>
        <kbd>{isMac ? "⌘K" : "Ctrl K"}</kbd>
        <ChevronsUpDown size={18} />
      </button>
      {open && (
        <ProjectPalette
          projects={projects}
          selectedProject={selectedProject}
          onSelect={(value) => {
            setOpen(false);
            onSelect(value);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function ProjectPalette({
  projects,
  selectedProject,
  onSelect,
  onClose,
}: {
  projects: ProjectChoice[];
  selectedProject: string;
  onSelect: (value: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const choices = filterChoices(paletteChoices(projects), query);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setCursor(moveCursor(cursor, event.key === "ArrowDown" ? 1 : -1, choices.length));
    } else if (event.key === "Enter" && choices[cursor]) {
      event.preventDefault();
      onSelect(choices[cursor].value);
    }
  };

  return (
    // Esc は dialog が閉じるので、その知らせで親の状態も戻す。外側を押しても閉じる
    <dialog
      ref={ref}
      className="project-palette"
      onClose={onClose}
      onClick={(event) => event.target === ref.current && onClose()}
      onKeyDown={onKeyDown}
    >
      <label className="project-palette-search">
        <Search size={18} />
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setCursor(0);
          }}
          placeholder="Project を探す"
          aria-label="Project を探す"
        />
      </label>
      <ul>
        {choices.length === 0 && <li className="muted project-palette-empty">見つかりません</li>}
        {choices.map((choice, index) => (
          <li key={choice.value}>
            <button
              type="button"
              className={index === cursor ? "active" : ""}
              onMouseEnter={() => setCursor(index)}
              onClick={() => onSelect(choice.value)}
            >
              {choice.label}
              {choice.value === selectedProject && <Check size={16} />}
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
