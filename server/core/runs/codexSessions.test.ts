import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CodexSessions } from "./codexSessions";
import type { Run } from "./runStore";

const message = (text: string, phase: string, at: string) =>
  JSON.stringify({
    timestamp: at,
    type: "response_item",
    payload: { type: "message", role: "assistant", phase, content: [{ type: "output_text", text }] },
  });

describe("CodexSessions", () => {
  let dir: string;
  let sessions: CodexSessions;
  // codex は記録の場所と名前に手元の時刻を使うので、時差のある環境でも同じ結果になるよう手元の時刻で作る
  const startedAt = new Date(2026, 11, 25, 12, 41, 39);
  const run = (output: string): Run => ({
    id: "run-1",
    taskId: "task-1",
    status: "succeeded",
    startedAt: startedAt.toISOString(),
    output,
  });

  const writeSession = async (time: string, id: string, lines: string[]) => {
    const day = join(dir, "2026", "12", "25");
    await mkdir(day, { recursive: true });
    await writeFile(join(day, `rollout-2026-12-25T${time}-${id}.jsonl`), lines.join("\n"));
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-sessions-"));
    sessions = new CodexSessions(dir);
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // 最新の回答から 1 件ずつさかのぼり、途中経過の発言は出さず、申告の行と記憶を除いて返すことを検証する
  it("前の回答を新しい順に 1 件ずつ返す", async () => {
    await writeSession("12-41-39", "a", [
      message("確認します", "commentary", "2026-12-25T03:41:45.000Z"),
      message("最初の全文\nRELOQUI_STATUS: done", "final_answer", "2026-12-25T03:43:00.000Z"),
      message(
        "全員分の一覧\nRELOQUI_MEMORY_BEGIN\n記憶\nRELOQUI_MEMORY_END\nRELOQUI_STATUS: done",
        "final_answer",
        "2026-12-25T03:44:00.000Z",
      ),
      message("修正版：1 行\nRELOQUI_STATUS: done", "final_answer", "2026-12-25T03:45:00.000Z"),
    ]);
    const target = run("修正版：1 行\nRELOQUI_STATUS: done\n");

    expect(await sessions.get(target, 1)).toEqual({
      answer: { body: "全員分の一覧", at: "2026-12-25T03:44:00.000Z" },
      hasMore: true,
    });
    expect(await sessions.get(target, 2)).toEqual({
      answer: { body: "最初の全文", at: "2026-12-25T03:43:00.000Z" },
      hasMore: false,
    });
    expect(await sessions.get(target, 3)).toEqual({ answer: null, hasMore: false });
  });

  // 同じ時刻に別の実行が動いていても、最後の回答が実行の結果と一致する記録だけを使うことを検証する
  it("最後の回答が実行の結果と違う記録は使わない", async () => {
    await writeSession("12-41-39", "other", [
      message("別の実行の全文", "final_answer", "2026-12-25T03:43:00.000Z"),
      message("別の結果", "final_answer", "2026-12-25T03:44:00.000Z"),
    ]);
    await writeSession("12-41-40", "mine", [
      message("この実行の全文", "final_answer", "2026-12-25T03:43:00.000Z"),
      message("この結果", "final_answer", "2026-12-25T03:44:00.000Z"),
    ]);

    expect((await sessions.get(run("この結果"), 1)).answer?.body).toBe("この実行の全文");
  });

  // 結果が同じでも、実行の開始と離れた時刻の記録は別の実行なので使わないことを検証する
  it("開始の時刻が離れた記録は使わない", async () => {
    await writeSession("11-30-54", "old", [
      message("前の実行の全文", "final_answer", "2026-12-25T02:33:00.000Z"),
      message("同じ結果", "final_answer", "2026-12-25T02:34:00.000Z"),
    ]);

    expect(await sessions.get(run("同じ結果"), 1)).toEqual({ answer: null, hasMore: false });
  });

  // 書きかけや壊れた行があっても、読める行から返すことを検証する
  it("壊れた行は飛ばす", async () => {
    await writeSession("12-41-39", "a", [
      message("全文", "final_answer", "2026-12-25T03:43:00.000Z"),
      message("結果", "final_answer", "2026-12-25T03:44:00.000Z"),
      '{"timestamp":',
    ]);

    expect((await sessions.get(run("結果"), 1)).answer?.body).toBe("全文");
  });

  // codex を使わない実行など、記録のフォルダがなくてもエラーにせず「ない」と返すことを検証する
  it("記録がなければ、前の回答はないと返す", async () => {
    expect(await sessions.get(run("結果"), 1)).toEqual({ answer: null, hasMore: false });
  });
});
