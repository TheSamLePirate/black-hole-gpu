// The GIS viewer's 3D objects in the view (docs/PLAN-GIS-VIEWER-AAA.md G4-3D, first lot): the shown KML Models (COLLADA in a
// KMZ or beside its KML; glTF/GLB) and extruded polygons, each made once into the craft's layout (model-mesh.ts) and handed
// to the craft's pass as a dynamic mesh (ship.ts setDynamicMesh) — as the approach lights' structures are
// (controller/approach-lights.ts) —, then placed each frame as an instance at its Location on the WGS84 ellipsoid: its
// height by its datum (on the ground the game knows; over it; over the sea, N from EGM2008 — KML's EGM96 approached), its
// axes the local west, up and north. Within `reach` of the view, the nearest `max`. A model is read on its first showing
// (its bytes by the source's access, or from its KMZ), its pictures' mean colours with it; a failure is noted on its source.

import type { Vec3 } from "../math/vec3";
import { convexHull } from "../system/building-masks";
import { geodeticToCart } from "../system/ellipsoid";
import { bodyFigure, type GisBody } from "./body";
import type { GisMesh, ModelPose } from "./mesh";
import { extrudedVerts, FOOT_SKIRT_M, footOnGround, isGisMaterial, SHIP_FLOATS, type ShipVertsCore } from "./model-mesh";
import { inlineGltfBuffers } from "./gltf";
import { inlineWork, type ModelWork } from "./model-work";
import type { GisAnimKept, GisFeature } from "./model";
import type { GisService } from "./service";
import { animReach, type GisAnimation, groupMaps, instanceMaps, poseAxes, restInverses } from "./animation";
import { AnimPlayer, animFromProps, animPatch } from "./anim-play";

const D = Math.PI / 180;

/** what the objects ask of the craft's pass */
export interface ModelMeshes {
  hasDynamic(key: string): boolean;
  /** `reach`: a moving object's parts' reach over its clips (its bounds) */
  setDynamicMesh(key: string, verts: Float32Array, idx: Uint32Array, reach?: { lo: Vec3; hi: Vec3 }): void;
  dropDynamic?(key: string): void;
  /** a picture into the craft's pass (ship.ts gisPicture): its layer, null when full */
  picture?(key: string, make: () => Promise<ImageBitmap | null>): Promise<number | null>;
  /** (PLAN-DRONE-AAA D4) a KTX2 picture into its GPU-compressed array (ship.ts gisKtxPicture): its layer as model-mesh reads it */
  pictureKtx?(key: string, read: () => Promise<Uint8Array | null>): Promise<number | null>;
}
/** a KTX2 file's first bytes (« «KTX 20» ») */
const isKtx2 = (b: Uint8Array | null | undefined) =>
  !!b && b.length > 12 && b[0] === 0xab && b[1] === 0x4b && b[5] === 0x32 && b[6] === 0x30;

/** what they ask of the world (the same ground and geoid as the marks') */
export interface ModelGround {
  ground(lat: number, lon: number, body?: GisBody): number;
  geoid(lat: number, lon: number, body?: GisBody): number | null;
}

/** the view as the objects need it: our place [m, body-fixed], a body-fixed vector → the camera's axes */
export interface ModelView {
  p0: Vec3;
  toCam(v: Vec3): Vec3;
  /** (LM0) which body's figure the view is on (default: `"earth"`) */
  body?: GisBody;
  /** the world's ground's revision (renderer.groundStamp: finer relief arrived) and now [ms] — the extrusions set on it again */
  ground?: unknown;
  now?: number;
  /** the game paused: the objects' animations stopped (G4-3D, animations) */
  paused?: boolean;
}

/** An instance for the craft's pass (as controller/approach-lights.ts's). */
export interface ModelInstance {
  id: string;
  rel: Vec3;
  axes: [Vec3, Vec3, Vec3];
  hidden: boolean;
  far: boolean;
  /** (G4-3D, animations) its pose groups' maps now (animation.ts instanceMaps — ship.ts ShipInstance.nodes) */
  nodes?: Float32Array;
}

/** (G4-3D, animations) a model's animations as made: its nodes and clips, its groups' rest inverses, its axes to the instance's */
interface ModelAnim {
  A: GisAnimation;
  restInv: number[][];
  axes: number[];
}

