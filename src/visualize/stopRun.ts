export type StopResult = { ok: true } | { ok: false; message: string };

// 実行中のものを止めるよう頼む。止まるまでは少しかかるので、終わったかどうかは進行中の様子で確かめる
export async function stopRun(runId: string, fetchFn: typeof fetch = fetch): Promise<StopResult> {
  try {
    const res = await fetchFn(`/api/runs/${runId}/stop`, { method: "POST" });
    if (res.ok) {
      return { ok: true };
    }
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    return { ok: false, message: body.error ?? `停止できませんでした（${res.status}）` };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}
