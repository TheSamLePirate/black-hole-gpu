// git gives a hook the repository it works on (GIT_DIR, GIT_INDEX_FILE, GIT_PREFIX…), and every process started from the hook inherits
// it: a push made from a worktree, a test's `git init` in its own temporary directory then rewrote the REAL repository's configuration —
// `core.bare = true`, every checkout of it refused, 28 Dec 2026. Whatever starts tests or works in another tree lets go of them first.

/** The variables that point git at a repository, taken out of an environment (this process's by default); their names. */
export function dropGitEnv(env: Record<string, string | undefined> = process.env): string[] {
  const names = Object.keys(env).filter((k) =>
    /^GIT_(DIR|WORK_TREE|INDEX_FILE|PREFIX|COMMON_DIR|OBJECT_DIRECTORY|NAMESPACE|ALTERNATE_OBJECT_DIRECTORIES)$/.test(k),
  );
  for (const k of names) delete env[k];
  return names;
}
