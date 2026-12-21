import { describe, expect, it } from "vitest";
import { stopRun } from "./stopRun";

describe("stopRun", () => {
  // その実行の停止を頼み、受け付けられたら成功を返すことを検証する
  it("実行の停止を頼む", async () => {
    const calls: unknown[] = [];
    const fetchFn = (async (url: string, init?: RequestInit) => {
      calls.push([url, init?.method]);
      return new Response(null, { status: 202 });
    }) as typeof fetch;

    expect(await stopRun("run-1", fetchFn)).toEqual({ ok: true });
    expect(calls).toEqual([["/api/runs/run-1/stop", "POST"]]);
  });

  // 断られたときはサーバーの理由を、つながらないときはその理由を返すことを検証する
  it("止められなかったら理由を返す", async () => {
    const refused = (async () => Response.json({ error: "実行中ではありません" }, { status: 409 })) as typeof fetch;
    const offline = (async () => {
      throw new Error("Failed to fetch");
    }) as typeof fetch;

    expect(await stopRun("run-1", refused)).toEqual({ ok: false, message: "実行中ではありません" });
    expect(await stopRun("run-1", offline)).toEqual({ ok: false, message: "Failed to fetch" });
  });
});
