// The GIS viewer's 3D objects in the view (docs/PLAN-GIS-VIEWER-AAA.md G4-3D, first lot): the shown KML Models (COLLADA in a
// KMZ or beside its KML; glTF/GLB) and extruded polygons, each made once into the craft's layout (model-mesh.ts) and handed
// to the craft's pass as a dynamic mesh (ship.ts setDynamicMesh) — as the approach lights' structures are
// (controller/approach-lights.ts) —, then placed each frame as an instance at its Location on the WGS84 ellipsoid: its
// height by its datum (on the ground the game knows; over it; over the sea, N from EGM2008 — KML's EGM96 approached), its
// axes the local west, up and north. Within `reach` of the view, the nearest `max`. A model is read on its first showing
// (its bytes by the source's access, or from its KMZ), its pictures' mean colours with it; a failure is noted on its source.

import type { Vec3 } from "../math/vec3";
import { geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { readCollada } from "./collada";
import { isGlb, readGltf } from "./gltf";
import type { GisMesh, ModelPose } from "./mesh";
import { extrudedVerts, shipVerts } from "./model-mesh";
import type { GisFeature } from "./model";
import type { GisService } from "./service";

const D = Math.PI / 180;

/** what the objects ask of the craft's pass */
export interface ModelMeshes {
  hasDynamic(key: string): boolean;
  setDynamicMesh(key: string, verts: Float32Array, idx: Uint32Array): void;
}

/** what they ask of the world (the same ground and geoid as the marks') */
export interface ModelGround {
  ground(lat: number, lon: number): number;
  geoid(lat: number, lon: number): number | null;
}

/** the view as the objects need it: our place [m, Earth-fixed], an Earth vector → the camera's axes */
export interface ModelView {
  p0: Vec3;
  toCam(v: Vec3): Vec3;
}

/** An instance for the craft's pass (as controller/approach-lights.ts's). */
export interface ModelInstance {
  id: string;
  rel: Vec3;
  axes: [Vec3, Vec3, Vec3];
  hidden: boolean;
  far: boolean;
}

/** A KML Model as the feature carries it (kml.ts). */
export interface FeatureModel {
  /** resolved: a URL, or `kmz:<archive>:<path>` */
  href: string;
  pose: ModelPose;
}

type State = { state: "loading" } | { state: "error"; why: string } | { state: "ready"; key: string; r: number };

/** The local axes at a place: east, north, up (Earth-fixed unit vectors). */
export function enuAxes(lat: number, lon: number): [Vec3, Vec3, Vec3] {
  const sl = Math.sin(lat * D),
    cl = Math.cos(lat * D),
    so = Math.sin(lon * D),
    co = Math.cos(lon * D);
  return [
    [-so, co, 0],
    [-sl * co, -sl * so, cl],
    [cl * co, cl * so, sl],
  ];
}

/** A picture's mean colour (linear), or null when it cannot be read here. */
async function meanColour(bytes: Uint8Array | null, url: string | null): Promise<number[] | null> {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function") return null;
  try {
    const blob = bytes
      ? new Blob([bytes as BlobPart])
      : url
        ? await (await fetch(url, { mode: "cors", credentials: "omit" })).blob()
        : null;
    if (!blob) return null;
    const bmp = await createImageBitmap(blob, { resizeWidth: 8, resizeHeight: 8, resizeQuality: "medium" });
    const c = new OffscreenCanvas(8, 8);
    const ctx = c.getContext("2d")!;
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const d = ctx.getImageData(0, 0, 8, 8).data;
    const s = [0, 0, 0];
    let a = 0;
    for (let i = 0; i < d.length; i += 4) {
      const w = d[i + 3]! / 255;
      for (let k = 0; k < 3; k++) s[k]! += (d[i + k]! / 255) ** 2.2 * w;
      a += w;
    }
    return a > 0 ? s.map((v) => v / a) : null;
  } catch {
    return null;
  }
}

export class GisModels {
  private states = new Map<string, State>();
  /** made, failed (the objects' measure) */
  stats = { made: 0, failed: 0, drawn: 0 };
  constructor(
    private g: GisService,
    private meshes: ModelMeshes,
    private G: ModelGround,
  ) {}

  /** Reads a model's mesh: its bytes, its format by its content (GLB, glTF's JSON, COLLADA's XML). */
  private async readModel(f: GisFeature, m: FeatureModel): Promise<GisMesh> {
    const sourceId = f.layerId.slice(0, f.layerId.indexOf("/"));
    const url = this.g.resourceUrl(m.href, sourceId);
    if (!url) throw new Error("its file is not reachable");
    const res = await fetch(url, { mode: "cors", credentials: "omit" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > 64 * 2 ** 20) throw new Error("over 64 MB");
    // (a relative path in the model: beside it, in its KMZ or on its server)
    const resolve = (p: string) => this.g.resolveBeside(m.href, p);
    if (isGlb(bytes)) return readGltf(bytes, { resolve });
    const text = new TextDecoder().decode(bytes);
    if (text.trimStart().startsWith("{")) return readGltf(text, { resolve });
    return readCollada(text, { resolve });
  }

  private async make(f: GisFeature, key: string) {
    try {
      let verts: Float32Array, idx: Uint32Array;
      let r = 1;
      const model = (f as GisFeature & { model?: FeatureModel }).model;
      if (model) {
        const mesh = await this.readModel(f, model);
        const sourceId = f.layerId.slice(0, f.layerId.indexOf("/"));
        const means = await Promise.all(
          mesh.images.map((im) => meanColour(im.bytes ?? null, im.ref ? this.g.resourceUrl(im.ref, sourceId) : null)),
        );
        ({ verts, idx } = shipVerts(mesh, model.pose, (i) => means[i] ?? null));
        for (const n of mesh.notes) this.g.noteOn(sourceId, `models: ${n}`);
        r = Math.hypot(...mesh.max.map((v, i) => v - mesh.min[i]!)) * Math.max(...model.pose.scale);
      } else ({ verts, idx, r } = this.extruded(f));
      if (!idx.length) throw new Error("nothing to draw");
      this.meshes.setDynamicMesh(key, verts, idx);
      this.states.set(key, { state: "ready", key, r });
      this.stats.made++;
    } catch (e) {
      this.states.set(key, { state: "error", why: (e as Error).message });
      this.stats.failed++;
      this.g.noteOn(f.layerId.slice(0, f.layerId.indexOf("/")), `a 3D object not drawn (${f.name || f.id}: ${(e as Error).message})`);
    }
  }

  /** An extruded polygon's mesh about its anchor (its first corner on the ground). */
  private extruded(f: GisFeature): { verts: Float32Array; idx: Uint32Array; r: number } {
    const g = f.geom!;
    const polys =
      g.type === "Polygon" ? [g.c] : g.type === "Multi" ? g.g.filter((q) => q.type === "Polygon").map((q) => q.c as number[][][]) : [];
    const a = this.anchor(f)!;
    const k = Math.cos(a.lat * D);
    const parts: { verts: Float32Array; idx: Uint32Array }[] = [];
    let r = 1;
    for (const rings of polys) {
      const en = rings.map((ring) =>
        ring.map((p) => [(p[0]! - a.lon) * D * WGS84_A * k, (p[1]! - a.lat) * D * WGS84_A] as [number, number]),
      );
      const heightOf = (p: number[]) => {
        const z = p[2] ?? 0;
        if (f.alt === "relativeToGround") return this.G.ground(p[1]!, p[0]!) + z - a.h;
        if (f.alt === "absolute") return z + (this.G.geoid(p[1]!, p[0]!) ?? 0) - a.h;
        return z - a.h;
      };
      const top = rings.map((ring) => ring.map(heightOf));
      const ground = (ri: number, j: number) => this.G.ground(rings[ri]![j]![1]!, rings[ri]![j]![0]!) - a.h;
      const colour = parseRgba(f.style.fill) ?? [0.8, 0.8, 0.8];
      parts.push(extrudedVerts(en, top, ground, colour));
      for (const ring of en) for (const p of ring) r = Math.max(r, Math.hypot(p[0], p[1]));
    }
    // (the parts joined)
    const nv = parts.reduce((s, p) => s + p.verts.length, 0),
      ni = parts.reduce((s, p) => s + p.idx.length, 0);
    const verts = new Float32Array(nv),
      idx = new Uint32Array(ni);
    let ov = 0,
      oi = 0;
    for (const p of parts) {
      verts.set(p.verts, ov);
      for (let i = 0; i < p.idx.length; i++) idx[oi + i] = p.idx[i]! + ov / 10;
      ov += p.verts.length;
      oi += p.idx.length;
    }
    return { verts, idx, r };
  }

  /** A feature's anchor: a model's Location (height by its datum), a polygon's first corner on the ground. */
  private anchor(f: GisFeature): { lat: number; lon: number; h: number } | null {
    const g = f.geom;
    if (!g) return null;
    const p =
      g.type === "Point"
        ? g.c
        : g.type === "Polygon"
          ? g.c[0]![0]!
          : g.type === "Multi" && g.g[0]?.type === "Polygon"
            ? g.g[0].c[0]![0]!
            : null;
    if (!p) return null;
    const lon = p[0]!,
      lat = p[1]!;
    const model = (f as GisFeature & { model?: FeatureModel }).model;
    if (!model) return { lat, lon, h: this.G.ground(lat, lon) };
    const z = p[2] ?? 0;
    if (f.alt === "relativeToGround") return { lat, lon, h: this.G.ground(lat, lon) + z };
    if (f.alt === "absolute") {
      const N = this.G.geoid(lat, lon);
      return N === null ? null : { lat, lon, h: z + N };
    }
    if (f.alt === "ellipsoid") return { lat, lon, h: z };
    return { lat, lon, h: this.G.ground(lat, lon) };
  }

  /** Whether a feature is drawn as a 3D object here. */
  static is(f: GisFeature): boolean {
    if ((f as GisFeature & { model?: FeatureModel }).model) return true;
    const t = f.geom?.type;
    return (
      !!f.extrude &&
      f.alt !== "clampToGround" &&
      (t === "Polygon" || (t === "Multi" && !!f.geom && f.geom.type === "Multi" && f.geom.g.some((q) => q.type === "Polygon")))
    );
  }

  /** The shown 3D objects within `reach` [m] of the view, nearest first, at most `max`: their instances. */
  instances(V: ModelView, o: { reach?: number; max?: number } = {}): ModelInstance[] {
    const reach = o.reach ?? 30_000;
    const max = o.max ?? 48;
    const near: { f: GisFeature; key: string; o: Vec3; d: number; a: { lat: number; lon: number } }[] = [];
    for (const f of this.g.shownFeatures()) {
      if (!GisModels.is(f)) continue;
      const a = this.anchor(f);
      if (!a) continue;
      const q = geodeticToCart(WGS84_A, WGS84_F, a.lat * D, a.lon * D, a.h);
      const rel: Vec3 = [q[0] - V.p0[0], q[1] - V.p0[1], q[2] - V.p0[2]];
      const d = Math.hypot(...rel);
      if (d > reach) continue;
      near.push({ f, key: `gis:${f.id}`, o: rel, d, a });
    }
    near.sort((x, y) => x.d - y.d);
    const out: ModelInstance[] = [];
    for (const n of near.slice(0, max)) {
      const s = this.states.get(n.key);
      if (!s) {
        this.states.set(n.key, { state: "loading" });
        void this.make(n.f, n.key);
        continue;
      }
      if (s.state !== "ready") continue;
      // (a new renderer — the device recreated —: its meshes gone, made again)
      if (!this.meshes.hasDynamic(n.key)) {
        this.states.delete(n.key);
        continue;
      }
      const [e, no, up] = enuAxes(n.a.lat, n.a.lon);
      const left: Vec3 = [-e[0], -e[1], -e[2]];
      out.push({ id: n.key, rel: V.toCam(n.o), axes: [V.toCam(left), V.toCam(up), V.toCam(no)], hidden: false, far: true });
    }
    this.stats.drawn = out.length;
    return out;
  }

  /** Forgets the objects (a source removed or read again: made again when shown). */
  reset() {
    this.states.clear();
  }

  /** Forgets the objects whose feature is gone (a source removed: its meshes made again if it comes back, read anew). */
  prune() {
    for (const k of [...this.states.keys()]) if (!this.g.features.has(k.slice(4))) this.states.delete(k);
  }
}

/** A CSS rgba()/rgb() colour → linear RGB, or null. */
function parseRgba(s: string | undefined): number[] | null {
  const m = s?.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/);
  return m ? [m[1], m[2], m[3]].map((v) => (Number(v) / 255) ** 2.2) : null;
}
