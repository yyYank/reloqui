import { describe, expect, it } from "vitest";
import { app } from "./app";

describe("app", () => {
  // ヘルスチェックAPIが起動確認用のstatusを返すことを検証する
  it("GET /api/health は status ok を返す", async () => {
    const res = await app.request("/api/health");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });
});
