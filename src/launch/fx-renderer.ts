// The drawing of a launch's effects (src/launch/fx.ts; src/shaders/launch-fx.wgsl): its passes, made and compiled when a pad's effects are
// first asked for — nothing of it exists in a flight that sees no launch. The smoke marched at half the image's resolution, kept from
// frame to frame, laid over the scene after the image's own history and before its glow (renderer.ts encodePost).
import shader from "../shaders/launch-fx.wgsl" with { type: "text" };
import { flameShape, KICK_SEEN, type LaunchFx, puffAt, type PuffNow, windAloft } from "./fx";
import type { V3 } from "./layout";

/** what the controller hands the renderer: the effects, the view's place and axes in the pad's frame */
export interface LaunchFxFrame {
  fx: LaunchFx;
  /** another player's launch: its slot (none, null: ours) — its flames are these, not its jets' */
  of?: number | null;
  /** the view's place [m], the camera's axes, in the pad's frame */
  at: V3;
  right: V3;
  up: V3;
  fwd: V3;
  /** the sea's height in the pad's frame, under the pad [m] */
  sea: number;
}
/** what the renderer adds: its lens, its light, its targets */
export interface LaunchFxView {
  /** the eye from the view's place, on the camera's axes [m] */
  eye: readonly number[];
  fov: number;
  pre: number;
  /** a candela a square metre in the image's units, the pre-exposure in */
  nit: number;
  mPerM: number;
  /** the camera's axes on the light probe's (rows: x, y, z) */
  probe: readonly (readonly number[])[];
  /** towards the key light, on the camera's axes */
  key: readonly number[] | null;
  /** nothing drawn nor lit nearer than this [m]: the cabin the eye is in */
  near: number;
  sh: GPUBuffer;
  /** the pad's floodlights on it now [lux] */
  flood: number;
  /** the craft's image over the scene (ship.ts ShipTarget.resolved) and its box there; null: none drawn */
  craft: { image: GPUTexture; rect: readonly number[] } | null;
  depth: GPUBuffer;
  depthSize: readonly [number, number];
  /** the sky's clouds as marched this frame, at half the size: their light and cover, their distance (depth's unit); null: none */
  clouds: readonly [GPUTexture, GPUTexture] | null;
  /** the water's record of its facets (trace.wgsl seaFacet: the flames mirrored in it); null: none drawn by those kernels */
  water: GPUTexture | null;
  /** what has taken the flames' light as it was drawn (SOHO's rocket): its box's coverage (y), its place in the image; null: nothing */
  lit?: { depth: GPUTexture; rect: readonly [number, number, number, number] } | null;
}

const VOX = [128, 128, 40] as const;
const LIGHT = [64, 64, 20] as const;
const ATLAS = 8;
const MAX_PUFFS = 900;
const MAX_CUTS = 24_000;
const MAX_ITEMS = 420;
/** the points a trail fades over once its flames are out */
const TRAIL_TAIL = 6;
const TILE = 8;
const MAX_LIST = 90_000;
const PUFF_F = 12;
const ITEM_F = 24;
const UNI_F = 4 * (18 + 8 + 2 + 4 + 1);
const SPARKS = 900;
const ICE = 260;

const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const lin = (a: readonly number[], x: number, b: readonly number[], y: number, c: readonly number[], z: number): V3 =>
  [0, 1, 2].map((i) => a[i]! * x + b[i]! * y + c[i]! * z) as V3;
const unit = (a: readonly number[]): V3 => {
  const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};

interface Size {
  w: number;
  h: number;
  color: [GPUTexture, GPUTexture, GPUTexture];
  dist: GPUTexture;
  /** the flames' light on the far ground */
  far: GPUTexture;
}

interface Pipes {
  noise: GPUComputePipeline;
  splat: GPURenderPipeline;
  resolve: GPUComputePipeline;
  light: GPUComputePipeline;
  march: GPUComputePipeline;
  history: GPUComputePipeline;
  comp: GPURenderPipeline;
  far: GPUComputePipeline;
  sea: GPURenderPipeline;
  edge: GPURenderPipeline;
  spark: GPURenderPipeline;
}

