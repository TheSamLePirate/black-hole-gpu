import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dropGitEnv } from "../scripts/lib/git-env";

// The hook's environment let go before the tests (scripts/lib/git-env.ts): two throwaway repositories, one standing for the pushed one.

const run = (cmd: string[], cwd: string, env: Record<string, string | undefined>) => Bun.spawnSync(cmd, { cwd, env });

test("a test's `git init` leaves the pushed repository alone; with the hook's variables kept, it would not", () => {
  const dir = mkdtempSync(join(tmpdir(), "kerr-git-env-"));
  try {
    const clean = { ...process.env };
    dropGitEnv(clean);
    for (const d of ["pushed", "test-a", "test-b"]) run(["mkdir", d], dir, clean);
    const pushed = join(dir, "pushed");
    run(["git", "init", "-q"], pushed, clean);
    const who = ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null"];
    run(["git", ...who, "commit", "-q", "--allow-empty", "-m", "one"], pushed, clean);
    run(["git", "worktree", "add", "-q", "--detach", join(dir, "wt")], pushed, clean);
    const config = join(dir, "pushed", ".git", "config");
    const before = readFileSync(config, "utf8");
    // (pushed from a worktree: git takes its GIT_DIR, under .git/worktrees, for a bare repository)
    const hook: Record<string, string | undefined> = { ...clean, GIT_DIR: join(pushed, ".git", "worktrees", "wt"), GIT_PREFIX: "" };
    const freed = { ...hook };
    expect(dropGitEnv(freed).sort()).toEqual(["GIT_DIR", "GIT_PREFIX"]);
    run(["git", "init", "-q"], join(dir, "test-a"), freed);
    expect(readFileSync(config, "utf8")).toBe(before);
    // (positive witness: the defect of 28 Dec 2026)
    run(["git", "init", "-q"], join(dir, "test-b"), hook);
    expect(readFileSync(config, "utf8")).toContain("bare = true");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the hook and the push's tests let go of it before starting anything", () => {
  for (const f of ["pre-push.ts", "push-tests.ts"]) {
    const s = readFileSync(join(import.meta.dir, "../scripts", f), "utf8");
    const main = s.slice(Math.max(s.indexOf("async function main()"), s.indexOf("if (import.meta.main) {\n  dropGitEnv")));
    expect(main.indexOf("dropGitEnv()")).toBeGreaterThan(-1);
    expect(main.slice(0, main.indexOf("dropGitEnv()"))).not.toMatch(/spawn|\$`/);
  }
});
