// PLAN-RENDU-VIDEO-AAA RV7 — the player's recordings kept in the browser (IndexedDB « kerr-studio »): a summary each for the list in
// Render › Video (its name, when, how long, the craft, the place), the frames apart (read only to film one). Kept after a reload, until
// deleted. A failure (private window, storage refused) is said by the caller; the recording made is kept in memory for the session.

import type { Recording } from "./recording";

export type RecordingInfo = Omit<Recording, "frames" | "sound"> & { frames: number };

/** A frame as the store can keep it: its functions left out, at any depth (the trails' carrying, a sampler) — typed arrays kept. */
function storable(v: unknown): unknown {
  if (typeof v === "function") return undefined;
  if (!v || typeof v !== "object" || ArrayBuffer.isView(v) || v instanceof Date) return v;
  if (Array.isArray(v)) return v.map(storable);
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v)) if (typeof x !== "function") out[k] = storable(x);
  return out;
}

const DB = "kerr-studio";
const META = "recordings";
const FRAMES = "frames";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const q = indexedDB.open(DB, 1);
    q.onupgradeneeded = () => {
      const db = q.result;
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: "id" });
      if (!db.objectStoreNames.contains(FRAMES)) db.createObjectStore(FRAMES);
    };
    q.onsuccess = () => resolve(q.result);
    q.onerror = () => reject(q.error);
  });
}

function done(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("aborted"));
  });
}

function req<T>(r: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export const recordingStore = {
  async save(rec: Recording) {
    const db = await open();
    try {
      const tx = db.transaction([META, FRAMES], "readwrite");
      const { frames, ...meta } = rec;
      const { sound, ...head } = meta;
      tx.objectStore(META).put({ ...head, frames: frames.length } satisfies RecordingInfo);
      tx.objectStore(FRAMES).put(frames.map(storable), rec.id);
      // (its sound apart — RV4 —: the list reads none of it)
      if (sound) tx.objectStore(FRAMES).put(storable(sound), `${rec.id}:sound`);
      await done(tx);
    } finally {
      db.close();
    }
  },
  /** the recordings, the latest first (their summaries) */
  async list(): Promise<RecordingInfo[]> {
    const db = await open();
    try {
      const all = await req(db.transaction(META).objectStore(META).getAll() as IDBRequest<RecordingInfo[]>);
      return all.sort((a, b) => b.created.localeCompare(a.created));
    } finally {
      db.close();
    }
  },
  async get(id: string): Promise<Recording | null> {
    const db = await open();
    try {
      const tx = db.transaction([META, FRAMES]);
      const meta = await req(tx.objectStore(META).get(id) as IDBRequest<RecordingInfo | undefined>);
      const frames = await req(tx.objectStore(FRAMES).get(id) as IDBRequest<Recording["frames"] | undefined>);
      const sound = await req(tx.objectStore(FRAMES).get(`${id}:sound`) as IDBRequest<Recording["sound"] | undefined>);
      return meta && frames ? { ...meta, frames, ...(sound ? { sound } : {}) } : null;
    } finally {
      db.close();
    }
  },
  async rename(id: string, name: string) {
    const db = await open();
    try {
      const tx = db.transaction(META, "readwrite");
      const st = tx.objectStore(META);
      const m = await req(st.get(id) as IDBRequest<RecordingInfo | undefined>);
      if (m) st.put({ ...m, name });
      await done(tx);
    } finally {
      db.close();
    }
  },
  async remove(id: string) {
    const db = await open();
    try {
      const tx = db.transaction([META, FRAMES], "readwrite");
      tx.objectStore(META).delete(id);
      tx.objectStore(FRAMES).delete(id);
      tx.objectStore(FRAMES).delete(`${id}:sound`);
      await done(tx);
    } finally {
      db.close();
    }
  },
};