export class LaunchFxRenderer {
  private p: Pipes | null = null;
  /** (a measure's lever) the flames not mirrored in the water */
  seaOff = false;
  private hurry = false;
  private pending = false;
  private failed = false;
  private uni!: GPUBuffer;
  private puffBuf!: GPUBuffer;
  private cutBuf!: GPUBuffer;
  private itemBuf!: GPUBuffer;
  private tileBuf!: GPUBuffer;
  private noise!: GPUTexture;
  private atlas!: [GPUTexture, GPUTexture];
  private vol!: [GPUTexture, GPUTexture];
  private light!: GPUTexture;
  /** (a clear sky's clouds) */
  private sky!: [GPUTexture, GPUTexture];
  private wrap!: GPUSampler;
  private clamp!: GPUSampler;
  private noiseMade = false;
  private size: Size | null = null;
  private turn = 0;
  private frame = 0;
  private last: { cam: V3; right: V3; up: V3; fwd: V3; tx: number; ty: number; at: number; fx: LaunchFx } | null = null;
  /** the eye in the pad's frame, last drawn */
  get eye(): V3 | null {
    return this.last?.cam ?? null;
  }
  private U = new Float32Array(UNI_F);
  private puffs = new Float32Array(MAX_PUFFS * PUFF_F);
  private cuts = new Uint32Array(MAX_CUTS);
  private items = new Float32Array(MAX_ITEMS * ITEM_F);
  private lists = new Uint32Array(MAX_LIST);
  /** the last frame's figures (the tests', the profiler's) */
  stats = { puffs: 0, cuts: 0, items: 0, listed: 0, voxel: 0 };

  constructor(private device: GPUDevice) {}

  /** its pipelines compiled: until then the frame goes without */
  get ready() {
    return !!this.p;
  }
  /** Compiled: `ahead`, minutes before a launch, one after another — asked together, eleven at once held kerr-mini's image 0.6 s, its caches
   *  empty —; else what is left at once. */
  prepare(ahead = false) {
    if (!ahead) this.hurry = true;
    if (this.p || this.pending || this.failed) return;
    this.pending = true;
    const d = this.device;
    const module = d.createShaderModule({ code: shader, label: "launch effects" });
    const comp = (entryPoint: string) =>
      d.createComputePipelineAsync({ label: `launch: ${entryPoint}`, layout: "auto", compute: { module, entryPoint } });
    const over: GPUBlendState = {
      color: { srcFactor: "one", dstFactor: "src-alpha", operation: "add" },
      alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
    };
    const sum: GPUBlendState = { color: { srcFactor: "one", dstFactor: "one" }, alpha: { srcFactor: "one", dstFactor: "one" } };
    const draw = (vs: string, fs: string, blend: GPUBlendState, n = 1, topology: GPUPrimitiveTopology = "triangle-list") =>
      d.createRenderPipelineAsync({
        label: `launch: ${fs}`,
        layout: "auto",
        vertex: { module, entryPoint: vs },
        fragment: { module, entryPoint: fs, targets: Array.from({ length: n }, () => ({ format: "rgba16float" as const, blend })) },
        primitive: { topology },
      });
    const dim: GPUBlendState = {
      color: { srcFactor: "zero", dstFactor: "src-alpha", operation: "add" },
      alpha: { srcFactor: "zero", dstFactor: "src-alpha", operation: "add" },
    };
    const each: { [K in keyof Pipes]: () => Promise<Pipes[K]> } = {
      noise: () => comp("noiseMain"),
      splat: () => draw("splatVs", "splatFs", sum, 2, "triangle-strip"),
      resolve: () => comp("resolveMain"),
      light: () => comp("lightMain"),
      march: () => comp("marchMain"),
      history: () => comp("historyMain"),
      comp: () => draw("litVs", "compFs", over),
      far: () => comp("farMain"),
      sea: () => draw("seaVs", "seaFs", { color: sum.color, alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" } }),
      edge: () => draw("compVs", "edgeFs", dim),
      spark: () => draw("sparkVs", "sparkFs", over, 1, "triangle-strip"),
    };
    const all = async () => {
      const got: Record<string, Promise<unknown>> = {};
      for (const [k, start] of Object.entries(each)) {
        got[k] = start();
        if (!this.hurry) await got[k];
      }
      const done = await Promise.all(Object.values(got));
      return Object.fromEntries(Object.keys(got).map((k, i) => [k, done[i]])) as unknown as Pipes;
    };
    all().then(
      (p) => {
        this.make();
        this.p = p;
        this.pending = false;
      },
      (e) => {
        this.failed = true;
        this.pending = false;
        console.error("launch effects:", e);
      },
    );
  }

  private make() {
    const d = this.device;
    const buf = (size: number, usage: number) => d.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST, label: "launch effects" });
    this.uni = buf(UNI_F * 4, GPUBufferUsage.UNIFORM);
    this.puffBuf = buf(this.puffs.byteLength, GPUBufferUsage.STORAGE);
    this.cutBuf = buf(this.cuts.byteLength, GPUBufferUsage.STORAGE);
    this.itemBuf = buf(this.items.byteLength, GPUBufferUsage.STORAGE);
    this.tileBuf = buf(this.lists.byteLength, GPUBufferUsage.STORAGE);
    const T = GPUTextureUsage;
    const tex3 = (size: readonly number[], format: GPUTextureFormat) =>
      d.createTexture({ size: [...size], dimension: "3d", format, usage: T.STORAGE_BINDING | T.TEXTURE_BINDING, label: "launch volume" });
    this.noise = tex3([64, 64, 64], "rgba8unorm");
    this.vol = [tex3(VOX, "rgba16float"), tex3(VOX, "rgba16float")];
    this.light = tex3(LIGHT, "rgba16float");
    const atlas = () =>
      d.createTexture({
        size: [VOX[0] * ATLAS, VOX[1] * Math.ceil(VOX[2] / ATLAS)],
        format: "rgba16float",
        usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING,
        label: "launch atlas",
      });
    this.atlas = [atlas(), atlas()];
    const none = d.createTexture({ size: [1, 1], format: "rgba32float", usage: T.TEXTURE_BINDING, label: "launch: no cloud" });
    this.sky = [none, none];
    this.wrap = d.createSampler({
      addressModeU: "repeat",
      addressModeV: "repeat",
      addressModeW: "repeat",
      magFilter: "linear",
      minFilter: "linear",
    });
    this.clamp = d.createSampler({ magFilter: "linear", minFilter: "linear" });
  }

