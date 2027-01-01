// What a run plays, by its content (docs/PLAN-ORCHESTRATEUR-E2E.md OR0): the commit's name says nothing of what a checkout has changed or
// added, and a job's copy on another Mac has no git. Two runs of one fingerprint played the same files; one byte changed, another fingerprint.
// Markdown is left out: no run reads it, and a journal is written between two tries.
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, readlinkSync, statSync } from "node:fs";
import { join } from "node:path";
import { dropGitEnv } from "./git-env";

const git = (cwd: string, ...args: string[]): string | null => {
  // (from a hook, git's variables name another repository than `cwd`'s)
  const env = { ...process.env };
  dropGitEnv(env);
  // (a git that does not answer leaves the run without a fingerprint, never without a start)
  const p = Bun.spawnSync(["git", "-C", cwd, ...args], { stdout: "pipe", stderr: "ignore", env, timeout: 30_000 });
  return p.exitCode === 0 ? p.stdout.toString() : null;
};
const short = (h: { digest(e: "hex"): string }) => h.digest("hex").slice(0, 12);
/** bytes: over it a file is known by its size and date (a film, an archive nobody ignored) */
const WHOLE = 32e6;

/** A file's content, hashed; a link by where it points; gone: said. */
function contentOf(path: string): string {
  try {
    const s = lstatSync(path);
    if (s.isSymbolicLink()) return `link ${readlinkSync(path)}`;
    if (!s.isFile()) return "no file";
    if (s.size > WHOLE) return `${s.size} ${s.mtimeMs}`;
    return createHash("sha256").update(readFileSync(path)).digest("hex");
  } catch {
    return "gone";
  }
}

/** The fingerprint of the checkout at `cwd`, its changed and untracked files as they are now; "" where there is no git. */
export function treeOf(cwd = process.cwd()): string {
  const root = git(cwd, "rev-parse", "--show-toplevel")?.trim();
  const list = root ? git(root, "ls-tree", "-r", "HEAD") : null;
  const changed = root ? git(root, "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all") : null;
  if (!root || list === null || changed === null) return "";
  const h = createHash("sha256");
  for (const l of list.split("\n")) if (!l.endsWith(".md")) h.update(`${l}\n`);
  const now = changed
    .split("\0")
    .filter((l) => l && !l.endsWith(".md"))
    .map((l) => l.slice(3))
    .sort();
  for (const f of now) h.update(`${f} ${contentOf(join(root, f))}\n`);
  return short(h);
}

/** Variables of the shell or the agent that asks, never of what is asked. One missing here only makes two runs look different. */
const OF_THE_SHELL =
  /^(_|PWD|OLDPWD|SHLVL|TMPDIR|SHELL|USER|LOGNAME|HOME|PATH|LANG|LC_.*|TERM.*|COLORTERM|FORCE_COLOR|NO_COLOR|COLUMNS|LINES|COMMAND_MODE|GIT_.*|SSH_.*|XPC_.*|__CF.*|Malloc.*|HOMEBREW_.*|PNPM_.*|COREPACK_.*|OSLog.*|NoDefault.*|MCP_.*|AI_AGENT|CLAUDE.*|CODEX.*|T3.*|VP_HOME|npm_.*|KERR_LAB_RUN|KERR_LAB_LABEL|KERR_TREE|KERR_COMMIT|KERR_REMOTE_JOB|E2E_RUN|E2E_REPORT_ROOT|E2E_SUMMARY)$/;

/** What is asked of it: the words, the variables given, and the content of the files the words name (a script in a temporary folder is not in the tree). */
export function askOf(words: readonly string[], env: Record<string, string | undefined> = process.env, cwd = process.cwd()): string {
  const h = createHash("sha256");
  for (const w of words) {
    h.update(`${w}\n`);
    for (const t of w.split(/[\s'"=;|&()<>]+/)) {
      if (!t.includes("/") && !t.includes(".")) continue;
      const p = t.startsWith("/") ? t : join(cwd, t);
      if (existsSync(p) && statSync(p).isFile()) h.update(`${contentOf(p)}\n`);
    }
  }
  for (const k of Object.keys(env).sort()) if (!OF_THE_SHELL.test(k)) h.update(`${k}=${env[k] ?? ""}\n`);
  return short(h);
}
