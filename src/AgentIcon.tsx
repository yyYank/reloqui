// claude と codex を一目で見分けるためのアイコン。SVG は public/icons/ に置き、<img> で読む
// agent は、実行中にタスクを削除したときなど分からないこともあるので null も受ける
export function AgentIcon({ agent }: { agent: string | null }) {
  if (agent !== "claude" && agent !== "codex") {
    return null;
  }
  return <img className={`agent-icon ${agent}`} src={`/icons/${agent}.svg`} alt="" width={14} height={14} />;
}
