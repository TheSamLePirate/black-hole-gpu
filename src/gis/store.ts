// The GIS viewer's project kept in the browser (IndexedDB « kerr-gis »): the sources and their layers' settings, and the
// documents read (a KML's text, from a file or a URL) so that the project opens again after a reload — offline too for the
// files. A failure (private window, storage refused) leaves the project for this session only; the caller says so.

import type { GisProject } from "./model";

const DB = "kerr-gis";
const META = "project";
const DOCS = "docs";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const q = indexedDB.open(DB, 1);
    q.onupgradeneeded = () => {
      const db = q.result;
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
      if (!db.objectStoreNames.contains(DOCS)) db.createObjectStore(DOCS);
    };
    q.onsuccess = () => resolve(q.result);
    q.onerror = () => reject(q.error);
  });
}

function req<T>(r: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function run<T>(stores: string[], mode: IDBTransactionMode, f: (tx: IDBTransaction) => Promise<T> | T): Promise<T> {
  const db = await open();
  try {
    const tx = db.transaction(stores, mode);
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error("aborted"));
    });
    const out = await f(tx);
    await done;
    return out;
  } finally {
    db.close();
  }
}

export interface GisStore {
  loadProject(): Promise<GisProject | null>;
  saveProject(p: GisProject): Promise<void>;
  loadDoc(id: string): Promise<string | ArrayBuffer | null>;
  saveDoc(id: string, doc: string | ArrayBuffer): Promise<void>;
  dropDoc(id: string): Promise<void>;
  /** drops every document whose key starts with `prefix` (a source's kept resources: `${id}#r:…`) */
  dropDocs(prefix: string): Promise<void>;
}

export const idbStore: GisStore = {
  loadProject: () => run([META], "readonly", (tx) => req(tx.objectStore(META).get("p")).then((p) => (p as GisProject) ?? null)),
  saveProject: (p) => run([META], "readwrite", (tx) => void tx.objectStore(META).put(p, "p")),
  loadDoc: (id) => run([DOCS], "readonly", (tx) => req(tx.objectStore(DOCS).get(id)).then((d) => (d as string | ArrayBuffer) ?? null)),
  saveDoc: (id, doc) => run([DOCS], "readwrite", (tx) => void tx.objectStore(DOCS).put(doc, id)),
  dropDoc: (id) => run([DOCS], "readwrite", (tx) => void tx.objectStore(DOCS).delete(id)),
  dropDocs: (prefix) => run([DOCS], "readwrite", (tx) => void tx.objectStore(DOCS).delete(IDBKeyRange.bound(prefix, `${prefix}￿`))),
};

/** A store in memory (the tests; a browser refusing IndexedDB). */
export function memoryStore(): GisStore {
  let project: GisProject | null = null;
  const docs = new Map<string, string | ArrayBuffer>();
  return {
    loadProject: async () => (project ? structuredClone(project) : null),
    saveProject: async (p) => void (project = structuredClone(p)),
    loadDoc: async (id) => docs.get(id) ?? null,
    saveDoc: async (id, d) => void docs.set(id, d),
    dropDoc: async (id) => void docs.delete(id),
    dropDocs: async (prefix) => {
      for (const k of [...docs.keys()]) if (k.startsWith(prefix)) docs.delete(k);
    },
  };
}
