// What a tree sent to another machine must be made of (scripts/remote.ts → scripts/remote-runner.ts): each file's size and path. The
// run's copy is held against it before anything is played there: a run on a mix of two trees says nothing, or worse, something false.
import { lstatSync } from "node:fs";
import { join } from "node:path";

/** rsync's options for a tree sent into the base (its files' names on stdin). `again`: the same worktree as the last one — sizes and dates tell.
 *  Another one's: the same files at other dates; `--checksum`, a file written again only if its text differs. By its date, it was: a new one in
 *  the base, and the runs before it kept the old whole, no longer shared. (30 Dec 2026, on the mini, 14 030 files, 1.8 GB: another worktree's
 *  send, 15 s and all of it written again by dates, 17 s and 16 files by their text; the same one's, 5.5 s and 18: by dates, then.) */
export const sendTree = (again: boolean): string[] => ["-a", ...(again ? [] : ["--checksum"]), "--from0", "--files-from=-", "--stats"];

/** Whose tree the base holds: a name in the base itself, taken at a send's start, left again once its run is made. Every tool's `prepare` rids the
 *  base of what its tree lacks: a worktree at an older commit, sending by its own older remote.ts, takes the name away without knowing it, and the
 *  next send goes by the texts (30 Dec 2026: kept beside the base, the name outlived such a send — 1.8 GB written again for dates). A send cut
 *  short leaves none either. */
export const FROM = ".kerr-from";
export const takeFrom = (dir: string): string =>
  `mkdir -p ${dir}/base && { cat ${dir}/base/${FROM} 2>/dev/null; rm -f ${dir}/base/${FROM}; }`;
export const leaveFrom = (dir: string, from: string): string => `printf %s '${from}' > ${dir}/base/${FROM}`;

/** The scripts a command names that git ignores — a session's probe, zz-* —: they are here, and are never sent. (29 Dec 2026: such a run waited
 *  16 min for its turn on the mini, to say the file was not there.) */
export function notSent(words: readonly string[], root = "."): string[] {
  const files = words
    .map((w) => w.replace(/^['"]|['"]$/g, ""))
    .filter((w) => /\.(ts|tsx|js|mjs|sh)$/.test(w) && lstatSync(join(root, w), { throwIfNoEntry: false })?.isFile());
  if (!files.length) return [];
  const r = Bun.spawnSync(["git", "check-ignore", "--stdin", "-z"], {
    cwd: root,
    stdin: new TextEncoder().encode(files.join("\0")),
    stderr: "ignore",
  });
  return r.stdout.toString().split("\0").filter(Boolean);
}

/** `size\tpath`, NUL-separated: the regular files (a link has no size to compare: its path alone). */
export function manifestOf(files: readonly string[], root = "."): string {
  return files
    .map((f) => {
      const s = lstatSync(join(root, f), { throwIfNoEntry: false });
      return `${s?.isFile() ? s.size : ""}\t${f}`;
    })
    .join("\0");
}

export interface Wanted {
  path: string;
  /** null: any */
  size: number | null;
}
export const readManifest = (text: string): Wanted[] =>
  text
    .split("\0")
    .filter(Boolean)
    .map((l) => {
      const i = l.indexOf("\t");
      return { path: l.slice(i + 1), size: i > 0 ? Number(l.slice(0, i)) : null };
    });

/** The files of `want` that `root` lacks, or holds with another size. */
export const misfits = (want: readonly Wanted[], root: string): string[] =>
  want
    .filter(({ path, size }) => {
      const s = lstatSync(join(root, path), { throwIfNoEntry: false });
      return !s || (size !== null && s.size !== size);
    })
    .map((w) => w.path);