/** (G4-3D, animations) an animated object's row (`__bh.gis.animations`, the card): its clips, its settings, whether it runs */
export interface AnimRow {
  id: string;
  name: string;
  clips: { name: string; duration: number }[];
  groups: number;
  settings: GisAnimKept;
  /** where they come from: the player's (kept with the project), the feature's attributes, the defaults */
  from: "player" | "attributes" | "default";
  /** its clock ran at the last frame */
  running: boolean;
  /** drawn at the last frame (its maps written) */
  drawn: boolean;
  /** frames whose maps were made again (its time changed) */
  posed: number;
}

/** A KML Model as the feature carries it (kml.ts). */
export interface FeatureModel {
  /** resolved: a URL, or `kmz:<archive>:<path>` */
  href: string;
  pose: ModelPose;
}

/** a model as read: its mesh, each material's picture layer and each picture's mean colour (kept: made again on finer ground
 *  without reading it again) */
interface ModelSource {
  mesh: GisMesh;
  layers: (number | null)[];
  means: (number[] | null)[];
  /** its vertices as made (off the thread — model-work.ts), its foot not yet on the ground: put again on a finer ground, nothing
   *  else made again */
  core?: ShipVertsCore;
}

/** ready: made on the ground of revision `stamp` at `at` [ms]; an object standing on the ground (an extrusion, a model on or
 *  over it) has its anchor height `h` frozen with its mesh (its walls' feet relative to it) — kept until it is made again on
 *  finer ground (`again`: under way) */
type State =
  | { state: "loading" }
  | { state: "error"; why: string }
  | {
      state: "ready";
      key: string;
      r: number;
      stamp: unknown;
      at: number;
      h?: number;
      again?: boolean;
      src?: ModelSource;
      /** its outline on the ground (lon, lat [°]): a model's footprint hull, an extrusion's outer rings — the buildings it masks,
       *  its framing, its pick */
      rings?: [number, number][][];
      /** An explicit foot-only mask can leave the buildings below a cantilever visible. */
      footMask?: [number, number][];
      /** (PLAN-DRONE-AAA D4) a drone scan: placed by its absolute height, yet standing on the ground — its footprint masks */
      scan?: boolean;
      /** its height over its anchor at its top [m], under it at its foot */
      top?: number;
      low?: number;
      /** (G4-3D, animations) its animations, made with it */
      anim?: ModelAnim;
    };

/** an object's extent: its outline (lon, lat [°]) and its heights over the ellipsoid [m] — the framing's and the pick's */
export interface ObjectExtent {
  rings: [number, number][][];
  hLow: number;
  hHigh: number;
}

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

/** A picture as a bitmap (its bytes), null when it cannot be read. */
async function bitmapOf(bytes: Uint8Array | null): Promise<ImageBitmap | null> {
  if (typeof createImageBitmap !== "function" || !bytes) return null;
  try {
    return await createImageBitmap(new Blob([bytes as BlobPart]));
  } catch {
    return null;
  }
}

/** A picture times a colour (linear RGB; glTF's base colour factor over its base colour texture), at most 1024 px a side, its
 *  alpha kept; the picture itself where it cannot be drawn here. */
async function tinted(b: ImageBitmap, c: readonly number[]): Promise<ImageBitmap> {
  if (typeof OffscreenCanvas !== "function") return b;
  try {
    const k = Math.min(1, 1024 / Math.max(b.width, b.height));
    const w = Math.max(1, Math.round(b.width * k)),
      h = Math.max(1, Math.round(b.height * k));
    const cv = new OffscreenCanvas(w, h);
    const x = cv.getContext("2d")!;
    x.drawImage(b, 0, 0, w, h);
    // (multiplying in sRGB is multiplying in linear: a power law)
    x.globalCompositeOperation = "multiply";
    x.fillStyle = `rgb(${[0, 1, 2].map((i) => Math.round(255 * Math.min(1, Math.max(0, c[i]!)) ** (1 / 2.2))).join(",")})`;
    x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = "destination-in";
    x.drawImage(b, 0, 0, w, h);
    b.close();
    return cv.transferToImageBitmap();
  } catch {
    return b;
  }
}