  private sized(w: number, h: number): Size {
    if (this.size?.w === w && this.size.h === h) return this.size;
    const S = this.size;
    if (S) for (const t of [...S.color, S.dist, S.far]) t.destroy();
    const usage = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING;
    const c = () => this.device.createTexture({ size: [w, h], format: "rgba16float", usage, label: "launch smoke" });
    this.last = null;
    return (this.size = {
      w,
      h,
      color: [c(), c(), c()],
      far: c(),
      dist: this.device.createTexture({ size: [w, h], format: "rg32float", usage, label: "launch smoke's distance" }),
    });
  }

  /** The volume's box about the puffs: its low corner, a voxel's width and height — in steps, so it does not breathe. */
  private box(P: readonly PuffNow[]): { lo: V3; w: number; h: number } {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const q of P)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k]!, q.p[k]! - q.r);
        hi[k] = Math.max(hi[k]!, q.p[k]! + q.r);
      }
    const step = (x: number, least: number) => least * 1.25 ** Math.ceil(Math.log(Math.max(x, least) / least) / Math.log(1.25));
    const w = step(Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!) / (VOX[0] - 4), 1.6);
    const h = step((hi[2]! - lo[2]!) / (VOX[2] - 3), 1.6);
    // (its corner on its own voxels' grid)
    const at = (k: number, v: number, n: number) => Math.floor(((lo[k]! + hi[k]!) / 2 - (n * v) / 2) / v) * v;
    return { lo: [at(0, w, VOX[0]), at(1, w, VOX[1]), Math.floor((lo[2]! - h) / h) * h], w, h };
  }

  /** `targets`: the image before its glow is made, and the one shown when it is another. */
  encode(
    enc: GPUCommandEncoder,
    F: LaunchFxFrame,
    V: LaunchFxView,
    targets: readonly GPUTexture[],
    pass: (name: string) => GPUComputePassDescriptor,
  ) {
    this.prepare();
    const p = this.p;
    if (!p || !targets.length) return;
    const d = this.device;
    const { fx } = F;
    const I = fx.input;
    if (!I || fx.still) {
      this.last = null;
      return;
    }
    const cam = lin(F.right, V.eye[0]!, F.up, V.eye[1]!, F.fwd, V.eye[2]!).map((x, i) => x + F.at[i]!) as V3;
    const ty = Math.tan((V.fov * Math.PI) / 360),
      tx = (ty * targets[0]!.width) / targets[0]!.height;
    const S = this.sized(Math.ceil(V.depthSize[0] / 2), Math.ceil(V.depthSize[1] / 2));

    // ---- the puffs, their volume, the slices each one crosses
    const now: PuffNow[] = [];
    for (const q of fx.puffs) {
      const n = puffAt(q, fx.t, I.wind, fx.ground);
      if (n && n.sig > 1e-4 && now.length < MAX_PUFFS) now.push(n);
    }
    let cuts = 0;
    let B: ReturnType<LaunchFxRenderer["box"]> | null = null;
    if (now.length) {
      B = this.box(now);
      now.forEach((q, i) => {
        this.puffs.set([...q.p, q.r, ...q.v, q.sig, q.heat, q.steam, q.seed, q.seed * 6.3 + q.r * 0.012], i * PUFF_F);
        const k0 = Math.max(0, Math.ceil((q.p[2] - q.r - B!.lo[2]) / B!.h - 0.5)),
          k1 = Math.min(VOX[2] - 1, Math.floor((q.p[2] + q.r - B!.lo[2]) / B!.h - 0.5));
        for (let k = k0; k <= k1 && cuts < MAX_CUTS; k++) this.cuts[cuts++] = (i << 8) | k;
      });
      d.queue.writeBuffer(this.puffBuf, 0, this.puffs, 0, now.length * PUFF_F);
      if (cuts) d.queue.writeBuffer(this.cutBuf, 0, this.cuts, 0, cuts);
    }

    // ---- the trail, the flames, the water: front to back
    const list = this.gather(fx, cam);
    list.forEach((it, i) => this.items.set(it.f, i * ITEM_F));
    if (list.length) d.queue.writeBuffer(this.itemBuf, 0, this.items, 0, list.length * ITEM_F);
    const tw = Math.ceil(S.w / TILE),
      th = Math.ceil(S.h / TILE);
    const listed = this.bin(list, cam, F, tx, ty, S, tw, th);
    d.queue.writeBuffer(this.tileBuf, 0, this.lists, 0, listed);

    // ---- the flames' light
    const lights = fx.lights();

    const probe = (c: number): V3 => {
      // (a pad's axis on the camera's, then on the probe's)
      const e = [F.right[c]!, F.up[c]!, F.fwd[c]!];
      return lin(V.probe[0]!, e[0]!, V.probe[1]!, e[1]!, V.probe[2]!, e[2]!);
    };
    const key = V.key ? unit(lin(F.right, V.key[0]!, F.up, V.key[1]!, F.fwd, V.key[2]!)) : ([0.3, 0.2, 0.93] as V3);
    const L = this.last;
    const now0 = performance.now();
    // (another launch, a cut of the camera, a second without a frame: from this image alone)
    const kept =
      !!L &&
      L.fx === fx &&
      now0 - L.at < 1000 &&
      Math.hypot(cam[0] - L.cam[0], cam[1] - L.cam[1], cam[2] - L.cam[2]) < 400 &&
      dot(L.fwd, F.fwd) > 0.8;
    const out = targets[targets.length - 1]!;
    const U = this.U;
    const v4 = (i: number, a: readonly number[], w: number) => U.set([a[0]!, a[1]!, a[2]!, w], 4 * i);
    v4(0, cam, fx.t);
    v4(1, F.right, tx);
    v4(2, F.up, ty);
    v4(3, F.fwd, V.pre);
    U.set([S.w, S.h, V.depthSize[0], V.depthSize[1]], 16);
    v4(5, B?.lo ?? [0, 0, 0], B?.w ?? 1);
    v4(6, VOX, B?.h ?? 1);
    v4(7, probe(0), V.mPerM);
    v4(8, probe(1), V.nit);
    v4(9, probe(2), this.frame++ % 4096);
    v4(10, key, B ? 1 : 0);
    U.set([list.length, tw, th, kept ? 0.86 : 0], 44);
    v4(12, windAloft(I.wind, 60), fx.ground(220, 0));
    v4(13, L?.cam ?? cam, F.sea);
    v4(14, L?.right ?? F.right, L?.tx ?? tx);
    v4(15, L?.up ?? F.up, L?.ty ?? ty);
    v4(16, L?.fwd ?? F.fwd, V.flood);
    U.set([lights.length, V.near, out.width, out.height], 68);
    U.fill(0, 72, 72 + 32);
    lights.forEach((l, i) => U.set(l.slice(0, 4), 72 + 4 * i));
    U.set(fx.flow.fire ? [...fx.flow.fire, 1] : [1, 0.63, 0.34, 0], 104);
    const W = fx.spark;

    U.set([W?.from ?? 1e9, W?.to ?? 1e8, fx.shaken !== null && fx.t < fx.shaken + 16 ? fx.shaken : 1e9, fx.foot], 108);
    // (w: where the ice falls from — 0: the Shuttle's tank)
    const ice = fx.flow.ice;
    for (let i = 0; i < 4; i++) U.set([...(fx.flow.sparks[i] ?? [0, 0, 0]), ice?.[i] ?? 0], 112 + 4 * i);
    U.set(V.lit ? V.lit.rect : [0, 0, 0, 0], 128);
    d.queue.writeBuffer(this.uni, 0, U);
    this.last = { cam, right: F.right, up: F.up, fwd: F.fwd, tx, ty, at: now0, fx };
    this.stats = { puffs: now.length, cuts, items: list.length, listed, voxel: B?.w ?? 0 };

    // ---- the passes
    const bind = (pl: GPUComputePipeline | GPURenderPipeline, e: Record<number, GPUBuffer | GPUTexture | GPUSampler>) =>
      d.createBindGroup({
        layout: pl.getBindGroupLayout(0),
        entries: Object.entries(e).map(([k, r]) => ({
          binding: Number(k),
          resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? r.createView() : r,
        })),
      });
    const run = (name: string, pl: GPUComputePipeline, e: Record<number, GPUBuffer | GPUTexture | GPUSampler>, n: readonly number[]) => {
      const c = enc.beginComputePass(pass(name));
      c.setPipeline(pl);
      c.setBindGroup(0, bind(pl, e));
      c.dispatchWorkgroups(n[0]!, n[1]!, n[2] ?? 1);
      c.end();
    };
    if (!this.noiseMade) {
      this.noiseMade = true;
      run("launch: noise", p.noise, { 1: this.noise }, [16, 16, 16]);
    }
    if (B) {
      const rp = enc.beginRenderPass({
        label: "launch: puffs",
        colorAttachments: this.atlas.map((t) => ({
          view: t.createView(),
          loadOp: "clear" as const,
          storeOp: "store" as const,
          clearValue: [0, 0, 0, 0],
        })),
        timestampWrites: pass("launch: puffs").timestampWrites as GPURenderPassTimestampWrites | undefined,
      });
      if (cuts) {
        rp.setPipeline(p.splat);
        rp.setBindGroup(0, bind(p.splat, { 0: this.uni, 2: this.puffBuf, 3: this.cutBuf, 4: this.noise, 5: this.wrap }));
        rp.draw(4, cuts);
      }
      rp.end();
      run("launch: volume", p.resolve, { 0: this.uni, 6: this.atlas[0], 7: this.atlas[1], 8: this.vol[0], 9: this.vol[1] }, [
        VOX[0] / 8,
        VOX[1] / 8,
        VOX[2] / 4,
      ]);
      run("launch: smoke's light", p.light, { 0: this.uni, 10: this.vol[0], 12: this.light, 13: this.clamp }, [
        LIGHT[0] / 4,
        LIGHT[1] / 4,
        LIGHT[2] / 4,
      ]);
    }
    const g = [Math.ceil(S.w / 8), Math.ceil(S.h / 8)];
    run(
      "launch: smoke",
      p.march,
      {
        0: this.uni,
        4: this.noise,
        5: this.wrap,
        10: this.vol[0],
        11: this.vol[1],
        13: this.clamp,
        14: this.itemBuf,
        15: this.tileBuf,
        16: V.sh,
        17: V.depth,
        18: this.light,
        19: S.color[2],
        20: S.dist,
      },
      g,
    );
    const [a, b] = this.turn ? [S.color[1], S.color[0]] : [S.color[0], S.color[1]];
    this.turn ^= 1;
    run("launch: smoke's history", p.history, { 0: this.uni, 13: this.clamp, 19: a, 21: S.color[2], 22: S.dist, 23: b }, g);
    // (the craft's image as the display lays it over all: its edges behind the smoke, dimmed — not the cabin's, about the eye)
    if (V.craft && !V.near) {
      const [x, y, w, h] = V.craft.rect.map((v) => Math.max(0, Math.floor(v))) as [number, number, number, number];
      const W1 = Math.min(w, V.craft.image.width - x),
        H1 = Math.min(h, V.craft.image.height - y);
      if (W1 > 0 && H1 > 0) {
        const rp = enc.beginRenderPass({
          label: "launch: the craft's edges",
          colorAttachments: [{ view: V.craft.image.createView(), loadOp: "load", storeOp: "store" }],
          timestampWrites: pass("launch: the craft's edges").timestampWrites as GPURenderPassTimestampWrites | undefined,
        });
        rp.setPipeline(p.edge);
        rp.setBindGroup(0, bind(p.edge, { 0: this.uni, 17: V.depth, 22: S.dist, 24: a }));
        rp.setScissorRect(x, y, W1, H1);
        rp.draw(3);
        rp.end();
      }
    }
    const water = V.water ?? this.sky[0];
    run(
      "launch: far ground's light",
      p.far,
      { 0: this.uni, 13: this.clamp, 16: V.sh, 17: V.depth, 18: this.light, 27: water, 28: S.far },
      g,
    );
    const sparks = (W ? SPARKS : 0) + (fx.shaken !== null && fx.t < fx.shaken + 16 ? ICE : 0);
    targets.forEach((t, i) => {
      const rp = enc.beginRenderPass({
        label: "launch: over the scene",
        colorAttachments: [{ view: t.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: "load", storeOp: "store" }],
        timestampWrites: pass(i ? "launch: over the scene (shown)" : "launch: over the scene").timestampWrites as
          | GPURenderPassTimestampWrites
          | undefined,
      });
      rp.setPipeline(p.comp);
      const [c0, c1] = V.clouds ?? this.sky;
      rp.setBindGroup(
        0,
        bind(p.comp, {
          0: this.uni,
          13: this.clamp,
          16: V.sh,
          17: V.depth,
          18: this.light,
          22: S.dist,
          24: a,
          25: c0,
          26: c1,
          27: water,
          29: S.far,
          30: V.lit?.depth ?? this.sky[0],
        }),
      );
      rp.draw(3);
      if (lights.length && V.water && !this.seaOff) {
        rp.setPipeline(p.sea);
        rp.setBindGroup(0, bind(p.sea, { 0: this.uni, 10: this.vol[0], 13: this.clamp, 17: V.depth, 24: a, 25: c0, 26: c1, 27: water }));
        rp.draw(3);
      }
      // (over both images: the glow is made from the render's — on the shown one alone, at a render scale under 1, white streaks with no
      // halo and none of its orange, 27 Dec 2026)
      if (sparks) {
        rp.setPipeline(p.spark);
        rp.setBindGroup(0, bind(p.spark, { 0: this.uni, 16: V.sh, 17: V.depth, 22: S.dist, 24: a }));
        rp.draw(4, sparks === ICE ? ICE : sparks, 0, sparks === ICE ? SPARKS : 0);
      }
      rp.end();
    });
  }

  /** What is marched one by one, from the nearest: its record, its middle, its reach. */
  private gather(fx: LaunchFx, cam: V3): { f: number[]; c: V3; r: number; d: number }[] {
    const out: { f: number[]; c: V3; r: number; d: number }[] = [];
    const I = fx.input!;
    const push = (a: V3, ra: number, b: V3, rb: number, na: V3, sa: number, nb: V3, sb: number, k: number[], m: number[]) => {
      const c: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      const r = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2 + Math.max(ra, rb);
      out.push({
        f: [...a, ra, ...b, rb, ...na, sa, ...nb, sb, ...k, ...m],
        c,
        r,
        d: Math.hypot(c[0] - cam[0], c[1] - cam[1], c[2] - cam[2]),
      });
    };
    for (const c of I.collars ?? []) {
      if (!(c.level > 0.01)) continue;
      const b = c.at.map((x, k) => x + c.dir[k]! * c.length) as V3;
      push(c.at, c.r0 * 1.25, b, c.r1 * 1.25, c.dir, c.level, c.dir, c.level, [4, 0, c.length, c.level], [c.r0, c.r1, I.air, 0]);
    }
    for (const [i, f] of I.flames.entries()) {
      if (f.kind === "sep" && f.age !== undefined && f.age > 0.05) {
        // (its smoke: thrown the flame's way, spreading in air too thin to stop it)
        const a = f.age,
          k = Math.min(a / 0.7, 1) * Math.max(1 - a / KICK_SEEN, 0) ** 1.6;
        const l = 10 + 34 * a ** 0.7;
        const end = f.at.map((x, j) => x + f.dir[j]! * l) as V3;
        // (thinner as it swells; nothing left of it at its end — nor at its start: launch-fx.wgsl, the last 1 —: cut there while
        // still thick, it showed the flat faces of its cone — 29 Dec 2026)
        push(f.at, 1.2 + 5 * a, end, 5 + 16 * a, f.dir, (0.2 * k) / (1 + 2.5 * a), f.dir, 0, [0, i * 40, i * 40 + l, 1], [a, 0, I.air, 1]);
      }
      if (!(f.level > 0.02)) continue;
      const { len, r1 } = flameShape(f, I.air);
      const b = f.at.map((x, k) => x + f.dir[k]! * len) as V3;
      const start = f.kind === "ssme" ? Math.max(0, 1 - (fx.t - (fx.shaken ?? fx.t)) / 1.8) : 0;
      push(
        f.at,
        f.r * 1.45,
        b,
        r1 * 1.45 * (1 + 2.5 * start),
        f.dir,
        1,
        f.dir,
        start,
        [f.kind === "ssme" ? 2 : 1, 0, len, f.level],
        // (w: kerosene's soot, a yellower flame)
        [f.r, 0.37 + i * 0.61, I.air, f.kind === "kero" ? 1 : 0],
      );
    }
    const T = fx.trailNow(MAX_ITEMS - 180);
    // (the flames out, the trail ends in the open: thinned to nothing over its last points, not cut square)
    const tail = Math.min(TRAIL_TAIL, T.length);
    if (!I.flames.some((f) => f.kind !== "ssme" && f.kind !== "sep" && f.level > 0.02))
      for (let k = 0; k < tail; k++) T[T.length - 1 - k]!.sig *= k / tail;
    const tan = T.map((q, i) => {
      const a = T[Math.max(i - 1, 0)]!.p,
        b = T[Math.min(i + 1, T.length - 1)]!.p;
      return unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    });
    for (let i = 0; i + 1 < T.length; i++) {
      const [a, b] = [T[i]!, T[i + 1]!];
      if (a.sig + b.sig < 2e-4) continue;
      push(a.p, a.r, b.p, b.r, tan[i]!, a.sig, tan[i + 1]!, b.sig, [0, a.s, b.s, 1], [a.age, 0, I.air, 0]);
    }
    const W = fx.water;
    if (W) {
      // (the valves open over two seconds, close over three)
      const on = Math.min((fx.t - W.from) / 2.2, 1) * (W.to === null ? 1 : Math.max(1 - (fx.t - W.to) / 3, 0));
      if (on > 0.02)
        for (const [i, w] of fx.flow.water.entries()) {
          const n = 7;
          const at = (u: number): V3 => [
            w.at[0] + (w.to[0] - w.at[0]) * u,
            w.at[1] + (w.to[1] - w.at[1]) * u,
            // (thrown a little up, falling)
            w.at[2] + (w.to[2] - w.at[2]) * u * u + 3.4 * on * u * (1 - u),
          ];
          for (let k = 0; k < n; k++) {
            const [u0, u1] = [(k / n) * on, ((k + 1) / n) * on];
            const [a, b] = [at(u0), at(u1)];
            const dir = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
            push(
              a,
              0.45 + 2.6 * u0,
              b,
              0.45 + 2.6 * u1,
              dir,
              1.5 * on * (1 - 0.6 * u0),
              dir,
              1.5 * on * (1 - 0.6 * u1),
              [3, u0 * 16, u1 * 16, on],
              [0, i * 1.7, 1, 0],
            );
          }
        }
    }
    out.sort((a, b) => a.d - b.d);
    if (out.length > MAX_ITEMS) out.length = MAX_ITEMS;
    return out;
  }

  /** Each tile's items, nearest first: the ones whose sphere shows in it. Returns how many words were written. */
  private bin(
    list: readonly { c: V3; r: number; d: number }[],
    cam: V3,
    F: LaunchFxFrame,
    tx: number,
    ty: number,
    S: Size,
    tw: number,
    th: number,
  ): number {
    const L = this.lists;
    const n = tw * th;
    L.fill(0, 0, 2 * n);
    const R = list.map((it) => {
      const v = [it.c[0] - cam[0], it.c[1] - cam[1], it.c[2] - cam[2]];
      const z = dot(v, F.fwd);
      if (z < -it.r) return null;
      // (about the eye, or beside it: everywhere)
      if (z < it.r * 1.05) return it.d < it.r * 1.6 || z > -it.r ? [0, 0, tw - 1, th - 1] : null;
      const x = dot(v, F.right),
        y = dot(v, F.up);
      const near = z - it.r;
      const [x0, x1] = [Math.min((x - it.r) / near, (x - it.r) / (z + it.r)), Math.max((x + it.r) / near, (x + it.r) / (z + it.r))];
      const [y0, y1] = [Math.min((y - it.r) / near, (y - it.r) / (z + it.r)), Math.max((y + it.r) / near, (y + it.r) / (z + it.r))];
      const a = Math.floor(((0.5 + (0.5 * x0) / tx) * S.w) / TILE),
        b = Math.floor(((0.5 + (0.5 * x1) / tx) * S.w) / TILE),
        c = Math.floor(((0.5 - (0.5 * y1) / ty) * S.h) / TILE),
        e = Math.floor(((0.5 - (0.5 * y0) / ty) * S.h) / TILE);
      if (b < 0 || a >= tw || e < 0 || c >= th) return null;
      return [Math.max(a, 0), Math.max(c, 0), Math.min(b, tw - 1), Math.min(e, th - 1)];
    });
    let room = MAX_LIST - 2 * n;
    for (const [i, r] of R.entries()) {
      if (!r) continue;
      const cost = (r[2]! - r[0]! + 1) * (r[3]! - r[1]! + 1);
      // (too many to list: the farthest go)
      if (cost > room) {
        R[i] = null;
        continue;
      }
      room -= cost;
      for (let y = r[1]!; y <= r[3]!; y++) for (let x = r[0]!; x <= r[2]!; x++) L[2 * (y * tw + x) + 1]!++;
    }
    let at = 2 * n;
    for (let k = 0; k < n; k++) {
      L[2 * k] = at;
      at += L[2 * k + 1]!;
      L[2 * k + 1] = 0;
    }
    R.forEach((r, i) => {
      if (!r) return;
      for (let y = r[1]!; y <= r[3]!; y++)
        for (let x = r[0]!; x <= r[2]!; x++) {
          const k = 2 * (y * tw + x);
          L[L[k]! + L[k + 1]!++] = i;
        }
    });
    return at;
  }

  dispose() {
    if (!this.p) return;
    for (const t of [
      this.noise,
      this.sky[0],
      ...this.atlas,
      ...this.vol,
      this.light,
      ...(this.size ? [...this.size.color, this.size.dist] : []),
    ])
      t.destroy();
    for (const b of [this.uni, this.puffBuf, this.cutBuf, this.itemBuf, this.tileBuf]) b.destroy();
    this.p = null;
    this.size = null;
  }
}
