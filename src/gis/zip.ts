// The GIS viewer's ZIP reader for KMZ archives (docs/PLAN-GIS-VIEWER-AAA.md G4): the central directory read, each entry stored
// or deflated (the platform's `DecompressionStream("deflate-raw")`), its CRC-32 checked. An archive is the player's or the
// Internet's: it is read as hostile — a path leaving the archive (`../`, absolute, a drive), an encrypted or ZIP64 entry, too
// many entries, a size over the caps or a ratio no honest file has (a bomb) refuse it with a reason; an entry's output is cut at
// its announced size while it is inflated, so a lying header cannot fill the memory. Pure (no DOM).

export interface ZipLimits {
  /** entries at most */
  entries: number;
  /** the inflated bytes of the whole archive at most */
  total: number;
  /** one entry's inflated bytes over its packed ones at most (beyond 1 MiB) */
  ratio: number;
}

export const ZIP_LIMITS: ZipLimits = { entries: 10_000, total: 256 * 2 ** 20, ratio: 1000 };

export class ZipError extends Error {}

export interface ZipEntry {
  /** its path in the archive, normalised: forward slashes, no leading slash, no `.` segment */
  name: string;
  method: number;
  packed: number;
  size: number;
  crc: number;
  /** the local header's offset */
  at: number;
}

const u16 = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8);
const u32 = (b: Uint8Array, i: number) => (b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16) | (b[i + 3]! << 24)) >>> 0;

/** Whether bytes start as a ZIP archive (PK\3\4, or PK\5\6 for an empty one). */
export const isZip = (b: Uint8Array) => b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5);

/** A path inside the archive normalised, or null when it would leave it (`..` above the root, absolute, a drive letter). */
export function safePath(raw: string): string | null {
  const p = raw.replace(/\\/g, "/");
  if (p.startsWith("/") || /^[a-zA-Z]:/.test(p) || p.includes("\0")) return null;
  const out: string[] = [];
  for (const s of p.split("/")) {
    if (s === "" || s === ".") continue;
    if (s === "..") {
      if (!out.length) return null;
      out.pop();
    } else out.push(s);
  }
  return out.length ? out.join("/") : null;
}