/** A picture's mean colour (linear), or null when it cannot be read here. */
async function meanColour(bytes: Uint8Array | null): Promise<number[] | null> {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function" || !bytes) return null;
  try {
    const blob = new Blob([bytes as BlobPart]);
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
  /** the instances drawn at the last frame: their feature and anchor (° and metres over the ellipsoid) — the automation's */
  placed: { id: string; lat: number; lon: number; h: number }[] = [];
  /** the outlines of the objects standing on the ground among those drawn: the game's buildings under them left out
   *  (system/building-masks.ts) — at the last frame */
  masks: [number, number][][] = [];
  /** (PLAN-DRONE-AAA D4) beside `masks`: which mask by overlap — a drone scan's footprint (building-masks.ts) */
  maskOverlap: boolean[] = [];

  /** (G4-3D, animations) the animated objects' players by feature, their maps at their time, their last frame's time [ms] */
  private players = new Map<string, { p: AnimPlayer; nodes: Float32Array | null; at: number; drawn: boolean; posed: number }>();
  private lastNow: number | null = null;

  constructor(
    private g: GisService,
    private meshes: ModelMeshes,
    private G: ModelGround,
    /** where a model's file is read and its vertices made (G4-3D, 8th lot: a worker in the game; the thread in the tests) */
    private work: ModelWork = inlineWork(),
  ) {}

  /** Reads a model's mesh: its bytes, its format by its content (GLB, glTF's JSON, COLLADA's XML). */
  private async readModel(f: GisFeature, m: FeatureModel): Promise<GisMesh> {
    const sourceId = f.layerId.slice(0, f.layerId.indexOf("/"));
    if (!this.g.resourceUrl(m.href, sourceId)) throw new Error("its file is not reachable");
    // (from its server — kept with the project —, offline the kept bytes: G4-3D, service.ts resourceBytes)
    const bytes = await this.g.resourceBytes(m.href, sourceId);
    if (!bytes) throw new Error("its file could not be read (offline and not kept, or refused)");
    if (bytes.length > 64 * 2 ** 20) throw new Error("over 64 MB");
    // (a .gltf's buffers beside it — on its server, in its KMZ —: put inside it before it is read off the thread)
    const whole = await inlineGltfBuffers(bytes, (uri) => {
      const ref = this.g.resolveBeside(m.href, uri);
      return ref ? this.g.resourceBytes(ref, sourceId) : Promise.resolve(null);
    });
    if (whole.missing) this.g.noteOn(sourceId, `models: ${whole.missing} glTF buffer(s) of ${f.name} not found`);
    // (read off the thread — model-work.ts —; a relative path in the model: beside it, in its KMZ or on its server)
    const mesh = await this.work.parse(whole.bytes);
    for (const im of mesh.images) if (im.ref) im.ref = this.g.resolveBeside(m.href, im.ref);
    return mesh;
  }

  /** the models' worker's use (`state().models.work`) */
  get workStats() {
    return this.work.stats;
  }
  /** (a measuring lever) made in their worker or on the thread — `__bh.gis.modelsWorker` */
  modelsWorker(on?: boolean): boolean {
    if (on !== undefined) this.work.on = on;
    return this.work.on !== false;
  }

  /** Reads a model and its pictures (into the pass's array; a mean colour where none is left). */
  private async readSource(f: GisFeature, model: FeatureModel, key: string): Promise<ModelSource> {
    const mesh = await this.readModel(f, model);
    const sourceId = f.layerId.slice(0, f.layerId.indexOf("/"));
    // (a picture's bytes: in the model, else its file — in the KMZ, on its server and kept, offline the kept ones; read once)
    const read = new Map<number, Promise<Uint8Array | null>>();
    const bytesOf = (i: number) => {
      let p = read.get(i);
      if (!p) {
        const im = mesh.images[i]!;
        p = im.bytes ? Promise.resolve(im.bytes) : im.ref ? this.g.resourceBytes(im.ref, sourceId) : Promise.resolve(null);
        read.set(i, p);
      }
      return p;
    };
    const missing = new Set<string>();
    // (each material's picture a layer of the pass's array, its base colour baked in — the same picture and colour, the same
    // layer —; a flat mean colour where none is left)
    const layers = await Promise.all(
      mesh.materials.map((mt) => {
        const im = mt.image !== undefined ? mesh.images[mt.image] : undefined;
        if (!im || !this.meshes.picture) return Promise.resolve(null);
        const white = mt.colour.slice(0, 3).every((c) => c > 0.995);
        // (a KTX2 — a drone scan's, KHR_texture_basisu —: GPU-compressed as it is, its colour factor not baked in, said)
        if ((im.mime === "image/ktx2" || isKtx2(im.bytes)) && this.meshes.pictureKtx) {
          if (!white) this.g.noteOn(sourceId, "models: a KTX2 picture's colour factor not applied");
          const P = this.meshes.pictureKtx(im.ref ? `${sourceId}:${im.ref}` : `${key}:${mt.image}`, () => bytesOf(mt.image!));
          return P.then((l) => {
            if (l === null) missing.add(im.ref ? im.ref.slice(im.ref.lastIndexOf(":") + 1) : `#${mt.image}`);
            return l;
          });
        }
        const tint = white
          ? ""
          : `#${mt.colour
              .slice(0, 3)
              .map((c) => Math.round(c * 1000))
              .join(",")}`;
        return this.meshes.picture(`${im.ref ? `${sourceId}:${im.ref}` : `${key}:${mt.image}`}${tint}`, async () => {
          const b = await bitmapOf(await bytesOf(mt.image!));
          if (!b) missing.add(im.ref ? im.ref.slice(im.ref.lastIndexOf(":") + 1) : `#${mt.image}`);
          return b && !white ? tinted(b, mt.colour) : b;
        });
      }),
    );
    const flatImages = new Set(mesh.materials.flatMap((mt, k) => (mt.image !== undefined && layers[k] === null ? [mt.image] : [])));
    const means = await Promise.all(mesh.images.map(async (_, i) => (flatImages.has(i) ? meanColour(await bytesOf(i)) : null)));
    // (a picture missing — not in the KMZ, not on its server, unreadable —: its material's own colour, said)
    for (const m of missing) this.g.noteOn(sourceId, `models: picture ${m} missing (drawn in its material's colour)`);
    if (this.meshes.picture && flatImages.size > missing.size)
      this.g.noteOn(sourceId, "models: pictures over the pass's 64 drawn flat (their mean colour)");
    // (cut-out and transparent materials: cut, or faded by a dither the scene's history averages — model-mesh.ts alphaWord —; with
    // vertex colours, opaque)
    if (mesh.col && mesh.materials.some((mt, k) => (mt.blend || mt.cutoff !== undefined) && layers[k] === null))
      this.g.noteOn(sourceId, "models: transparent vertex-coloured materials drawn opaque");
    for (const n of mesh.notes) this.g.noteOn(sourceId, `models: ${n}`);
    return { mesh, layers, means };
  }

  private async make(f: GisFeature, key: string, stamp: unknown = null, now = 0) {
    const prev = this.states.get(key);
    let anim: ModelAnim | undefined;
    try {
      let verts: Float32Array, idx: Uint32Array;
      let r = 1;
      let h: number | undefined;
      let rings: [number, number][][] | undefined;
      let footMask: [number, number][] | undefined;
      let scan = false;
      let reach: { lo: Vec3; hi: Vec3 } | undefined;
      const model = (f as GisFeature & { model?: FeatureModel }).model;
      let src = prev?.state === "ready" ? prev.src : undefined;
      if (model) {
        src ??= await this.readSource(f, model, key);
        const { mesh, layers, means } = src;
        const a = this.anchor(f);
        if (!a) throw new Error("no place");
        // a model on the ground (or over it by its Location's height): its anchor frozen on this ground, made again on finer
        // ground; one standing on its origin has its foot lowered to the ground at its own place, under it by the skirt
        const z = f.geom?.type === "Point" ? (f.geom.c[2] ?? 0) : 0;
        const onGround = f.alt !== "absolute" && f.alt !== "ellipsoid";
        const standing = onGround && (f.alt !== "relativeToGround" || Math.abs(z) < 0.5);
        if (onGround) h = a.h;
        const fig = bodyFigure(this.g.bodyOf(f.layerId));
        const k = Math.cos(a.lat * D);
        const ground = standing
          ? (e: number, n: number) => this.G.ground(a.lat + n / fig.a / D, a.lon + e / (fig.a * k) / D, fig.id) - a.h
          : undefined;
        r = Math.hypot(...mesh.max.map((v, i) => v - mesh.min[i]!)) * Math.max(...model.pose.scale);
        // (its vertices made once — off the thread: model-work.ts —, its foot put on this ground each time — footOnGround —; the pass
        // handed a copy: its levels of detail made from it in their worker)
        src.core ??= await this.work.verts(mesh, { pose: model.pose, means, layers });
        const core = src.core;
        if (ground) footOnGround(core, ground);
        verts = core.verts.slice();
        idx = core.idx;
        // (its outline on the ground: the hull of its vertices seen from above — the made one's, east and north —; its anchor's
        // east, north as places)
        const o = core.outline ?? new Float32Array();
        const hull: [number, number][] = [];
        for (let i = 0; i + 1 < o.length; i += 2) hull.push([o[i]!, o[i + 1]!]);
        const toPlace = ([e, n]: [number, number]): [number, number] => [a.lon + e / (fig.a * k) / D, a.lat + n / fig.a / D];
        rings = [hull.map(toPlace)];
        // (PLAN-DRONE-AAA D4: a drone scan's own footprint — its pieces, as the workshop drew them —, not its mesh's hull: an ODM site
        // in six pieces masked every building between them)
        const scanFeet = await this.g.scanFootprint(f.id);
        if (scanFeet) {
          rings = scanFeet;
          scan = true;
        }
        if (standing && f.props.building_mask === "foot") {
          const feet = Array.from(core.foot, (i): [number, number] => [-verts[i * SHIP_FLOATS]!, verts[i * SHIP_FLOATS + 2]!]);
          footMask = convexHull(feet).map(toPlace);
        }
        // (G4-3D, animations: its nodes and clips — the groups' rest inverses, the axes to the instance's —, its parts' reach over its
        // clips as its bounds)
        if (mesh.anim) {
          const A = mesh.anim;
          anim = { A, restInv: restInverses(A), axes: poseAxes(model.pose) };
          const boxes: ({ lo: number[]; hi: number[] } | null)[] = A.groups.map(() => null);
          for (let i = 0; i < verts.length; i += 10) {
            const m = verts[i + 6]!;
            const grp = isGisMaterial(m) ? Math.floor(verts[i + 7]! / 8) : 0;
            if (grp < 1 || grp > boxes.length) continue;
            const b = (boxes[grp - 1] ??= { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] });
            for (let c = 0; c < 3; c++) (b.lo[c] = Math.min(b.lo[c]!, verts[i + c]!)), (b.hi[c] = Math.max(b.hi[c]!, verts[i + c]!));
          }
          const R = animReach(A, anim.restInv, anim.axes, boxes);
          // (between its samples a curve may go a little further: a margin of 5 % of the reach)
          if (R) {
            const pad = 0.05 * Math.hypot(R.hi[0] - R.lo[0], R.hi[1] - R.lo[1], R.hi[2] - R.lo[2]);
            reach = { lo: R.lo.map((v) => v - pad) as Vec3, hi: R.hi.map((v) => v + pad) as Vec3 };
          }
        }
      } else {
        ({ verts, idx, r, h } = this.extruded(f));
        const g = f.geom!;
        const polys = g.type === "Polygon" ? [g.c] : g.type === "Multi" ? g.g.flatMap((q) => (q.type === "Polygon" ? [q.c] : [])) : [];
        rings = polys.map((p) => p[0]!.map((c) => [c[0]!, c[1]!] as [number, number]));
      }
      if (!idx.length) throw new Error("nothing to draw");
      // (removed meanwhile: not drawn)
      if (!this.states.has(key)) return;
      // (its heights about its anchor: the craft's layout's y)
      let top = -Infinity,
        low = Infinity;
      for (let i = 1; i < verts.length; i += 10) {
        top = Math.max(top, verts[i]!);
        low = Math.min(low, verts[i]!);
      }
      this.meshes.setDynamicMesh(key, verts, idx, reach);
      if (reach) r = Math.max(r, Math.hypot(...reach.lo), Math.hypot(...reach.hi));
      this.states.set(key, { state: "ready", key, r, stamp, at: now, h, src, rings, footMask, scan, top, low, anim });
      this.stats.made++;
    } catch (e) {
      this.states.set(key, { state: "error", why: (e as Error).message });
      this.stats.failed++;
      this.g.noteOn(f.layerId.slice(0, f.layerId.indexOf("/")), `a 3D object not drawn (${f.name || f.id}: ${(e as Error).message})`);
      return;
    }
    if (anim && (prev?.state !== "ready" || !prev.anim)) this.g.animationReady(f.id);
  }

  /** An extruded polygon's mesh about its anchor (its first corner on the ground). */
  private extruded(f: GisFeature): { verts: Float32Array; idx: Uint32Array; r: number; h: number } {
    const g = f.geom!;
    const polys =
      g.type === "Polygon" ? [g.c] : g.type === "Multi" ? g.g.filter((q) => q.type === "Polygon").map((q) => q.c as number[][][]) : [];
    const fig = bodyFigure(this.g.bodyOf(f.layerId));
    const a = this.anchor(f)!;
    const k = Math.cos(a.lat * D);
    const parts: { verts: Float32Array; idx: Uint32Array }[] = [];
    let r = 1;
    for (const rings of polys) {
      const en = rings.map((ring) => ring.map((p) => [(p[0]! - a.lon) * D * fig.a * k, (p[1]! - a.lat) * D * fig.a] as [number, number]));
      const heightOf = (p: number[]) => {
        const z = p[2] ?? 0;
        if (f.alt === "relativeToGround") return this.G.ground(p[1]!, p[0]!, fig.id) + z - a.h;
        if (f.alt === "absolute") return z + (this.G.geoid(p[1]!, p[0]!, fig.id) ?? 0) - a.h;
        return z - a.h;
      };
      const top = rings.map((ring) => ring.map(heightOf));
      const ground = (ri: number, j: number) => this.G.ground(rings[ri]![j]![1]!, rings[ri]![j]![0]!, fig.id) - a.h;
      const colour = parseRgba(f.style.fill) ?? [0.8, 0.8, 0.8];
      parts.push(extrudedVerts(en, top, ground, colour, FOOT_SKIRT_M));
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
    return { verts, idx, r, h: a.h };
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

  /** (DS14) No object drawn this frame — the GIS hidden (« GIS data » off with a craft flown): the last frame's counts let go, as
   *  instances() would have left them; before, `stats.drawn` kept saying the tower drawn after it was hidden (e2e title-drone). */
  none() {
    this.stats.drawn = 0;
    this.placed = [];
    this.masks = [];
    this.maskOverlap = [];
    for (const P of this.players.values()) P.drawn = false;
  }

  /** The shown 3D objects within `reach` [m] of the view, nearest first, at most `max`: their instances. */
  instances(V: ModelView, o: { reach?: number; max?: number } = {}): ModelInstance[] {
    const reach = o.reach ?? 20_000; // (the craft's pass drawn for others within 20 km: renderer.craftsShown)
    // (the pass draws 40 instances in all — ship.ts MAX_INST —, the traffic's and the approach lights' among them)
    const max = o.max ?? 24;
    const fig = bodyFigure(V.body ?? this.g.body);
    const near: { f: GisFeature; key: string; o: Vec3; d: number; a: { lat: number; lon: number; h: number } }[] = [];
    for (const f of this.g.shownFeatures()) {
      if (!GisModels.is(f)) continue;
      const a = this.anchor(f);
      if (!a) continue;
      const q = geodeticToCart(fig.a, fig.f, a.lat * D, a.lon * D, a.h);
      const rel: Vec3 = [q[0] - V.p0[0], q[1] - V.p0[1], q[2] - V.p0[2]];
      const d = Math.hypot(...rel);
      if (d > reach) continue;
      near.push({ f, key: `gis:${f.id}`, o: rel, d, a });
    }
    near.sort((x, y) => x.d - y.d);
    const out: ModelInstance[] = [];
    // (G4-3D, animations: the game's clock since the last frame — none while paused)
    const now = V.now ?? 0;
    const dt = this.lastNow === null || V.paused ? 0 : Math.max(0, (now - this.lastNow) / 1000);
    this.lastNow = now;
    for (const P of this.players.values()) P.drawn = false;
    for (const n of near.slice(0, max)) {
      const s = this.states.get(n.key);
      if (!s) {
        this.states.set(n.key, { state: "loading" });
        void this.make(n.f, n.key, V.ground ?? null, V.now ?? 0);
        continue;
      }
      if (s.state !== "ready") continue;
      // (a new renderer — the device recreated —: its meshes gone, made again)
      if (!this.meshes.hasDynamic(n.key)) {
        this.states.delete(n.key);
        continue;
      }
      // an object on the ground stands on the ground it was made on: finer relief come (its revision changed, 2 s on — the
      // tiles land in bursts), made again on it (a model not read again), drawn as before meanwhile — the skirt covers the
      // difference
      if (s.h !== undefined) {
        if (s.stamp !== (V.ground ?? null) && !s.again && (V.now ?? 0) - s.at > 2000) {
          s.again = true;
          void this.make(n.f, n.key, V.ground ?? null, V.now ?? 0);
        }
        const q = geodeticToCart(fig.a, fig.f, n.a.lat * D, n.a.lon * D, s.h);
        n.o = [q[0] - V.p0[0], q[1] - V.p0[1], q[2] - V.p0[2]];
        n.a = { ...n.a, h: s.h };
      }
      const [e, no, up] = enuAxes(n.a.lat, n.a.lon);
      const left: Vec3 = [-e[0], -e[1], -e[2]];
      const nodes = s.anim ? this.pose(n.f, s.anim, dt, n.d) : undefined;
      out.push({ id: n.key, rel: V.toCam(n.o), axes: [V.toCam(left), V.toCam(up), V.toCam(no)], hidden: false, far: true, nodes });
    }
    this.stats.drawn = out.length;
    this.placed = near.filter((n) => out.some((o) => o.id === n.key)).map((n) => ({ id: n.f.id, lat: n.a.lat, lon: n.a.lon, h: n.a.h }));
    // (the objects standing on the ground among those drawn: their outlines mask the game's buildings under them — a drone scan too,
    // though placed by its absolute height: it stands on the ground it was made from)
    this.masks = [];
    this.maskOverlap = [];
    for (const n of near) {
      const s = this.states.get(n.key);
      if (s?.state !== "ready" || (s.h === undefined && !s.scan) || !out.some((o) => o.id === n.key)) continue;
      if (n.f.props.building_mask === "foot") {
        if (s.footMask && s.footMask.length >= 3) {
          this.masks.push(s.footMask);
          this.maskOverlap.push(false);
        }
      } else if (n.f.props.building_mask !== "off" && s.rings) {
        this.masks.push(...s.rings);
        this.maskOverlap.push(...s.rings.map(() => !!s.scan));
      }
    }
    return out;
  }

  /** an animated object's player (made at its first showing: the player's settings kept with the project, else its attributes) */
  private playerOf(f: GisFeature, A: GisAnimation) {
    let P = this.players.get(f.id);
    if (!P || P.p.clips !== A.clips) {
      const kept = this.g.animations[f.id];
      const p = new AnimPlayer(A.clips, kept ?? animFromProps(f.props, A.clips));
      // (a kept clip no longer in the model: all of them)
      if (p.set.clip !== null && p.set.clip >= A.clips.length) p.set.clip = null;
      P = { p, nodes: null, at: -1, drawn: false, posed: 0 };
      this.players.set(f.id, P);
    }
    return P;
  }

  /** (G4-3D, animations) an object's groups' maps this frame: its clock stepped, its trigger read; made again when its time changed */
  private pose(f: GisFeature, M: ModelAnim, dt: number, d: number): Float32Array {
    const P = this.playerOf(f, M.A);
    P.drawn = true;
    P.p.step(dt, { near: d <= P.p.set.near, selected: this.g.selected === f.id });
    if (!P.nodes || P.at !== P.p.set.t) {
      P.nodes = instanceMaps(groupMaps(M.A, P.p.times(), M.restInv), M.axes);
      P.at = P.p.set.t;
      P.posed++;
    }
    return P.nodes;
  }

  /** (G4-3D, animations) the animated objects shown and made — `__bh.gis.animations`, the card —: one's, or all of them */
  animations(featureId?: string): AnimRow[] {
    const out: AnimRow[] = [];
    for (const [key, s] of this.states) {
      if (s.state !== "ready" || !s.anim) continue;
      const id = key.slice(4);
      if (featureId !== undefined && id !== featureId) continue;
      const f = this.g.features.get(id);
      if (!f) continue;
      const P = this.playerOf(f, s.anim.A);
      const fromProps = Object.keys(animFromProps(f.props, s.anim.A.clips)).length > 0;
      out.push({
        id,
        name: f.name,
        clips: s.anim.A.clips.map((c) => ({ name: c.name, duration: +c.duration.toFixed(4) })),
        groups: s.anim.A.groups.length,
        settings: { ...P.p.set },
        from: this.g.animations[id] ? "player" : fromProps ? "attributes" : "default",
        running: P.p.running,
        drawn: P.drawn,
        posed: P.posed,
      });
    }
    return out;
  }

  /**
   * (G4-3D, animations) An object's animations set — its clip (an index or a name; null all), mode, speed, trigger, `near` [m], played
   * or paused, its time [s]; `restart`: back to its start; `reset`: its own settings again (its attributes, the defaults) —, kept with
   * the project: its row, or why not.
   */
  animate(featureId: string, patch: Record<string, unknown> & { restart?: boolean; reset?: boolean }): AnimRow | string {
    const s = this.states.get(`gis:${featureId}`);
    const f = this.g.features.get(featureId);
    if (!f) return "no such feature";
    if (s?.state !== "ready") return "not made yet (show it, look at it)";
    if (!s.anim) return "no animation in this object";
    const P = this.playerOf(f, s.anim.A);
    if (patch.reset) {
      this.g.keepAnimation(featureId, null);
      this.players.delete(featureId);
      return this.animations(featureId)[0]!;
    }
    const { restart, reset: _r, ...rest } = patch;
    const p = animPatch(rest, s.anim.A.clips);
    if (typeof p === "string") return p;
    Object.assign(P.p.set, p);
    if (restart) P.p.set.t = 0;
    // (a clip or mode changed: its time from its start, unless given)
    else if ((p.clip !== undefined || p.mode !== undefined) && p.t === undefined) P.p.set.t = 0;
    this.g.keepAnimation(featureId, { ...P.p.set });
    return this.animations(featureId)[0]!;
  }

  /** A shown object's extent once made (its outline, its heights over the ellipsoid), null before. */
  extent(featureId: string): ObjectExtent | null {
    const s = this.states.get(`gis:${featureId}`);
    const f = this.g.features.get(featureId);
    if (s?.state !== "ready" || !s.rings || !f) return null;
    const h = s.h ?? this.anchor(f)?.h;
    if (h === undefined) return null;
    return { rings: s.rings, hLow: h + (s.low ?? 0), hHigh: h + (s.top ?? 0) };
  }

  /** The object a drawn instance is (the craft's pass's instance key — `gis:<feature>#n`): its feature, null when not ours. */
  static featureOfInstance(key: string | null | undefined): string | null {
    if (!key?.startsWith("gis:")) return null;
    const i = key.lastIndexOf("#");
    return key.slice(4, i < 0 ? undefined : i);
  }

  /** Forgets the objects (a source removed or read again: made again when shown). */
  reset() {
    this.states.clear();
    this.players.clear();
  }

  /** Forgets the objects whose feature is gone (a source removed: its meshes made again if it comes back, read anew). */
  prune() {
    for (const k of [...this.states.keys()])
      if (!this.g.features.has(k.slice(4))) {
        this.states.delete(k);
        this.meshes.dropDynamic?.(k);
        this.players.delete(k.slice(4));
      }
  }
}

/** A CSS rgba()/rgb() colour → linear RGB, or null. */
function parseRgba(s: string | undefined): number[] | null {
  const m = s?.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/);
  return m ? [m[1], m[2], m[3]].map((v) => (Number(v) / 255) ** 2.2) : null;
}
