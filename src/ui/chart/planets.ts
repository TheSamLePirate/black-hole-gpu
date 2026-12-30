// The Moon's and Mars's tiles of the chart (docs/PLAN-CARTES-AAA.md C7): their mosaics in degrees laid on the Mercator tile, the measured relief
// shading them close in, their heights kept for the elevation under the pointer and the terrain's warning.

import { LOLA_TILE, lolaDecode, lolaUnit } from "../../system/lola-codec";
import { HEIGHTS_N, type MakeCanvas, type PaintJob, type Style, shade } from "./paint";
import { BODY_RADIUS, demUrl, MOSAICS } from "./urls";

type World = "moon" | "mars";
const latOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
const mercOf = (lat: number) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;

/** A tile's box [°]. */
export function boxOf(z: number, x: number, y: number) {
  const n = 2 ** z;
  return { w: (x / n) * 360 - 180, e: ((x + 1) / n) * 360 - 180, n: latOf(y / n), s: latOf((y + 1) / n) };
}

/** The level of the heights whose tile is at least as wide as this one (null: too wide a view for them). */
export function demLevel(z: number): number | null {
  const l = Math.max(0, Math.ceil(Math.log2(360 / 2 ** z)));
  return l > 3 ? null : l;
}

export interface PlanetFiles {
  image(url: string): Promise<ImageBitmap>;
  dem(url: string): Promise<Float32Array>;
}

/** A tile of heights read from the server's bytes [m over the world's reference]. */
export function demOf(bytes: Uint8Array): Float32Array {
  const q = lolaDecode(bytes),
    u = lolaUnit(bytes);
  const h = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) h[i] = q[i]! * u;
  return h;
}

/** Heights over a Mercator tile, n × n, from the tiles in degrees under it. */
async function heightsOver(body: World, z: number, x: number, y: number, n: number, files: PlanetFiles): Promise<Float32Array | null> {
  const l = demLevel(z);
  if (l === null) return null;
  const deg = 2 ** l,
    cols = 360 / deg,
    N = LOLA_TILE;
  const b = boxOf(z, x, y);
  const need = new Map<string, Float32Array>();
  const c0 = Math.floor((b.w + 180) / deg),
    c1 = Math.floor((b.e + 180 - 1e-9) / deg),
    r0 = Math.max(0, Math.floor((90 - b.n) / deg)),
    r1 = Math.floor((90 - b.s - 1e-9) / deg);
  await Promise.all(
    Array.from({ length: (c1 - c0 + 1) * (r1 - r0 + 1) }, async (_, k) => {
      const c = c0 + (k % (c1 - c0 + 1)),
        r = r0 + Math.floor(k / (c1 - c0 + 1));
      need.set(`${r}/${c}`, await files.dem(demUrl(body, l, r, ((c % cols) + cols) % cols)));
    }),
  );
  const out = new Float32Array(n * n);
  const N2 = 2 ** z;
  for (let j = 0; j < n; j++) {
    const v = (90 - latOf((y + (j + 0.5) / n) / N2)) / deg;
    const r = Math.floor(v);
    const fy = Math.min(N - 1.001, Math.max(0, (v - r) * N - 0.5));
    for (let i = 0; i < n; i++) {
      const u = (b.w + ((i + 0.5) / n) * (b.e - b.w) + 180) / deg;
      const c = Math.floor(u);
      const h = need.get(`${r}/${c}`);
      if (!h) continue;
      const fx = Math.min(N - 1.001, Math.max(0, (u - c) * N - 0.5));
      const a = fx | 0,
        d = fy | 0;
      const p = fx - a,
        q = fy - d;
      out[j * n + i] =
        (h[d * N + a]! * (1 - p) + h[d * N + a + 1]! * p) * (1 - q) + (h[(d + 1) * N + a]! * (1 - p) + h[(d + 1) * N + a + 1]! * p) * q;
    }
  }
  return out;
}

