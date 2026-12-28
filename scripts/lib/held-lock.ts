// One at a time across processes, held by the kernel: a file of SQLite's locked while the work runs. The lock goes with its process
// however it ends, so none is ever « abandoned »: nothing to guess, nothing to clear. (28 Dec 2026: the mini's send lock was a folder
// made first and signed a moment after; a waiter looking in between found no owner, cleared it and sent its tree over another
// session's — a run played on another branch's code, another showed a blank page.)
import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

/** `f` run while `path` is held; `waiting` is told once when another process has it. */
export async function whileHeld<T>(path: string, f: () => Promise<T>, waiting?: () => void, every = 500): Promise<T> {
  mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path, { create: true });
  try {
    for (let i = 0; ; i++) {
      try {
        db.exec("BEGIN EXCLUSIVE");
        break;
      } catch (e) {
        if (!/busy|locked/i.test(`${(e as { code?: string }).code} ${(e as Error).message}`)) throw e;
        if (i === 0) waiting?.();
        await Bun.sleep(every);
      }
    }
    return await f();
  } finally {
    // (closed, its transaction ends: the next one takes it)
    db.close();
  }
}
