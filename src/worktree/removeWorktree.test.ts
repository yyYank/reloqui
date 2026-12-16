import { describe, expect, it } from "vitest";
import { removeWorktree } from "./removeWorktree";

// 呼ばれた URL と本文を残し、決めた応答を返す fetch
function fakeFetch(response: Response) {
  const calls: { url: string; body: unknown }[] = [];
  const fetchFn = (async (url: string, init?: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init?.body ?? "{}")) });
    return response;
  }) as typeof fetch;
  return { calls, fetchFn };
}

describe("removeWorktree", () => {
  // 204 なら片付けたと答え、確かめた印を本文で送ることを検証する
  it("204 なら片付けたと答える", async () => {
    const { calls, fetchFn } = fakeFetch(new Response(null, { status: 204 }));

    expect(await removeWorktree("run-1", true, fetchFn)).toEqual({ kind: "removed" });
    expect(calls).toEqual([{ url: "/api/runs/run-1/worktree/remove", body: { confirmed: true } }]);
  });

  // 409 なら、受け取っていない変更の中身を返すことを検証する
  it("409 なら受け取っていない変更を返す", async () => {
    const pending = { uncommitted: [" M a.txt"], commits: ["abc 更新"] };
    const { fetchFn } = fakeFetch(Response.json({ error: "受け取っていない変更があります", pending }, { status: 409 }));

    expect(await removeWorktree("run-1", false, fetchFn)).toEqual({ kind: "pending", pending });
  });

  // それ以外の失敗は、サーバーが返した理由を見せることを検証する
  it("失敗したらサーバーの理由を返す", async () => {
    const { fetchFn } = fakeFetch(Response.json({ error: "worktree を片付けられませんでした: x" }, { status: 500 }));

    expect(await removeWorktree("run-1", false, fetchFn)).toEqual({
      kind: "error",
      message: "worktree を片付けられませんでした: x",
    });
  });
});