const GREY: Pick<Style, "land" | "sea" | "lit" | "dark"> = {
  land: [
    [-1e6, [128, 128, 128]],
    [1e6, [128, 128, 128]],
  ],
  sea: [
    [-1e6, [128, 128, 128]],
    [0, [128, 128, 128]],
  ],
  lit: 0.7,
  dark: 0.85,
};

export async function paintPlanet(job: PaintJob, g: CanvasRenderingContext2D, make: MakeCanvas, files: PlanetFiles) {
  const body = job.body as World;
  const { z, x, y, px, base } = job;
  const M = MOSAICS[body][base === "relief" ? "relief" : "photo"];
  const e = Math.max(0, Math.min(M.max, px > 400 ? z : z - 1));
  const deg = 180 / 2 ** e;
  const b = boxOf(z, x, y);
  const n = 2 ** z;
  const cols = 360 / deg;
  const jobs: Promise<boolean>[] = [];
  g.fillStyle = body === "moon" ? "#4a4b4d" : "#6b4632";
  g.fillRect(0, 0, px, px);
  g.imageSmoothingQuality = "high";
  for (let r = Math.max(0, Math.floor((90 - b.n) / deg)); r <= Math.floor((90 - b.s - 1e-9) / deg); r++)
    for (let c = Math.floor((b.w + 180) / deg); c <= Math.floor((b.e + 180 - 1e-9) / deg); c++)
      jobs.push(
        files.image(M.url(e, r, ((c % cols) + cols) % cols)).then(
          (img) => {
            const w = -180 + c * deg,
              top = 90 - r * deg;
            const X = (lon: number) => ((lon - b.w) / (b.e - b.w)) * px,
              Y = (lat: number) => (mercOf(lat) * n - y) * px;
            const lo0 = Math.max(w, b.w),
              lo1 = Math.min(w + deg, b.e);
            const la0 = Math.min(top, b.n),
              la1 = Math.max(top - deg, b.s);
            if (lo1 <= lo0 || la1 >= la0) return true;
            // (in strips: straight in longitude, stretched in latitude)
            const S = z < 6 ? 24 : 6;
            for (let k = 0; k < S; k++) {
              const a = la0 - ((la0 - la1) * k) / S,
                d = la0 - ((la0 - la1) * (k + 1)) / S;
              const y0 = Y(a),
                y1 = Y(d);
              g.drawImage(
                img,
                ((lo0 - w) / deg) * img.width,
                ((top - a) / deg) * img.height,
                Math.max(0.01, ((lo1 - lo0) / deg) * img.width),
                Math.max(0.01, ((a - d) / deg) * img.height),
                X(lo0),
                y0,
                X(lo1) - X(lo0) + 0.5,
                y1 - y0 + 0.5,
              );
            }
            return true;
          },
          () => false,
        ),
      );
  const close = z >= 7 && base !== "relief";
  const [got, fine] = await Promise.all([Promise.all(jobs), close ? heightsOver(body, z, x, y, 128, files).catch(() => null) : null]);
  if (fine) {
    const mpp = (2 * Math.PI * BODY_RADIUS[body] * Math.cos((((b.n + b.s) / 2) * Math.PI) / 180)) / n / 128;
    const s = shade(fine, 128, mpp, Math.max(z, 11), GREY as Style);
    const c = make(128, 128);
    (c.getContext("2d") as CanvasRenderingContext2D).putImageData(s.land, 0, 0);
    g.globalCompositeOperation = "overlay";
    g.globalAlpha = body === "mars" ? 0.8 : 0.55;
    g.drawImage(c, 0, 0, px, px);
    g.globalAlpha = 1;
  }
  if (base === "night") {
    // (the cockpit's: darker, a little cold, for the symbols over it)
    g.globalCompositeOperation = "multiply";
    g.fillStyle = body === "moon" ? "#cdd8e4" : "#b8aeb4";
    g.fillRect(0, 0, px, px);
  }
  g.globalCompositeOperation = "source-over";
  const heights = await heightsOver(body, z, x, y, HEIGHTS_N, files).catch(() => null);
  return { heights, partial: got.some((v) => !v) };
}
