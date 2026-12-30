// A run's copy of the tree let go once its job is over, its results always kept (Sam, 30 Dec 2026: « enlever la copie du jeu d'un test
// terminé en gardant toujours ses résultats »). A run's folder is that copy and .job (meta.json, log, artifacts). Every file the job wrote
// goes to .job/artifacts and is read back there against the one in the copy, byte for byte; only then the copy goes. At any doubt — one
// missing or different, a link or a folder that cannot be told — the whole copy stays, and why is said. .job is never removed here.
import { spawnSync } from "node:child_process";
import {
  closeSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  rmdirSync,
  rmSync,
  unlinkSync,
} from "node:fs";
import { dirname, join } from "node:path";

const WINDOWS = process.platform === "win32";
/** `cp` keeps the dates and, on APFS, shares the blocks: a film costs nothing twice */
const copy = (from: string, to: string) => {
  mkdirSync(dirname(to), { recursive: true });
  if (WINDOWS) copyFileSync(from, to);
  else if (spawnSync("cp", [process.platform === "darwin" ? "-cp" : "-p", from, to]).status !== 0) throw new Error(`${from} not copied`);
};

/** What the job wrote in its copy: changed since it began — by its text's date, or by its folder's record of it (a file moved in or
 *  unpacked with an older date). `odd`: what cannot be kept as a plain file. */
export function writtenSince(run: string, since: number): { files: string[]; odd: string[] } {
  const files: string[] = [];
  const odd: string[] = [];
  const walk = (at: string) => {
    for (const e of readdirSync(join(run, at), { withFileTypes: true })) {
      const f = at ? `${at}/${e.name}` : e.name;
      if (f === ".job") continue;
      if (f === "node_modules" && e.isSymbolicLink()) continue;
      if (e.name === "node_modules" || e.name === ".git" || e.name === ".job") {
        odd.push(f);
        continue;
      }
      if (e.isDirectory()) {
        walk(f);
        continue;
      }
      const s = lstatSync(join(run, f));
      if (Math.max(s.mtimeMs, s.ctimeMs, s.birthtimeMs) < since) continue;
      (e.isFile() ? files : odd).push(f);
    }
  };
  walk("");
  return { files, odd };
}

export const sameBytes = (a: string, b: string): boolean => {
  const size = lstatSync(a).size;
  if (lstatSync(b).size !== size) return false;
  const [x, y] = [openSync(a, "r"), openSync(b, "r")];
  try {
    const [p, q] = [Buffer.allocUnsafe(1 << 20), Buffer.allocUnsafe(1 << 20)];
    for (let at = 0; at < size; ) {
      const n = readSync(x, p, 0, p.length, at);
      if (!n || readSync(y, q, 0, n, at) !== n || p.compare(q, 0, n, 0, n) !== 0) return false;
      at += n;
    }
    return true;
  } finally {
    closeSync(x);
    closeSync(y);
  }
};

const artifacts = (run: string) => join(run, ".job/artifacts");

/** The job's files put in .job/artifacts; those that could not be. */
export function collect(run: string, since: number): string[] {
  const lost: string[] = [];
  for (const f of writtenSince(run, since).files)
    try {
      copy(join(run, f), join(artifacts(run), f));
    } catch {
      lost.push(f);
    }
  return lost;
}

/** Whether the run still holds its copy of the tree. */
export const hasCopy = (run: string): boolean => readdirSync(run).some((n) => n !== ".job");

/** The copy let go, or the reason it stays. */
export function slim(run: string, since: number): string | null {
  if (!existsSync(join(run, ".job/meta.json"))) return "no .job/meta.json";
  const { files, odd } = writtenSince(run, since);
  const bad = [
    ...odd.map((f) => `${f} (not a plain file)`),
    ...files.filter((f) => {
      const kept = join(artifacts(run), f);
      return !existsSync(kept) || !sameBytes(join(run, f), kept);
    }),
  ];
  if (bad.length) return `${bad.length} not in .job as the job left them: ${bad.slice(0, 5).join(", ")}${bad.length > 5 ? "…" : ""}`;
  // (the link first, alone: never what it points to — the base's node_modules, every run's; a junction on Windows)
  const link = join(run, "node_modules");
  if (lstatSync(link, { throwIfNoEntry: false })) WINDOWS ? rmdirSync(link) : unlinkSync(link);
  for (const n of readdirSync(run)) if (n !== ".job") rmSync(join(run, n), { recursive: true, force: true });
  return null;
}
