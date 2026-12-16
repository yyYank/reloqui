import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 15174,
    proxy: {
      "/api": "http://127.0.0.1:13100",
    },
    // data/worktrees/ には別のリポジトリの worktree が丸ごと入るので、見張らない
    watch: { ignored: ["**/data/**"] },
  },
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "server/**/*.test.ts"],
  },
});
