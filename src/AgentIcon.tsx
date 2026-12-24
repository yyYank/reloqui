import type { AgentName } from "./schedules/scheduleForm";

// claude と codex を一目で見分けるためのアイコン。SVG は public/icons/ に置き、<img> で読む
export function AgentIcon({ agent }: { agent: AgentName }) {
  if (agent !== "claude" && agent !== "codex") {
    return null;
  }
  return <img className={`agent-icon ${agent}`} src={`/icons/${agent}.svg`} alt="" width={14} height={14} />;
}
