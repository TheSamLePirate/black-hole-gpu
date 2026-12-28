// The on-board computer's saved disk attached: the lock that gives it to one tab, its move from IndexedDB to OPFS (once, copied in a
// worker), the old copy cleared when the new one has proved itself. What to do is decided in disk-plan.ts.
import type { DataDiskSpec } from "unkernel/web";
import { store } from "../util/storage";
import { type DiskFacts, type DiskPlan, type MovedDisk, oldCopyDone, planDisk } from "./disk-plan";
import { DISK_WORKER, type DiskWorkerSays } from "./disk-worker-msg";
import { type KernelModule, kernelModuleUrl } from "./load-kernel";

const LOCK = "kerr-obc-disk";
const MOVED_KEY = "kerr.obc.disk";

export interface AttachedDisk {
  spec: DataDiskSpec;
  backend: "opfs" | "idb" | "memory";
  /** why it is not saved, or not where it should be — said to the player; null: nothing to say */
  notice: string | null;
  /** the kernel started from it: the old copy is cleared when its time has come */
  started(): void;
  /** the disk let go: another tab may take it */
  release(): void;
}

/** The disk's lock for this tab: its release, or null when another tab holds it. Without Web Locks: taken as ours, as before. */
async function takeLock(): Promise<(() => void) | null> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks) return () => {};
  return new Promise((got) => {
    void locks
      .request(LOCK, { ifAvailable: true }, (lock) => {
        if (!lock) return void got(null);
        return new Promise<void>((free) => got(free));
      })
      .catch(() => got(() => {}));
  });
}

const readMoved = (): MovedDisk | null => {
  try {
    const m = JSON.parse(store.get(MOVED_KEY) ?? "null") as MovedDisk | null;
    return m && typeof m.uid === "string" && Number.isFinite(m.starts) ? m : null;
  } catch {
    return null;
  }
};

export async function diskFacts(mod: KernelModule, persist: boolean, owner: boolean): Promise<DiskFacts> {
  const none = { exists: false, complete: false };
  const [idb, opfs, opfsHere] = await Promise.all([
    mod.dataDiskInfo({ backend: "idb" }).catch(() => none),
    mod.dataDiskInfo({ backend: "opfs" }).catch(() => none),
    mod.opfsAvailable().catch(() => false),
  ]);
  return { persist, owner, opfsHere, idb, opfs };
}

/** The IndexedDB disk copied to OPFS in a worker of the module's own. */
function moveDisk(unfence: boolean, says: (line: string) => void, log: (line: string) => void): Promise<{ ok: boolean; error?: string }> {
  return new Promise((done) => {
    const w = new Worker(kernelModuleUrl(), { type: "module", name: `${DISK_WORKER}${unfence ? ":unfence" : ""}` });
    const end = (r: { ok: boolean; error?: string }) => {
      w.terminate();
      done(r);
    };
    let said = -1;
    w.onerror = (e) => end({ ok: false, error: e.message || "worker error" });
    w.onmessage = (ev: MessageEvent<DiskWorkerSays>) => {
      const m = ev.data;
      if (m.kind === "log") log(m.text);
      else if (m.kind === "progress") {
        const pct = m.total > 0 ? Math.floor((4 * m.done) / m.total) * 25 : 100;
        if (pct > said) says(`${(said = pct)}%`);
      } else if (m.kind === "moved") {
        store.set(MOVED_KEY, JSON.stringify({ uid: m.uid, starts: 0 } satisfies MovedDisk));
        end({ ok: true });
      } else end({ ok: false, error: m.error });
    };
  });
}

export const DISK_NOT_MOVED = "The saved disk could not be moved to faster storage: it stays where it was";
export const WHY: Record<Extract<DiskPlan, { use: "memory" }>["why"], string | null> = {
  asked: null,
  "other-tab": "Another tab runs the on-board computer with the saved disk: this one works in memory, nothing is saved",
  "opfs-gone": "This browser no longer gives access to the saved disk: working in memory, nothing is saved",
};

/** Take the disk for a start of the kernel. `sizeGiB`: grown to it when smaller, never shrunk. */
export async function attachDisk(
  mod: KernelModule,
  o: { persist: boolean; sizeGiB: number; says(line: string): void; log(line: string): void },
): Promise<AttachedDisk> {
  const free = o.persist ? await takeLock() : null;
  const facts = await diskFacts(mod, o.persist, free !== null);
  const plan = planDisk(facts);
  const release = () => free?.();
  const size = o.sizeGiB * 2 ** 30;
  if (plan.use === "memory") {
    return {
      spec: { kind: "data", template: "bundled", mode: "snapshot" },
      backend: "memory",
      notice: WHY[plan.why],
      started() {},
      release,
    };
  }
  let notice: string | null = null;
  let backend = plan.use;
  if (plan.use === "opfs" && plan.move) {
    o.says("Moving the saved disk to faster storage (once)...");
    const r = await moveDisk(plan.unfence === true, (l) => o.says(`Moving the saved disk... ${l}`), o.log);
    if (!r.ok) {
      // (the SDK takes its fence off again when its last step fails: the disk is used where it was)
      o.log(`disk move failed: ${r.error}`);
      notice = DISK_NOT_MOVED;
      backend = "idb";
    }
  }
  return {
    spec: { kind: "data", template: "bundled", mode: "persistent", backend, size },
    backend,
    notice,
    started() {
      if (backend !== "opfs") return;
      const m = readMoved();
      if (!m) return;
      const next = { ...m, starts: m.starts + 1 };
      store.set(MOVED_KEY, JSON.stringify(next));
      if (!oldCopyDone(facts, next)) return;
      void mod
        .clearMovedDataDisk({ log: o.log })
        .then((n) => {
          o.log(`the disk's old copy cleared (${n} blocks)`);
          store.remove(MOVED_KEY);
        })
        .catch((e) => o.log(`the disk's old copy kept: ${e instanceof Error ? e.message : String(e)}`));
    },
    release,
  };
}

/** Both copies forgotten: the next start makes a new disk. */
export async function forgetDisk(mod: KernelModule): Promise<void> {
  await mod.resetDataDisk({ backend: "idb" });
  if (await mod.opfsAvailable().catch(() => false)) await mod.resetDataDisk({ backend: "opfs" });
  store.remove(MOVED_KEY);
}
