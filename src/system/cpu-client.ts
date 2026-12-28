// The page's side of the CPU worker (cpu-worker.ts — PLAN-J7 J7-7): a job run there, its arrays handed back; without a worker (the tests,
// an old browser) or if it fails, run here at once, as before.
import { type BVHParts, TriBVH } from "./collide";
import { type SeaCascades, type SeaPhysics, type SeaSystem, seaCascades } from "../sea/spectrum";
import type { NoteJob } from "../audio/music/instruments";
import type { LodLevel } from "../ship-lod";
import {
  type EdmundsForestConfig,
  type FarTreePlacement,
  placeEdmundsFarTrees,
  placeEdmundsTrees,
  type TreePlacement,
} from "../edmunds-placement";
import type { Vec3 } from "../physics";
import type { Placed } from "../off-frame-patch";

let worker: Worker | null = null;
let failed = false;
let next = 1;
const waiting = new Map<number, (r: unknown) => void>();

function the(): Worker | null {
  if (failed || typeof Worker === "undefined" || typeof location === "undefined") return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL("cpu-worker.js", location.href), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; error?: string }>) => {
      const answer = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      answer?.(e.data.error ? null : e.data);
    };
    worker.onerror = () => {
      failed = true;
      worker?.terminate();
      worker = null;
      for (const answer of waiting.values()) answer(null);
      waiting.clear();
    };
    return worker;
  } catch {
    failed = true;
    return null;
  }
}

function ask<T>(w: Worker, msg: Record<string, unknown>, transfer: Transferable[] = []): Promise<T | null> {
  const id = next++;
  return new Promise<T | null>((ok) => {
    waiting.set(id, ok as (r: unknown) => void);
    w.postMessage({ id, ...msg }, transfer);
  });
}

/** The tree over these vertices and triangles: built off the page's thread when it can be (its arrays copied there, kept here). */
export async function buildBVH(pos: Float32Array, tri: Uint32Array): Promise<TriBVH> {
  const w = the();
  if (!w) return new TriBVH(pos, tri);
  const p = await ask<BVHParts>(w, { job: "bvh", pos: pos.slice(), tri: tri.slice() });
  return p ? TriBVH.fromParts(pos, tri, p) : new TriBVH(pos, tri);
}

/** An image's mip chain `size` → 1 (each level resized from the full image, « high »), made off the page's thread when it can be. */
export async function imageMipsOff(blob: Blob, size: number): Promise<ImageBitmap[]> {
  const here = async () => {
    const img = await createImageBitmap(blob);
    const out: ImageBitmap[] = [];
    for (let w = size; w >= 1; w >>= 1) out.push(await createImageBitmap(img, { resizeWidth: w, resizeHeight: w, resizeQuality: "high" }));
    return out;
  };
  const w = the();
  if (!w) return here();
  const r = await ask<{ levels: ImageBitmap[] }>(w, { job: "mips", blob, size });
  return r?.levels ?? here();
}

/** The sea's cascades (sea/spectrum.ts seaCascades), computed off the page's thread when it can be — the same for the same arguments. */
export async function seaCascadesOff(systems: readonly SeaSystem[], seed: number, phys: SeaPhysics): Promise<SeaCascades> {
  const w = the();
  if (!w) return seaCascades(systems, seed, phys);
  const s = await ask<SeaCascades>(w, { job: "sea", systems: [...systems], seed, phys });
  return s ?? seaCascades(systems, seed, phys);
}

/** Edmunds' forest around a camera (edmunds-placement.ts), placed off the page's thread when it can be: its patch, its CPU time [ms]. */
async function placedOff<T>(job: string, cam: Vec3, mR: number, cfg: EdmundsForestConfig, here: () => T): Promise<Placed<T>> {
  const w = the();
  const r = w && (await ask<Placed<T>>(w, { job, cam: [...cam], mR, cfg: { ...cfg } }));
  if (r) return { patch: r.patch, ms: r.ms };
  const t0 = performance.now();
  const patch = here();
  return { patch, ms: performance.now() - t0 };
}
/** the near 3D flora (placeEdmundsTrees) */
export const edmundsTreesOff = (cam: Vec3, mR: number, cfg: EdmundsForestConfig): Promise<Placed<TreePlacement>> =>
  placedOff("edmundsTrees", cam, mR, cfg, () => placeEdmundsTrees(cam, mR, cfg));
/** the far impostors (placeEdmundsFarTrees) */
export const edmundsFarTreesOff = (cam: Vec3, mR: number, cfg: EdmundsForestConfig): Promise<Placed<FarTreePlacement>> =>
  placedOff("edmundsFarTrees", cam, mR, cfg, () => placeEdmundsFarTrees(cam, mR, cfg));

/** Whether the CPU worker is there (made on first ask): the music renders its notes there, else on the page as before. */
export function cpuWorkerAvailable(): boolean {
  return the() !== null;
}

/** The music's rendered notes for these jobs (instruments.ts renderNotes), made in the worker; null: no worker, or it failed. */
export async function renderNotesOff(
  sampleRate: number,
  jobs: readonly NoteJob[],
  fresh = false,
): Promise<{ key: string; sr: number; data: Float32Array<ArrayBuffer> }[] | null> {
  const w = the();
  if (!w) return null;
  const r = await ask<{ notes: { key: string; sr: number; data: Float32Array<ArrayBuffer> }[] }>(w, {
    job: "notes",
    sampleRate,
    jobs: jobs.map((j) => ({ inst: j.inst, dur: j.dur, note: j.note, vel: j.vel, beat: j.beat })),
    fresh,
  });
  return r?.notes ?? null;
}

/** A reverb's impulse response's two channels (instruments.ts impulseArrays), made in the worker; null: no worker, or it failed. */
export async function impulseOff(sampleRate: number, secs: number, bright: number): Promise<Float32Array<ArrayBuffer>[] | null> {
  const w = the();
  if (!w) return null;
  const r = await ask<{ ir: Float32Array<ArrayBuffer>[] }>(w, { job: "ir", sampleRate, secs, bright });
  return r?.ir ?? null;
}

/** A traffic mesh's levels of detail (ship-lod.ts buildLods), made in the worker — never here: meshoptimizer's tenths of a second kept off
 *  the page's thread —; null: no worker, or it failed (the mesh drawn whole, as before). */
export async function meshLodsOff(verts: Float32Array, idx: Uint32Array, solid = idx.length): Promise<LodLevel[] | null> {
  const w = the();
  if (!w) return null;
  const r = await ask<{ levels: LodLevel[] }>(w, { job: "lod", verts: verts.slice(), idx: idx.slice(), solid });
  return r?.levels ?? null;
}
