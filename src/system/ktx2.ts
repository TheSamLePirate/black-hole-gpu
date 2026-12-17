// GPU-compressed colour maps (scripts/build-ktx2.ts): KTX2 files transcoded by a worker to what this
// GPU samples natively — BC7 or ASTC 4×4, a quarter of rgba8's memory — and written level by level.
// Without a worker or a compressed format: RGBA8, as before (the caller's JPEG path otherwise).

import type { KtxReply, KtxRequest, KtxTarget } from "./ktx-worker";
import { noteAsset } from "../pwa/seen";
import { loadTrace } from "../load/trace";

let worker: Worker | null = null;
let failed = false;
let next = 1;
const waiting = new Map<number, (r: KtxReply) => void>();
/**
 * The worker let go once idle this long [ms]: its Emscripten heap grows to the largest file it has
 * transcoded (~96 MB for Jupiter's 8K map) and never shrinks — terminated, it is returned; the next
 * file starts another worker.
 */
export const KTX_IDLE_MS = 10_000;
let idle: ReturnType<typeof setTimeout> | undefined;
/** after the worker failed to start, how long before it is tried again [ms] */
export const KTX_RETRY_MS = 15_000;

function getWorker(): Worker | null {
  if (worker || failed || typeof Worker === "undefined") return worker;
  try {
    worker = new Worker(new URL("ktx-worker.js", location.href), { type: "module" });
    worker.onmessage = (e: MessageEvent<KtxReply>) => {
      const f = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      inFlight = false;
      f?.(e.data);
      pump();
      if (!waiting.size) idle = setTimeout(release, KTX_IDLE_MS);
    };
    worker.onerror = () => {
      // (its script unreachable — offline before the cache held it —: tried again in a while, not given up)
      failed = true;
      setTimeout(() => (failed = false), KTX_RETRY_MS);
      worker?.terminate();
      worker = null;
      inFlight = false;
      queued.length = 0;
      for (const [id, f] of waiting) f({ id, error: "KTX2 worker unavailable" });
      waiting.clear();
    };
  } catch {
    failed = true;
  }
  return worker;
}

function release() {
  worker?.terminate();
  worker = null;
}

/** The order the files are transcoded in (PLAN-REGLAGES-MACHINES M2, 9 Dec 2026): the worker takes one file at a time, in the order
 *  it is sent them — on the iPad the Earth's six faces were each sent behind every planet's map (its faces asked one after the other,
 *  the planets' all at once): the Earth's maps came at 148 s, its relief and scenery asked only then, the A320 over KLAX waiting on a
 *  bare Earth. The files now wait on the page and go one at a time, the lowest rank first, in their order within a rank. */
// (the Earth at the normal rank, not before it: first, its six faces — ~35 s of transcoding on the iPad — held the first image back
// 35 s, what it waits on asked before them — measured 9 Dec 2026, run ipad-tiles-prio; behind it and before the planets, their order)
export const KTX_PRIORITY = { earth: 1, normal: 1, planets: 2 } as const;
const queued: { msg: KtxRequest; rank: number; seq: number }[] = [];
let inFlight = false;
let seq = 0;
/** the worker's queue now: the files waiting, one in its hands or not (the Labo's loads debugger) */
export function ktxQueue(): { queued: number; inFlight: boolean } {
  return { queued: queued.length, inFlight };
}
/** (tests) the worker ended, the queue emptied: the next file starts a new worker */
export function ktxReset() {
  clearTimeout(idle);
  release();
  inFlight = false;
  queued.length = 0;
  waiting.clear();
}
function pump() {
  if (inFlight || !queued.length || !worker) return;
  let best = 0;
  for (let i = 1; i < queued.length; i++) {
    const a = queued[i]!,
      b = queued[best]!;
    if (a.rank < b.rank || (a.rank === b.rank && a.seq < b.seq)) best = i;
  }
  const q = queued.splice(best, 1)[0]!;
  inFlight = true;
  worker.postMessage(q.msg);
}

/** What this device can sample of the compressed formats (the features the renderer asked for). */
export function ktxTarget(device: Pick<GPUDevice, "features">): KtxTarget {
  if (device.features.has("texture-compression-bc")) return "bc7";
  if (device.features.has("texture-compression-astc")) return "astc";
  return "rgba";
}

/** The texture format for a target (colour maps: sRGB). */
export function ktxFormat(t: KtxTarget): GPUTextureFormat {
  return t === "bc7" ? "bc7-rgba-unorm-srgb" : t === "astc" ? "astc-4x4-unorm-srgb" : "rgba8unorm";
}

/** A KTX2 file's levels, transcoded for the target (rejects without a worker or on error). */
export function ktxLevels(
  url: string,
  target: KtxTarget,
  /** its rank in the worker's queue (KTX_PRIORITY: the Earth's maps first, the planets' last) */
  rank: number = KTX_PRIORITY.normal,
): Promise<{ width: number; height: number; levels: Uint8Array[] }> {
  clearTimeout(idle);
  const w = getWorker();
  if (!w) return Promise.reject(new Error("no KTX2 worker"));
  const id = next++;
  const href = new URL(url, location.href).href;
  // (fetched by the worker, out of the page's resource timings: noted for the shell's warming — src/pwa/seen.ts)
  noteAsset(href);
  // (the loads' trace — load/trace.ts, lane « textures »: from its asking to its levels back, its wait in the worker's queue included)
  const span = loadTrace.begin("textures", `KTX2 ${href.split("/").pop()!.split("?")[0]}`, { target, rank });
  return new Promise((resolve, reject) => {
    waiting.set(id, (r) => {
      loadTrace.end(
        span,
        !r.error,
        r.error ? { error: r.error.slice(0, 120) } : { size: `${r.width}×${r.height}`, levels: r.levels?.length ?? 0 },
      );
      return r.error ? reject(new Error(r.error)) : resolve({ width: r.width!, height: r.height!, levels: r.levels! });
    });
    queued.push({
      msg: { id, url: href, target, wasm: new URL("basis_transcoder.wasm", location.href).href } satisfies KtxRequest,
      rank,
      seq: seq++,
    });
    pump();
  });
}

