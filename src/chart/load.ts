// A chart's tile made (docs/PLAN-CARTES-AAA.md C1): its vector tile, its heights, its photograph fetched together, painted (paint.ts), handed
// over as a bitmap. The files read are kept a while: a tile past level 14 is its parent cut down, a style changed paints the same files.

import { demOf, paintPlanet, type PlanetFiles } from "./planets";
import { isTheirs, paintWorld } from "./worlds";
import { dayUrl, eoxUrl, GIBS_URL_MAX, reliefUrl, vectorUrl } from "./urls";
import {
  cropHeights,
  HEIGHTS_N,
  heightsOf,
  type ChartLabel,
  type MakeCanvas,
  paintTile,
  type PaintJob,
  type Parsed,
  parseVector,
} from "./paint";

export interface ChartJob extends PaintJob {
  id: number;
}
export interface ChartDone {
  id: number;
  bitmap?: ImageBitmap;
  labels?: ChartLabel[];
  /** HEIGHTS_N² heights [m over the sea] */
  heights?: Float32Array | null;
  /** its roads and names could not be had: painted from what came (asked again later) */
  partial?: boolean;
  error?: string;
  ms?: number;
}

const make: MakeCanvas = (w, h) => {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

/** A few files kept, the least recently used dropped. */
class Kept<T> {
  private m = new Map<string, Promise<T>>();
  constructor(private max: number) {}
  get(k: string, load: () => Promise<T>): Promise<T> {
    const had = this.m.get(k);
    if (had) {
      this.m.delete(k);
      this.m.set(k, had);
      return had;
    }
    const p = load();
    this.m.set(k, p);
    p.catch(() => this.m.delete(k));
    if (this.m.size > this.max) this.m.delete(this.m.keys().next().value!);
    return p;
  }
}
const vectors = new Kept<Parsed>(18);
const reliefs = new Kept<Float32Array>(24);
const photos = new Kept<ImageBitmap>(40);

async function got(url: string): Promise<Response> {
  const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r;
}

/** The vector tile's level for a tile's: one under it — made to be shown 512 px wide, one file does for four of ours —, 14 at most
 *  (OpenMapTiles stops there); the smallest scales read the world's second level (the next ones weigh over a megabyte each, their names
 *  in every language). */
export const vectorZ = (z: number) => (z >= 15 ? 14 : z <= 3 ? Math.min(z, 1) : z - 1);
const RELIEF_Z = 13;

const dems = new Kept<Float32Array>(24);
const planetFiles: PlanetFiles = {
  image: (url) => photos.get(url, async () => createImageBitmap(await (await got(url)).blob())),
  dem: (url) => dems.get(url, async () => demOf(new Uint8Array(await (await got(url)).arrayBuffer()))),
};

export async function makeTile(job: PaintJob): Promise<Omit<ChartDone, "id">> {
  const t0 = performance.now();
  if (job.body && job.body !== "earth") {
    const c = make(job.px, job.px);
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    const r = isTheirs(job.body) ? paintWorld(job, g, make) : await paintPlanet(job, g, make, planetFiles);
    const bitmap = "transferToImageBitmap" in c ? c.transferToImageBitmap() : await createImageBitmap(c);
    return { bitmap, labels: [], ...r, ms: performance.now() - t0 };
  }
  const { z, x, y, px, base } = job;
  const vz = vectorZ(z),
    vd = 2 ** (z - vz);
  const hz = Math.min(z, RELIEF_Z),
    hd = 2 ** (z - hz);
  const pz = Math.min(z, 13),
    pd = 2 ** (z - pz);
  const [V, H, P] = await Promise.allSettled([
    vectors.get(`${vz}/${Math.floor(x / vd)}/${Math.floor(y / vd)}`, async () =>
      parseVector(new Uint8Array(await (await got(vectorUrl(vz, Math.floor(x / vd), Math.floor(y / vd)))).arrayBuffer())),
    ),
    reliefs.get(`${hz}/${Math.floor(x / hd)}/${Math.floor(y / hd)}`, async () => {
      const b = await createImageBitmap(await (await got(reliefUrl(hz, Math.floor(x / hd), Math.floor(y / hd)))).blob(), {
        colorSpaceConversion: "none",
        premultiplyAlpha: "none",
      });
      const c = make(b.width, b.height);
      const g = c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
      g.drawImage(b, 0, 0);
      b.close();
      return heightsOf(g.getImageData(0, 0, c.width, c.height).data);
    }),
    base === "satellite"
      ? photos.get(`${pz}/${Math.floor(x / pd)}/${Math.floor(y / pd)}`, async () =>
          createImageBitmap(
            await (
              await got(
                pz <= GIBS_URL_MAX
                  ? dayUrl(pz, Math.floor(x / pd), Math.floor(y / pd))
                  : eoxUrl(pz, Math.floor(x / pd), Math.floor(y / pd)),
              )
            ).blob(),
          ),
        )
      : Promise.resolve(null),
  ]);
  if (V.status === "rejected" && H.status === "rejected") throw new Error(String(V.reason));
  const part = (v: number, d: number) => (v - Math.floor(v / d) * d) / d;
  const N = 256,
    hn = Math.min(256, px);
  const src = H.status === "fulfilled" ? H.value : null;
  const heights = src ? cropHeights(src, N, part(x, hd), part(y, hd), 1 / hd, hn) : null;
  const img = P.status === "fulfilled" ? P.value : null;
  const c = make(px, px);
  const labels = paintTile(
    c.getContext("2d") as CanvasRenderingContext2D,
    job,
    {
      vector: V.status === "fulfilled" ? V.value : null,
      vz,
      heights,
      hn,
      photo: img ? { img, sx: part(x, pd) * img.width, sy: part(y, pd) * img.height, s: img.width / pd } : null,
    },
    make,
  );
  const bitmap = "transferToImageBitmap" in c ? c.transferToImageBitmap() : await createImageBitmap(c);
  return {
    bitmap,
    labels,
    heights: src ? cropHeights(src, N, part(x, hd), part(y, hd), 1 / hd, HEIGHTS_N) : null,
    partial: V.status === "rejected" || H.status === "rejected" || P.status === "rejected",
    ms: performance.now() - t0,
  };
}
