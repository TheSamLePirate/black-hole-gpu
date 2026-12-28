// Where the on-board computer's saved disk (`/data`: /home/pilot, the installed packages) is kept, and how it gets there. Pure.
//
// Up to unkernel 0.2.0 it lived in IndexedDB. Since 0.3.0 the kernel's worker can keep it in the origin's private file system (OPFS),
// several times faster: a player's disk is copied there once (src/obc/disk.ts), and the first copy stays, fenced, until the new one has
// been started from at another start of the page. No path loses a disk: what cannot be moved is used where it is.

/** What is saved in one place (unkernel's DataDiskInfo, the fields read here). */
export interface DiskFound {
  exists: boolean;
  /** usable: seeded, or finished being made */
  complete: boolean;
  /** IndexedDB: moved to OPFS, its blocks kept until cleared */
  fenced?: boolean;
  /** why it is fenced: « fresh » set aside for a new disk; « migrating » by a copy whose end is not confirmed; « migrated » */
  fencedFor?: "fresh" | "migrating" | "migrated";
  /** IndexedDB: its blocks */
  blocks?: number;
  uid?: string;
  gen?: number;
  /** OPFS: another worker holds it */
  inUse?: boolean;
}

export interface DiskFacts {
  /** the player's choice: kept, or in memory only */
  persist: boolean;
  /** this tab holds the disk's lock (another tab of the game's on-board computer does not) */
  owner: boolean;
  /** this browser has OPFS */
  opfsHere: boolean;
  idb: DiskFound;
  opfs: DiskFound;
}

export type DiskPlan =
  /** in memory only: nothing saved — the player's choice, another tab's disk, or a disk moved to an OPFS this browser no longer gives */
  | { use: "memory"; why: "asked" | "other-tab" | "opfs-gone" }
  /** in IndexedDB, as before 0.3.0: no OPFS here */
  | { use: "idb" }
  /** in OPFS: `move` the IndexedDB one copied there first; `unfence` a copy cut off half-way: its source freed, then copied again */
  | { use: "opfs"; move?: boolean; unfence?: boolean };

/** Whether an IndexedDB disk still holds the player's files. */
const holds = (d: DiskFound) => d.exists && d.complete && (d.blocks ?? 1) > 0;

export function planDisk(f: DiskFacts): DiskPlan {
  if (!f.persist) return { use: "memory", why: "asked" };
  if (!f.owner) return { use: "memory", why: "other-tab" };
  if (!f.opfsHere) return f.idb.fenced ? { use: "memory", why: "opfs-gone" } : { use: "idb" };
  // (a finished one in OPFS is this version's: never written over by a copy; one still held by a closing worker is waited for)
  if (f.opfs.complete || f.opfs.inUse) return { use: "opfs" };
  if (!holds(f.idb)) return { use: "opfs" };
  if (!f.idb.fenced) return { use: "opfs", move: true };
  // (fenced, and no finished disk in OPFS: the copy was cut off between the two, or its files are gone — the source still has them all;
  // one set aside on purpose for a new disk is not taken back)
  return f.idb.fencedFor === "fresh" ? { use: "opfs" } : { use: "opfs", unfence: true, move: true };
}

/** What the page remembers of a moved disk: its identity, the starts made from the new copy. */
export interface MovedDisk {
  uid: string;
  starts: number;
}

/**
 * The old copy may go: it is fenced, the new one is the same disk (its uid), written since (its generation), and this is at least the
 * second start from it.
 */
export function oldCopyDone(f: Pick<DiskFacts, "idb" | "opfs">, moved: MovedDisk | null): boolean {
  const { idb, opfs } = f;
  if (!idb.fenced || !(idb.blocks! > 0) || !opfs.complete || !idb.uid || idb.uid !== opfs.uid) return false;
  return (opfs.gen ?? 0) > (idb.gen ?? 0) && moved?.uid === opfs.uid && moved.starts >= 2;
}