/** A KTX2 file's levels from its bytes (PLAN-DRONE-AAA D4: a scan's picture read from its KMZ), transcoded for the target. */
export function ktxLevelsOf(
  bytes: Uint8Array,
  target: KtxTarget,
  name = "a GIS picture",
): Promise<{ width: number; height: number; levels: Uint8Array[] }> {
  clearTimeout(idle);
  const w = getWorker();
  if (!w) return Promise.reject(new Error("no KTX2 worker"));
  const id = next++;
  return new Promise((resolve, reject) => {
    waiting.set(id, (r) => (r.error ? reject(new Error(r.error)) : resolve({ width: r.width!, height: r.height!, levels: r.levels! })));
    const copy = bytes.slice();
    w.postMessage({ id, url: name, bytes: copy, target, wasm: new URL("basis_transcoder.wasm", location.href).href } satisfies KtxRequest, [
      copy.buffer,
    ]);
  });
}

/** Where each level lies in one staging buffer (writeLevelsStaged): its rows padded to 256 bytes (copyBufferToTexture's rule),
 *  its offset (a multiple of 256), its source row and rows, the copy's size; and the buffer's size. */
export function stagedLayout(width: number, height: number, n: number, target: KtxTarget) {
  const block = target !== "rgba";
  const out: { offset: number; bytesPerRow: number; srcBytesPerRow: number; rows: number; size: [number, number] }[] = [];
  let total = 0;
  for (let l = 0; l < n; l++) {
    const w = Math.max(1, width >> l),
      h = Math.max(1, height >> l);
    const srcBytesPerRow = block ? Math.ceil(w / 4) * 16 : w * 4;
    const rows = block ? Math.ceil(h / 4) : h;
    const bytesPerRow = Math.ceil(srcBytesPerRow / 256) * 256;
    out.push({ offset: total, bytesPerRow, srcBytesPerRow, rows, size: block ? [Math.ceil(w / 4) * 4, Math.ceil(h / 4) * 4] : [w, h] });
    total += bytesPerRow * rows;
  }
  return { levels: out, size: Math.max(4, total) };
}

/** writeLevels through a staging buffer mapped at its creation, then copied on the GPU: the bytes go by the buffer's own shared
 *  memory, not by the queue's transfer buffer — whose writeTexture waits, once that buffer is full, for the GPU process: 1.2 s of
 *  kerr-mini's cold launch on the planets' maps while it translated the scene's kernel (PLAN-REGLAGES-MACHINES « Fin de B »). */
export function writeLevelsStaged(
  device: GPUDevice,
  tex: GPUTexture,
  levels: Uint8Array[],
  width: number,
  height: number,
  target: KtxTarget,
  layer = 0,
) {
  const n = Math.min(levels.length, tex.mipLevelCount);
  const lay = stagedLayout(width, height, n, target);
  const buf = device.createBuffer({ label: "ktx2: staged levels", size: lay.size, usage: GPUBufferUsage.COPY_SRC, mappedAtCreation: true });
  const dst = new Uint8Array(buf.getMappedRange());
  lay.levels.forEach((L, l) => {
    const src = levels[l]!;
    if (L.bytesPerRow === L.srcBytesPerRow) dst.set(src.subarray(0, L.srcBytesPerRow * L.rows), L.offset);
    else
      for (let r = 0; r < L.rows; r++)
        dst.set(src.subarray(r * L.srcBytesPerRow, (r + 1) * L.srcBytesPerRow), L.offset + r * L.bytesPerRow);
  });
  buf.unmap();
  const enc = device.createCommandEncoder({ label: "ktx2: staged levels" });
  lay.levels.forEach((L, l) =>
    enc.copyBufferToTexture(
      { buffer: buf, offset: L.offset, bytesPerRow: L.bytesPerRow, rowsPerImage: L.rows },
      { texture: tex, mipLevel: l, origin: [0, 0, layer] },
      [L.size[0], L.size[1], 1],
    ),
  );
  device.queue.submit([enc.finish()]);
  buf.destroy();
}

/** Writes transcoded levels into a texture's layer (block-compressed rows: 16 bytes per 4 × 4 block). */
export function writeLevels(
  device: GPUDevice,
  tex: GPUTexture,
  levels: Uint8Array[],
  width: number,
  height: number,
  target: KtxTarget,
  layer = 0,
  origin: [number, number] = [0, 0],
) {
  // (written into a cell of the layer — its origin halved with each level —: the levels the cell holds)
  const n = Math.min(levels.length, tex.mipLevelCount);
  for (let l = 0; l < n; l++) {
    const w = Math.max(1, width >> l),
      h = Math.max(1, height >> l);
    const block = target !== "rgba";
    const bytesPerRow = block ? Math.ceil(w / 4) * 16 : w * 4;
    const rows = block ? Math.ceil(h / 4) : h;
    // (a level smaller than a block: the copy covers the whole block)
    const size = block ? [Math.ceil(w / 4) * 4, Math.ceil(h / 4) * 4] : [w, h];
    device.queue.writeTexture(
      { texture: tex, mipLevel: l, origin: [origin[0] >> l, origin[1] >> l, layer] },
      levels[l]! as Uint8Array<ArrayBuffer>,
      { bytesPerRow, rowsPerImage: rows },
      [size[0]!, size[1]!, 1],
    );
  }
}
