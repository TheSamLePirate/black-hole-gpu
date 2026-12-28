// Where the on-board computer's saved disk is, and its move from IndexedDB to OPFS (src/obc/disk-plan.ts): every state the two places
// can be in, judged by what must never happen — a player's /home/pilot lost, or written over.
import { expect, test } from "bun:test";
import { guestMemoryMiB } from "../src/obc/runtime";
import { DISK_NOT_MOVED, WHY } from "../src/obc/disk";
import { type DiskFacts, type DiskFound, type DiskPlan, oldCopyDone, planDisk } from "../src/obc/disk-plan";
import FR from "../src/i18n/fr-obc";

const NONE: DiskFound = { exists: false, complete: false };
const IDB: DiskFound = { exists: true, complete: true, blocks: 900, uid: "a", gen: 7, fenced: false };
const OPFS: DiskFound = { exists: true, complete: true, uid: "a", gen: 9 };
const facts = (p: Partial<DiskFacts> = {}): DiskFacts => ({ persist: true, owner: true, opfsHere: true, idb: NONE, opfs: NONE, ...p });

test("a new player's disk is made in OPFS; one of before 0.3.0 is moved there; then it is used there", () => {
  expect(planDisk(facts())).toEqual({ use: "opfs" });
  expect(planDisk(facts({ idb: IDB }))).toEqual({ use: "opfs", move: true });
  expect(planDisk(facts({ idb: { ...IDB, fenced: true, fencedFor: "migrated" }, opfs: OPFS }))).toEqual({ use: "opfs" });
});

test("no OPFS here: the disk of IndexedDB as before; one already moved is never replaced by an empty one", () => {
  expect(planDisk(facts({ opfsHere: false, idb: IDB }))).toEqual({ use: "idb" });
  expect(planDisk(facts({ opfsHere: false }))).toEqual({ use: "idb" });
  expect(planDisk(facts({ opfsHere: false, idb: { ...IDB, fenced: true } }))).toEqual({ use: "memory", why: "opfs-gone" });
});

test("another tab's disk, or the player's choice: in memory", () => {
  expect(planDisk(facts({ owner: false, idb: IDB }))).toEqual({ use: "memory", why: "other-tab" });
  expect(planDisk(facts({ persist: false, idb: IDB }))).toEqual({ use: "memory", why: "asked" });
});

test("a copy cut off is made again from its source", () => {
  const cut = { ...IDB, fenced: true, fencedFor: "migrating" as const };
  expect(planDisk(facts({ idb: cut, opfs: { exists: true, complete: false } }))).toEqual({ use: "opfs", unfence: true, move: true });
  // (cut off before its source was fenced: a plain move)
  expect(planDisk(facts({ idb: IDB, opfs: { exists: true, complete: false } }))).toEqual({ use: "opfs", move: true });
});

/** The defect watched for: the player's only copy left behind (a new empty disk in its place) or written over. */
const loses = (f: DiskFacts, p: DiskPlan): boolean => {
  const inIdb = f.idb.exists && f.idb.complete && (f.idb.blocks ?? 1) > 0 && f.idb.fencedFor !== "fresh";
  const inOpfs = f.opfs.complete || f.opfs.inUse === true;
  if (p.use === "memory") return false;
  if (p.use === "idb") return f.idb.fenced === true;
  if (p.move) return inOpfs;
  return !inOpfs && inIdb;
};

test("every state of the two places: no disk lost nor written over", () => {
  let seen = 0;
  const found: DiskFound[] = [];
  for (const exists of [false, true])
    for (const complete of exists ? [false, true] : [false])
      for (const fenced of exists ? [false, true] : [false])
        for (const fencedFor of fenced ? ([undefined, "fresh", "migrating", "migrated"] as const) : [undefined])
          for (const blocks of exists ? [0, 900] : [undefined])
            found.push({ exists, complete, fenced, fencedFor, blocks, uid: "a", gen: 1 });
  const places: DiskFound[] = [NONE, { exists: true, complete: false }, { exists: true, complete: false, inUse: true }, OPFS];
  for (const persist of [true, false])
    for (const owner of [true, false])
      for (const opfsHere of [true, false])
        for (const idb of found)
          for (const opfs of opfsHere ? places : [NONE]) {
            const f = { persist, owner, opfsHere, idb, opfs };
            const p = planDisk(f);
            expect({ f, p, lost: loses(f, p) }).toEqual({ f, p, lost: false });
            // (fenced off: only its owner's tab ever moves or writes it)
            if (!owner || !persist) expect(p.use).toBe("memory");
            seen++;
          }
  expect(seen).toBeGreaterThan(200);
  // (the witness: the two defects put in are seen)
  expect(loses(facts({ idb: IDB }), { use: "opfs" })).toBe(true);
  expect(loses(facts({ idb: IDB, opfs: OPFS }), { use: "opfs", move: true })).toBe(true);
});

test("the old copy goes only when the new one is the same disk, written since, started from twice", () => {
  const f = { idb: { ...IDB, fenced: true }, opfs: OPFS };
  expect(oldCopyDone(f, { uid: "a", starts: 2 })).toBe(true);
  for (const [g, m] of [
    [f, { uid: "a", starts: 1 }],
    [f, null],
    [f, { uid: "b", starts: 5 }],
    [
      { ...f, opfs: { ...OPFS, gen: 7 } },
      { uid: "a", starts: 5 },
    ],
    [
      { ...f, opfs: { ...OPFS, uid: "b" } },
      { uid: "b", starts: 5 },
    ],
    [
      { ...f, opfs: { ...OPFS, complete: false } },
      { uid: "a", starts: 5 },
    ],
    [
      { ...f, idb: IDB },
      { uid: "a", starts: 5 },
    ],
  ] as const)
    expect(oldCopyDone(g, m)).toBe(false);
});

test("what is said to the player is said in French too", () => {
  for (const s of [DISK_NOT_MOVED, ...Object.values(WHY)]) if (s) expect(Object.hasOwn(FR, s)).toBe(true);
});

test("a machine that can be suspended: under 2 GiB on a page without SharedArrayBuffer", () => {
  expect(guestMemoryMiB(2048, false)).toBe(2032);
  expect(guestMemoryMiB(2048, true)).toBe(2048);
  for (const m of [512, 1024, 4096]) expect(guestMemoryMiB(m, false)).toBe(m);
});