/** The archive's entries (directories left out), from its central directory. Throws ZipError with the reason. */
export function zipEntries(b: Uint8Array, lim: ZipLimits = ZIP_LIMITS): ZipEntry[] {
  // the end of central directory record: within the last 64 KiB + 22 bytes
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--)
    if (u32(b, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw new ZipError("not a ZIP archive (no central directory)");
  const count = u16(b, eocd + 10),
    cdSize = u32(b, eocd + 12),
    cdAt = u32(b, eocd + 16);
  if (count === 0xffff || cdAt === 0xffffffff) throw new ZipError("ZIP64 archives are not read");
  if (count > lim.entries) throw new ZipError(`over ${lim.entries} entries`);
  if (cdAt + cdSize > b.length) throw new ZipError("truncated archive");
  const out: ZipEntry[] = [];
  let total = 0;
  for (let i = cdAt, k = 0; k < count; k++) {
    if (u32(b, i) !== 0x02014b50) throw new ZipError("damaged central directory");
    const flags = u16(b, i + 8),
      method = u16(b, i + 10),
      crc = u32(b, i + 16),
      packed = u32(b, i + 20),
      size = u32(b, i + 24),
      nLen = u16(b, i + 28),
      xLen = u16(b, i + 30),
      cLen = u16(b, i + 32),
      at = u32(b, i + 42);
    const raw = new TextDecoder().decode(b.subarray(i + 46, i + 46 + nLen));
    i += 46 + nLen + xLen + cLen;
    if (raw.endsWith("/")) continue;
    if (flags & 1) throw new ZipError(`encrypted entry (${raw})`);
    if (packed === 0xffffffff || size === 0xffffffff || at === 0xffffffff) throw new ZipError("ZIP64 archives are not read");
    if (method !== 0 && method !== 8) throw new ZipError(`compression method ${method} not read (${raw})`);
    const name = safePath(raw);
    if (!name) throw new ZipError(`a path leaving the archive (${raw})`);
    if (size > 2 ** 20 && size > packed * lim.ratio) throw new ZipError(`compression ratio of a bomb (${raw})`);
    total += size;
    if (total > lim.total) throw new ZipError(`over ${Math.round(lim.total / 2 ** 20)} MiB once inflated`);
    out.push({ name, method, packed, size, crc, at });
  }
  return out;
}

let CRC: Uint32Array | null = null;
/** CRC-32 (ISO 3309, as ZIP's). */
export function crc32(b: Uint8Array): number {
  if (!CRC) {
    CRC = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** One entry's bytes, inflated, cut at its announced size, its CRC checked. */
export async function zipRead(b: Uint8Array, e: ZipEntry): Promise<Uint8Array> {
  if (u32(b, e.at) !== 0x04034b50) throw new ZipError(`damaged entry (${e.name})`);
  const start = e.at + 30 + u16(b, e.at + 26) + u16(b, e.at + 28);
  if (start + e.packed > b.length) throw new ZipError(`truncated entry (${e.name})`);
  const packed = b.subarray(start, start + e.packed);
  let out: Uint8Array;
  if (e.method === 0) out = packed.slice();
  else {
    out = new Uint8Array(e.size);
    let n = 0;
    const r = new Blob([packed as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    for (;;) {
      const { value, done } = await r.read();
      if (done) break;
      // (more than announced: a lying header — stopped here, nothing more inflated)
      if (n + value.length > e.size) {
        await r.cancel();
        throw new ZipError(`entry larger than announced (${e.name})`);
      }
      out.set(value, n);
      n += value.length;
    }
    if (n !== e.size) throw new ZipError(`entry shorter than announced (${e.name})`);
  }
  if (crc32(out) !== e.crc) throw new ZipError(`damaged entry: CRC (${e.name})`);
  return out;
}

/** Every entry read: path → bytes. */
export async function unzip(b: Uint8Array, lim: ZipLimits = ZIP_LIMITS): Promise<Map<string, Uint8Array>> {
  const out = new Map<string, Uint8Array>();
  for (const e of zipEntries(b, lim)) out.set(e.name, await zipRead(b, e));
  return out;
}

/** A KMZ's main document: `doc.kml` at the root, else the first `.kml` nearest the root (KML 2.2 §6.3). */
export function kmzMain(names: Iterable<string>): string | null {
  let best: string | null = null;
  for (const n of names) {
    if (!/\.kml$/i.test(n)) continue;
    if (n.toLowerCase() === "doc.kml") return n;
    if (!best || n.split("/").length < best.split("/").length) best = n;
  }
  return best;
}

/** A path relative to an entry's directory, in the archive (null: it leaves it). */
export function zipResolve(from: string, href: string): string | null {
  const dir = from.includes("/") ? from.slice(0, from.lastIndexOf("/") + 1) : "";
  return safePath(dir + href.split(/[?#]/)[0]!);
}

/** A ZIP archive written (stored or deflated): the tests' witness archives. */
export async function zipWrite(files: { name: string; data: Uint8Array; deflate?: boolean }[]): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let at = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const body = f.deflate
      ? new Uint8Array(
          await new Response(new Blob([f.data as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer(),
        )
      : f.data;
    const crc = crc32(f.data);
    const lh = new Uint8Array(30 + name.length);
    const dv = new DataView(lh.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(8, f.deflate ? 8 : 0, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, body.length, true);
    dv.setUint32(22, f.data.length, true);
    dv.setUint16(26, name.length, true);
    lh.set(name, 30);
    const ch = new Uint8Array(46 + name.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, f.deflate ? 8 : 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, body.length, true);
    cv.setUint32(24, f.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, at, true);
    ch.set(name, 46);
    locals.push(lh, body);
    central.push(ch);
    at += lh.length + body.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, at, true);
  const all = [...locals, ...central, end];
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
  let o = 0;
  for (const c of all) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}
