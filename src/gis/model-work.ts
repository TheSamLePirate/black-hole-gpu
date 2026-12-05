// The GIS viewer's 3D models made off the page's thread (docs/PLAN-GIS-VIEWER-AAA.md G4-3D, 8th lot): a model's file read into a
// mesh (glTF/GLB, COLLADA — gltf.ts, collada.ts) and that mesh made into the craft pass's vertices (model-mesh.ts shipVertsCore) in
// a worker (model-worker.ts → gis-model-worker.js); its foot put on the ground after, on the page (footOnGround: the world's ground is
// the page's). The Eiffel Tower of the examples held the page ≈ 0.8 s doing both (5 Dec 2026, bun: its GLB read 118 ms, its
// vertices made 564 ms). Where there is no worker (bun test, a worker refused): the same functions on the thread, the same result.

import { readCollada } from "./collada";
import { isGlb, readGltf } from "./gltf";
import type { GisMesh, ModelPose } from "./mesh";
import { convexHull } from "../system/building-masks";
import { SHIP_FLOATS, type ShipVertsCore, shipVertsCore } from "./model-mesh";

/** A model's file read into a mesh, its format by its content; its pictures' paths as they are written (the caller resolves them). */
export async function parseModel(bytes: Uint8Array): Promise<GisMesh> {
  if (isGlb(bytes)) return readGltf(bytes, {});
  const text = new TextDecoder().decode(bytes);
  if (text.trimStart().startsWith("{")) return readGltf(text, {});
  return readCollada(text, {});
}

/** what a model's vertices are made from besides its mesh: each picture's mean colour, each material's picture layer */
export interface VertsAsk {
  pose: ModelPose;
  means: (readonly number[] | null)[];
  layers: (number | null)[];
}

export interface ModelWork {
  parse(bytes: Uint8Array): Promise<GisMesh>;
  /** the mesh's arrays may be handed over (detached here): read what is needed of it before */
  verts(mesh: GisMesh, ask: VertsAsk): Promise<ShipVertsCore>;
  /** the worker's use since the start: jobs done there, done on the thread for want of it */
  readonly stats: { worker: number; inline: number };
  /** (a measuring lever) false: the thread, as before the 8th lot */
  on?: boolean;
}

export type WorkRequest = { id: number; op: "parse"; bytes: Uint8Array } | { id: number; op: "verts"; mesh: GisMesh; ask: VertsAsk };
export type WorkReply = { id: number; error?: string; mesh?: GisMesh; core?: ShipVertsCore };

export function vertsInline(mesh: GisMesh, ask: VertsAsk): ShipVertsCore {
  const core = shipVertsCore(
    mesh,
    ask.pose,
    (i) => ask.means[i] ?? null,
    (_i, k) => ask.layers[k] ?? null,
  );
  // (its outline on the ground: the hull of its vertices seen from above — the craft's layout: x west, z north —, on a quarter-metre
  // grid; the foot's lowering moves none of them across)
  const seen = new Set<number>();
  const pts: [number, number][] = [];
  const v = core.verts;
  for (let i = 0; i < v.length; i += SHIP_FLOATS) {
    const e = -v[i]!,
      n = v[i + 2]!;
    const q = Math.round(e * 4) * 1e6 + Math.round(n * 4);
    if (seen.has(q)) continue;
    seen.add(q);
    pts.push([e, n]);
  }
  core.outline = Float32Array.from(convexHull(pts).flat());
  return core;
}

/** a typed array alone in its buffer (a view into a GLB's would carry all of it across) */
export function own<T extends Float32Array | Uint32Array | Uint8Array>(a: T): T {
  return (a.byteOffset === 0 && a.byteLength === a.buffer.byteLength ? a : a.slice()) as T;
}

/** a mesh's arrays, each alone in its buffer, and those buffers (to hand over) */
export function meshTransfer(m: GisMesh): ArrayBuffer[] {
  m.pos = own(m.pos);
  m.nrm = own(m.nrm);
  m.uv = own(m.uv);
  if (m.col) m.col = own(m.col);
  m.idx = own(m.idx);
  for (const im of m.images) if (im.bytes) im.bytes = own(im.bytes);
  const out = [m.pos, m.nrm, m.uv, m.col, m.idx, ...m.images.map((im) => im.bytes)].flatMap((a) => (a ? [a.buffer as ArrayBuffer] : []));
  return [...new Set(out)];
}

/** On the thread: the same functions, no worker. */
export function inlineWork(): ModelWork {
  const stats = { worker: 0, inline: 0 };
  return {
    stats,
    parse: async (bytes) => {
      stats.inline++;
      return parseModel(bytes);
    },
    verts: async (mesh, ask) => {
      stats.inline++;
      return vertsInline(mesh, ask);
    },
  };
}

/** In a worker (gis-model-worker.js), started at the first job, let go 10 s after the last; on its failure, the thread. */
export function workerWork(url = "gis-model-worker.js"): ModelWork {
  const inline = inlineWork();
  const stats = { worker: 0, inline: 0 };
  let w: Worker | null = null;
  let broken = false;
  let next = 1;
  let idle: ReturnType<typeof setTimeout> | undefined;
  const pending = new Map<number, (r: WorkReply) => void>();
  const drop = (why: string) => {
    w?.terminate();
    w = null;
    for (const f of pending.values()) f({ id: 0, error: why });
    pending.clear();
  };
  const ask = (req: WorkRequest, transfer: ArrayBuffer[]) =>
    new Promise<WorkReply>((resolve) => {
      clearTimeout(idle);
      if (!w) {
        w = new Worker(new URL(url, location.href), { type: "module" });
        w.onmessage = (e: MessageEvent<WorkReply>) => {
          const f = pending.get(e.data.id);
          pending.delete(e.data.id);
          f?.(e.data);
          if (!pending.size) idle = setTimeout(() => drop("released"), 10_000);
        };
        w.onerror = (e) => {
          e.preventDefault?.();
          broken = true;
          drop("the models' worker failed");
        };
      }
      pending.set(req.id, resolve);
      w.postMessage(req, transfer);
    });
  const me: ModelWork = {
    stats,
    on: true,
    async parse(bytes) {
      if (broken || !me.on || typeof Worker === "undefined") {
        stats.inline++;
        return parseModel(bytes);
      }
      // (the bytes copied across: the caller's kept — a model's file is also the project's)
      const r = await ask({ id: next++, op: "parse", bytes }, []);
      if (r.error === "the models' worker failed") {
        stats.inline++;
        return inline.parse(bytes);
      }
      if (r.error || !r.mesh) throw new Error(r.error ?? "no mesh");
      stats.worker++;
      return r.mesh;
    },
    async verts(mesh, a) {
      if (broken || !me.on || typeof Worker === "undefined") {
        stats.inline++;
        return vertsInline(mesh, a);
      }
      const r = await ask({ id: next++, op: "verts", mesh, ask: a }, meshTransfer(mesh));
      if (r.error || !r.core) throw new Error(r.error ?? "no vertices");
      stats.worker++;
      return r.core;
    },
  };
  return me;
}
