// The on-board computer's heavy code — unkernel's SDK (its kernel's worker inside) — built on its own as obc/kernel.js
// (server.ts, scripts/build-pages.ts) and fetched only when the player opens the computer (load-kernel.ts): the game's bundle holds
// none of it. Started as a worker of its own (its name DISK_WORKER), it copies the saved disk from IndexedDB to OPFS (disk.ts), which
// a page's thread cannot.
import { IdbStore, migrateDataDisk } from "unkernel/web";
import { DISK_WORKER, type DiskWorkerSays } from "./disk-worker-msg";

export {
  checkSupport,
  clearMovedDataDisk,
  createKernel,
  dataDiskInfo,
  decodeSnapshot,
  encodeSnapshot,
  formatProfile,
  MemoryFs,
  opfsAvailable,
  pcmToFloat32,
  resetDataDisk,
  webCpuBlocker,
  webSerialBackend,
} from "unkernel/web";

const scope = globalThis as unknown as { name?: string; postMessage(m: DiskWorkerSays): void; document?: unknown };
if (typeof scope.document === "undefined" && scope.name?.startsWith(DISK_WORKER)) void moveDisk(scope.name.endsWith("unfence"));

/** (`unfence`: a copy cut off after its source was fenced — the fence taken off first, as the SDK does when its last step fails) */
async function moveDisk(unfence: boolean) {
  const log = (text: string) => scope.postMessage({ kind: "log", text });
  try {
    if (unfence) {
      const store = new IdbStore("kwdata-v1");
      try {
        const id = await store.identity();
        if (id?.endsWith(FENCE)) await store.relabel(id, id.slice(0, -FENCE.length), { fenced: undefined });
      } finally {
        await store.close();
      }
    }
    const r = await migrateDataDisk({ log, onProgress: (p) => scope.postMessage({ kind: "progress", ...p }) });
    scope.postMessage({ kind: "moved", uid: r.uid, bytes: r.bytes });
  } catch (e) {
    scope.postMessage({ kind: "failed", error: e instanceof Error ? e.message : String(e), name: e instanceof Error ? e.name : "Error" });
  }
}
// (unkernel's DATA_DISK_FENCE)
const FENCE = " moved=opfs";
