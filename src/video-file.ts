// PLAN-RENDU-VIDEO-AAA RV4 (5 Dec 2026): a film's file written as it is made, its memory bounded whatever its length.
//
// The picture's encoded frames go to a spool as they come — a file of the browser's own (the Origin Private File System), else the
// memory as before —; the sound is made after the pictures (studio.ts sound: its calls rendered offline), so the MP4 is put together
// at the end: ftyp, moov, then the fragments interleaved by their start (a player reads picture and sound as they come), the
// picture's read back from the spool a frame at a time, into the sink — a file the player chose at the start (showSaveFilePicker,
// written through the browser's swap file), a file of the browser's own (the film then a File on disk, not in memory), or the memory.

/** Bytes kept until the file is put together: each put at its offset, read back once sealed. */
export interface ByteSpool {
  /** where `b` lies in the spool (its writing queued: `pending` bytes not on disk yet) */
  put(b: Uint8Array): number;
  readonly pending: number;
  readonly bytes: number;
  /** every put written; the reads after it */
  seal(): Promise<void>;
  read(at: number, length: number): Promise<Uint8Array>;
  /** its file removed (the memory let go) */
  dispose(): Promise<void>;
}

/** The spool in memory (the film's frames kept as before: its size in the page). */
export function memorySpool(): ByteSpool {
  const parts: Uint8Array[] = [];
  const starts: number[] = [];
  let bytes = 0;
  return {
    put(b) {
      const at = bytes;
      parts.push(b);
      starts.push(at);
      bytes += b.length;
      return at;
    },
    pending: 0,
    get bytes() {
      return bytes;
    },
    async seal() {},
    async read(at, length) {
      // (a put read whole — the writer reads its samples as they were put)
      let lo = 0;
      let hi = starts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (starts[mid]! <= at) lo = mid;
        else hi = mid - 1;
      }
      const p = parts[lo]!;
      const off = at - starts[lo]!;
      return p.subarray(off, off + length);
    },
    async dispose() {
      parts.length = 0;
      starts.length = 0;
    },
  };
}

/** Whether this browser has a file system of its own to write films into (OPFS with writable streams). */
export function opfsWritable(): boolean {
  return (
    typeof navigator !== "undefined" &&
    !!navigator.storage?.getDirectory &&
    typeof FileSystemFileHandle !== "undefined" &&
    "createWritable" in FileSystemFileHandle.prototype
  );
}

/** The Studio's folder in the browser's own file system (its spools and its films). */
async function studioDir(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle("studio", { create: true });
}

/** The spool in a file of the browser's own: written in order as the frames come, read back by slices once closed. */
export async function opfsSpool(name: string): Promise<ByteSpool> {
  const dir = await studioDir();
  const handle = await dir.getFileHandle(name, { create: true });
  const w = await handle.createWritable({ keepExistingData: false });
  let bytes = 0;
  let pending = 0;
  let chain: Promise<void> = Promise.resolve();
  let error: Error | null = null;
  let file: File | null = null;
  return {
    put(b) {
      if (error) throw error;
      const at = bytes;
      bytes += b.length;
      pending += b.length;
      chain = chain.then(async () => {
        try {
          await w.write(b as Uint8Array<ArrayBuffer>);
        } catch (e) {
          error ??= e as Error;
        }
        pending -= b.length;
      });
      return at;
    },
    get pending() {
      return pending;
    },
    get bytes() {
      return bytes;
    },
    async seal() {
      await chain;
      if (error) throw error;
      if (!file) {
        await w.close();
        file = await handle.getFile();
      }
    },
    async read(at, length) {
      if (!file) throw new Error("spool: read before seal");
      return new Uint8Array(await file.slice(at, at + length).arrayBuffer());
    },
    async dispose() {
      try {
        await chain;
        if (!file) await w.abort();
      } catch {
        /* closed already */
      }
      file = null;
      await dir.removeEntry(name).catch(() => {});
    },
  };
}

/** Where the film's file goes: its bytes in order, then closed into the film (a File on disk, or a Blob in memory). */
export interface FilmSink {
  write(b: Uint8Array): Promise<void>;
  close(type: string): Promise<Blob>;
  abort(): Promise<void>;
  /** where it is: "picked" (a file the player chose), "browser" (the browser's own file system), "memory" */
  readonly kind: "picked" | "browser" | "memory";
  readonly name: string | null;
}

/** The film in memory (a draft, or no file system). */
export function memorySink(): FilmSink {
  const parts: Uint8Array[] = [];
  return {
    kind: "memory",
    name: null,
    async write(b) {
      parts.push(b);
    },
    async close(type) {
      return new Blob(parts as BlobPart[], { type });
    },
    async abort() {
      parts.length = 0;
    },
  };
}

/** The film written into a file — one the player picked, or one of the browser's own —: through the browser's swap file, the
 *  bytes on disk as they come (none in the page); its File read back at the end. Batched: a write a few MB. */
export async function fileSink(handle: FileSystemFileHandle, kind: "picked" | "browser"): Promise<FilmSink> {
  const w = await handle.createWritable({ keepExistingData: false });
  const BATCH = 4 << 20;
  let buf: Uint8Array[] = [];
  let n = 0;
  const flush = async () => {
    if (!n) return;
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of buf) {
      out.set(p, o);
      o += p.length;
    }
    buf = [];
    n = 0;
    await w.write(out);
  };
  return {
    kind,
    name: handle.name,
    async write(b) {
      if (b.length >= BATCH) {
        await flush();
        await w.write(b as Uint8Array<ArrayBuffer>);
        return;
      }
      buf.push(b);
      n += b.length;
      if (n >= BATCH) await flush();
    },
    async close() {
      await flush();
      await w.close();
      return handle.getFile();
    },
    async abort() {
      await w.abort().catch(() => {});
    },
  };
}

/** A film's file in the browser's own file system (its films before kept: the `keep` newest, the others removed). */
export async function browserFilm(name: string, keep = 2): Promise<FileSystemFileHandle> {
  const dir = await studioDir();
  const films: { name: string; at: number }[] = [];
  for await (const [n, h] of (dir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
    if (h.kind !== "file" || !n.startsWith("film-")) continue;
    films.push({ name: n, at: (await (h as FileSystemFileHandle).getFile()).lastModified });
  }
  films.sort((a, b) => b.at - a.at);
  for (const f of films.slice(Math.max(0, keep - 1))) await dir.removeEntry(f.name).catch(() => {});
  return dir.getFileHandle(`film-${name}`, { create: true });
}

/** The spools a film left (a page closed during a film): removed. */
export async function sweepSpools(): Promise<number> {
  if (!opfsWritable()) return 0;
  const dir = await studioDir();
  let n = 0;
  for await (const [name] of (dir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries())
    if (name.startsWith("spool-")) {
      await dir.removeEntry(name).catch(() => {});
      n++;
    }
  return n;
}
