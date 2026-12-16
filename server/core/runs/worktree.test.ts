import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGitWorktrees } from "./worktree";

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], {
    cwd,
    encoding: "utf8",
  }).trim();

describe("createGitWorktrees", () => {
  let dir: string;
  let work: string;
  let upstream: string;

  // リモート（bare）と、それを clone した作業フォルダを作る。clone のあとでリモートだけが 1 つ進む
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "reloqui-worktree-"));
    upstream = join(dir, "upstream");
    await mkdir(upstream);
    git(upstream, "init", "-b", "main");
    await writeFile(join(upstream, "a.txt"), "1\n");
    git(upstream, "add", ".");
    git(upstream, "commit", "-m", "first");
    git(dir, "clone", "--bare", upstream, "remote.git");
    git(dir, "clone", join(dir, "remote.git"), "work");
    work = join(dir, "work");
    await writeFile(join(upstream, "a.txt"), "2\n");
    git(upstream, "commit", "-am", "second");
    git(upstream, "push", join(dir, "remote.git"), "main");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  // リモートのデフォルトブランチの最新から、実行ごとのブランチで worktree を作ることを検証する
  it("リモートのデフォルトブランチから worktree を作る", async () => {
    const worktrees = createGitWorktrees(join(dir, "worktrees"));

    const worktree = await worktrees.create(work, "run-1");

    expect(worktree).toEqual({ path: join(dir, "worktrees", "run-1"), branch: "reloqui/run-1", repoDir: work });
    expect(await readFile(join(worktree.path, "a.txt"), "utf8")).toBe("2\n");
    expect(git(worktree.path, "branch", "--show-current")).toBe("reloqui/run-1");
  });

  // 作業中の変更とブランチがある作業フォルダから作っても、元の作業ツリーとブランチが変わらないことを検証する
  it("元の作業フォルダの作業ツリーとブランチを変えない", async () => {
    git(work, "switch", "-c", "my-work");
    await writeFile(join(work, "a.txt"), "作業中\n");

    await createGitWorktrees(join(dir, "worktrees")).create(work, "run-1");

    expect(git(work, "branch", "--show-current")).toBe("my-work");
    expect(await readFile(join(work, "a.txt"), "utf8")).toBe("作業中\n");
  });

  // git リポジトリではない作業フォルダでは、直し方を添えて失敗することを検証する
  it("git リポジトリでなければ直し方を添えて失敗する", async () => {
    const plain = join(dir, "plain");
    await mkdir(plain);

    await expect(createGitWorktrees(join(dir, "worktrees")).create(plain, "run-1")).rejects.toThrow(
      "作業フォルダが git リポジトリではありません",
    );
  });

  // リモートのデフォルトブランチが分からないときは、直すコマンドを添えて失敗することを検証する。
  // 新しい git は fetch で origin/HEAD を作り直すので、作り直さない設定にしてから消す
  it("リモートのデフォルトブランチが分からなければ直すコマンドを添えて失敗する", async () => {
    git(work, "config", "remote.origin.followRemoteHEAD", "never");
    git(work, "remote", "set-head", "origin", "--delete");

    await expect(createGitWorktrees(join(dir, "worktrees")).create(work, "run-1")).rejects.toThrow(
      "git remote set-head origin --auto",
    );
  });

  // 何も変えていない worktree は、受け取っていない変更がないと答えることを検証する
  it("何も変えていなければ受け取っていない変更はない", async () => {
    const worktrees = createGitWorktrees(join(dir, "worktrees"));
    const worktree = await worktrees.create(work, "run-1");

    expect(await worktrees.pending(worktree)).toEqual({ uncommitted: [], commits: [] });
  });

  // commit していない変更と、どのリモートにもないコミットを、受け取っていない変更として返すことを検証する
  it("commit していない変更とリモートにないコミットを返す", async () => {
    const worktrees = createGitWorktrees(join(dir, "worktrees"));
    const worktree = await worktrees.create(work, "run-1");
    await writeFile(join(worktree.path, "b.txt"), "新しい\n");
    git(worktree.path, "add", "b.txt");
    git(worktree.path, "commit", "-m", "b を足す");
    await writeFile(join(worktree.path, "a.txt"), "書きかけ\n");

    const pending = await worktrees.pending(worktree);

    expect(pending.uncommitted).toEqual([" M a.txt"]);
    expect(pending.commits).toEqual([expect.stringContaining("b を足す")]);
  });

  // 片付けると、フォルダと git worktree の登録が消え、ブランチは残ることを検証する
  it("片付けるとフォルダと登録が消えてブランチは残る", async () => {
    const worktrees = createGitWorktrees(join(dir, "worktrees"));
    const worktree = await worktrees.create(work, "run-1");
    await writeFile(join(worktree.path, "a.txt"), "書きかけ\n");

    await worktrees.remove(worktree);

    expect(existsSync(worktree.path)).toBe(false);
    expect(git(work, "worktree", "list")).not.toContain("run-1");
    expect(git(work, "branch", "--list", "reloqui/run-1")).toContain("reloqui/run-1");
  });

  // すでにフォルダがない worktree を片付けても失敗せず、登録が消え、変更なしと答えることを検証する
  it("フォルダがない worktree を片付けても失敗しない", async () => {
    const worktrees = createGitWorktrees(join(dir, "worktrees"));
    const worktree = await worktrees.create(work, "run-1");
    await rm(worktree.path, { recursive: true, force: true });

    expect(await worktrees.pending(worktree)).toEqual({ uncommitted: [], commits: [] });
    await worktrees.remove(worktree);

    expect(git(work, "worktree", "list")).not.toContain("run-1");
  });

  // 片付けたあとに作り直すと、残したブランチのコミットが入った worktree が同じ場所にできることを検証する
  it("片付けた worktree をブランチから作り直す", async () => {
    const worktrees = createGitWorktrees(join(dir, "worktrees"));
    const worktree = await worktrees.create(work, "run-1");
    await writeFile(join(worktree.path, "b.txt"), "新しい\n");
    git(worktree.path, "add", "b.txt");
    git(worktree.path, "commit", "-m", "b を足す");
    await worktrees.remove(worktree);

    await worktrees.restore(worktree);
    await worktrees.restore(worktree);

    expect(await readFile(join(worktree.path, "b.txt"), "utf8")).toBe("新しい\n");
    expect(git(worktree.path, "branch", "--show-current")).toBe("reloqui/run-1");
  });
});
