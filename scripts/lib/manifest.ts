// What a tree sent to another machine must be made of (scripts/remote.ts → scripts/remote-runner.ts): each file's size and path. The
// run's copy is held against it before anything is played there: a run on a mix of two trees says nothing, or worse, something false.
import { lstatSync } from "node:fs";
import { join } from "node:path";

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
