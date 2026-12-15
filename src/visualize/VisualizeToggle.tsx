export function VisualizeToggle({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="visualize-toggle" onClick={onToggle}>
      <span className="visualize-toggle-track" aria-hidden="true" />
      Visualize
    </button>
  );
}
