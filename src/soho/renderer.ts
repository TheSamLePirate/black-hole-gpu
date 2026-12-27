// SOHO's renderer: assets/soho/soho.bin (scripts/build-soho-model.ts) with soho.wgsl, as JWST's (jwst.ts; their common part in
// meshbox.ts): a 4× MSAA depth-tested box, composited into the linear HDR image before bloom.
//
// Its life cycle is JWST's: nothing on the GPU until it is approached (its module, its three pipelines — in the background —, its
// mesh), nothing drawn while it is under a pixel, all but the pipelines let go two minutes after it is left. Three levels of
// detail by its size on the image; its 2048² map from the Sun drawn again only when the Sun or a part has moved in its own frame:
// pointed at the Sun, never.
import atlasUrl from "../../assets/soho/atlas.bin" with { type: "file" };
import sohoUrl from "../../assets/soho/soho.bin" with { type: "file" };

import { compositeMeshBox, MESH_STRIDE, MeshBox, meshBoxPass, meshBoxPipelines, sphereBox, sphereRadiusPx } from "../meshbox";
import type { Vec3 } from "../physics";
import { LAUNCHER_GROUPS, LAUNCHER_PARTS, type LauncherPart } from "./launcher";
import { CENTAUR_REACH, SOHO_PARTS } from "./parts";
import { type CraftPose, PARTS_FLOATS, type SohoLook, writeLauncher, writeParts } from "./pose";

const STAMP = /* wgsl */ `
struct U { rect: vec4f, img: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> depth: array<f32>;
@group(0) @binding(2) var box: texture_2d<f32>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let q = vec2i(id.xy) + vec2i(u.rect.xy);
  if (any(id.xy >= textureDimensions(box)) || any(q < vec2i(0)) || any(q >= vec2i(u.img.xy))) { return; }
  let d = textureLoad(box, id.xy, 0);
  if (d.y < 0.5) { return; }
  let i = u32(q.y) * u32(u.img.x) + u32(q.x);
  depth[i] = min(depth[i], d.x / d.y / u.img.z);
}`;
const SHADOW = 2048;
/** its least radius on the image to be drawn [px], for its own shadows, for its full mesh, for its middle one */
export const SOHO_MIN_PX = 1;
export const SOHO_SHADOW_PX = 16;
export const SOHO_LOD_PX = [150, 28] as const;
/** beyond it [km] for SOHO_RELEASE_S of wall time its memory is let go */
export const SOHO_RELEASE_KM = 300_000;
export const SOHO_RELEASE_S = 120;
const SHADOW_REDRAW_RAD = 2e-4;
/** how far the rocket reaches from the probe's origin [m]: its engines' exits; its half length, for its levels of detail */
const LAUNCHER_REACH = 38;
const LAUNCHER_HALF = 24;
const HEAD = 48;
const LIGHTS = HEAD + PARTS_FLOATS;
/** (the head's two, the lamps, the flames: LAMPS and FIRES) */
const FLOATS = LIGHTS + 4 * (1 + 7 + 8);

export interface SohoView {
  /** its centre from the camera [m], its axes in the camera's frame */
  rel: Vec3;
  axes: [Vec3, Vec3, Vec3];
  sun: Vec3;
  sunRadius: number;
  sunE: Vec3;
  /** the share of the Sun the Earth leaves it (system/sunshade.ts) */
  sunShare: number;
  tanH: number;
  aspect: number;
  pre: number;
  mPerM: number;
  /** its parts' state (system/soho.ts sohoCraft), what the visit shows of them */
  craft: CraftPose & { centaur: (NonNullable<CraftPose["centaur"]> & { burn: number }) | null };
  look: SohoLook;
  /** its rocket, while it is there: its parts, the frost on its tank, its engines' thrust (0…1) */
  launcher?: { parts: readonly LauncherPart[]; frost: number; burn: number };
  /** what lights it by night, on the camera's axes [m]: its pad's floodlights (how lit, in the image's units), its flames' light (its places, its
   *  intensity in the Sun's units × m²) */
  lamps?: { level: number; at: readonly Vec3[]; fire: readonly { at: readonly number[]; e: number }[] };
}
/** its pad's lamps, its flames' lights: at most */
const LAMPS = 7;
const FIRES = 8;

interface Mesh {
  vbuf: GPUBuffer;
  ibuf: GPUBuffer;
  levels: { first: number; count: number }[];
  reach: number;
}
interface Gpu {
  uniform: GPUBuffer;
  pipe: GPURenderPipeline;
  shadowPipe: GPURenderPipeline;
  comp: GPURenderPipeline;
  shadowBind: GPUBindGroup;
  sampler: GPUSampler;
  noShadow: GPUTexture;
}

/** the visit's fill light in the Earth's shadow, times its share: of the Sun's irradiance */
const NIGHT_FILL = 0.8e-4;

export class SohoRenderer {
  ready = false;
  preparing: Promise<void> | null = null;
  private gpu: Gpu | null = null;
  private mesh: Mesh | null = null;
  /** its rocket's, fetched when it is first there */
  private atlas: Mesh | null = null;
  private atlasComing: Promise<void> | null = null;
  private shadowTex: GPUTexture | null = null;
  /** what the shadow map was drawn for: the Sun in the model's frame, its parts' places */
  private shadowSun: Vec3 | null = null;
  private shadowParts = new Float32Array(PARTS_FLOATS);
  private bind: { g: GPUBindGroup; sceneDepth: GPUBuffer; shadow: GPUTexture } | null = null;
  private box: MeshBox;
  private farSince: number | null = null;
  private u = new Float32Array(FLOATS);
  stats = { prepared: 0, released: 0, shadowDraws: 0, draws: 0, level: -1, triangles: 0, sunOnPicture: 0 };
  rect: [number, number, number, number] = [0, 0, 0, 0];

  constructor(
    private device: GPUDevice,
    private wgsl: string,
  ) {
    this.box = new MeshBox(device);
  }

  depthTexture(): GPUTexture | null {
    return this.rect[2] > 0 ? (this.box.current?.resDepth ?? null) : null;
  }

  /** Its pipelines (in the background) and its mesh made, once (again after a release: the mesh alone). */
  prepare(get: (url: string) => Promise<Response> = fetch): Promise<void> {
    if (this.ready) return Promise.resolve();
    return (this.preparing ??= (async () => {
      try {
        const d = this.device;
        // (the mesh fetched while the pipelines compile)
        const mesh = this.mesh ? Promise.resolve(this.mesh) : this.loadMesh(get);
        if (!this.gpu) {
          const module = d.createShaderModule({ code: this.wgsl, label: "soho" });
          const P = meshBoxPipelines(module, "soho");
          const [pipe, shadowPipe, comp] = await Promise.all([
            d.createRenderPipelineAsync(P.main),
            d.createRenderPipelineAsync(P.shadow),
            d.createRenderPipelineAsync(P.comp),
          ]);
          const uniform = d.createBuffer({ label: "soho", size: FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
          this.gpu = {
            uniform,
            pipe,
            shadowPipe,
            comp,
            shadowBind: d.createBindGroup({
              layout: shadowPipe.getBindGroupLayout(0),
              entries: [{ binding: 0, resource: { buffer: uniform } }],
            }),
            sampler: d.createSampler({ compare: "less-equal", magFilter: "linear", minFilter: "linear" }),
            noShadow: d.createTexture({
              size: [1, 1],
              format: "depth32float",
              usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
            }),
          };
        }
        this.mesh = await mesh;
        this.ready = true;
        this.stats.prepared++;
      } finally {
        this.preparing = null;
      }
    })());
  }

  /** The rocket's mesh, once. */
  prepareLauncher(get: (url: string) => Promise<Response> = fetch): Promise<void> {
    if (this.atlas) return Promise.resolve();
    return (this.atlasComing ??= (async () => {
      try {
        this.atlas = await this.loadMesh(get, true);
      } finally {
        this.atlasComing = null;
      }
    })());
  }
  get launcherReady() {
    return !!this.atlas;
  }

  private async loadMesh(get: (url: string) => Promise<Response>, rocket = false): Promise<Mesh> {
    const r = await get(rocket ? atlasUrl : sohoUrl);
    const buf = await new Response(r.body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    const dv = new DataView(buf);
    const [magic, version] = rocket ? ["SOHL", 1] : ["SOHM", 2];
    if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== magic || dv.getUint32(4, true) !== version)
      throw new Error("bad SOHO mesh");
    const n = dv.getUint32(8, true) * (rocket ? dv.getUint32(12, true) : 1);
    const reach = rocket ? LAUNCHER_REACH : dv.getFloat32(12, true);
    const levels = Array.from({ length: n }, (_, i) => ({ first: dv.getUint32(16 + 8 * i, true), count: dv.getUint32(20 + 8 * i, true) }));
    const h = 16 + 8 * n;
    const nv = dv.getUint32(h, true);
    const ni = dv.getUint32(h + 4, true);
    const d = this.device;
    const vbuf = d.createBuffer({
      label: "soho: vertices",
      size: nv * MESH_STRIDE,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    d.queue.writeBuffer(vbuf, 0, buf, h + 8, nv * MESH_STRIDE);
    const ibuf = d.createBuffer({ label: "soho: indices", size: ni * 4, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(ibuf, 0, buf, h + 8 + nv * MESH_STRIDE, ni * 4);
    return { vbuf, ibuf, levels, reach };
  }

  /** Told how far it is each frame [km]: beyond SOHO_RELEASE_KM for SOHO_RELEASE_S, its memory let go. */
  distance(km: number, nowMs: number) {
    if (!(km > SOHO_RELEASE_KM)) {
      this.farSince = null;
      return;
    }
    this.farSince ??= nowMs;
    if (nowMs - this.farSince > SOHO_RELEASE_S * 1000 && (this.mesh || this.shadowTex || this.box.current)) this.release();
  }

  release() {
    if (this.preparing) return;
    const mesh = this.mesh;
    const atlas = this.atlas;
    const shadow = this.shadowTex;
    const stamped = this.stamp?.depth;
    if (this.stamp) this.stamp.depth = null;
    this.mesh = null;
    this.atlas = null;
    this.shadowTex = null;
    this.shadowSun = null;
    this.bind = null;
    this.ready = false;
    this.box.release();
    void this.device.queue.onSubmittedWorkDone().then(() => {
      mesh?.vbuf.destroy();
      mesh?.ibuf.destroy();
      atlas?.vbuf.destroy();
      atlas?.ibuf.destroy();
      shadow?.destroy();
      stamped?.destroy();
    });
    this.stats.released++;
  }

  /** `shown`: the image shown when it is not `hdr` (the temporal upsampling's): composited there too, scaled */
  encode(enc: GPUCommandEncoder, hdr: GPUTexture, sceneDepth: GPUBuffer, v: SohoView, shown?: GPUTexture) {
    this.rect = [0, 0, 0, 0];
    const g = this.gpu;
    const mesh = this.mesh;
    if (!this.ready || !g || !mesh) return;
    const W = hdr.width;
    const H = hdr.height;
    const p = v.rel;
    // (its parts apart reach three metres further)
    // (its rocket: the probe inside its fairing is not drawn; what has been let go is, as far as the sphere goes)
    const K = this.atlas && v.launcher?.parts.length ? v.launcher : null;
    const held = K?.parts.some((q) => q.held) ?? false;
    const capped = K?.parts.some((q) => q.held && q.group === "fairing") ?? false;
    const loose = K ? Math.max(0, ...K.parts.filter((q) => !q.held).map((q) => Math.hypot(...q.m[3]) + 45)) : 0;
    const own = held ? LAUNCHER_REACH : mesh.reach + 0.1 + 3.4 * v.look.explode;
    // (the Centaur under it, or behind: the sphere drawn holds both; its shadows while they are one)
    const C = v.craft.centaur;
    const off = C ? Math.hypot(...C.at) : 0;
    const R = Math.max(own, C ? off + CENTAUR_REACH : 0, loose);
    const dist = Math.hypot(...p);
    const px = sphereRadiusPx(held ? LAUNCHER_HALF : own, dist, H, v.tanH);
    if (px < SOHO_MIN_PX) return;
    const rect = sphereBox(p, R, W, H, v.tanH, v.aspect);
    if (!rect) return;
    const [bx, by, bw, bh] = rect;
    const box = this.box.ensure(Math.ceil(bw / 64) * 64, Math.ceil(bh / 64) * 64);
    const sunM = v.axes.map((a) => v.sun[0] * a[0] + v.sun[1] * a[1] + v.sun[2] * a[2]) as Vec3;
    const shadowed = px >= SOHO_SHADOW_PX;
    const u = this.u;
    // (its nearest point may be a hand from the camera: the near plane by the distance to its sphere, 2 cm at least)
    u.set([v.tanH * v.aspect, v.tanH, Math.max(dist - R * 1.05, 0.05), dist + R * 1.05], 0);
    u.set([bx, by, box.w, box.h], 4);
    u.set([W, H, v.mPerM, v.pre], 8);
    u.set([...v.sun, v.sunRadius], 12);
    // (the stars' light, a ten-thousandth of the Sun's in truth: raised as JWST's is, for the shaded side to read)
    u.set([...v.sunE, 0.02], 16);
    u.set([...p, held ? own : C && off < 30 ? Math.max(own, off + CENTAUR_REACH) : own], 20);
    for (let r = 0; r < 3; r++) u.set([v.axes[0][r]!, v.axes[1][r]!, v.axes[2][r]!, p[r]!], 24 + 4 * r);
    u.set([...sunM, shadowed ? 1 : 0], 36);
    u.set([shown ? shown.width / W : 1, C?.burn ?? 0, K?.frost ?? 0, K?.burn ?? 0], 40);
    // (in the Earth's shadow the visit's light is dimmed to the night's: a share of the Sun's own, not of the exposure — the meter,
    // seeing it, would close on it, and the light follow)
    u.set([v.look.fill, (performance.now() / 1e3) % 3600, v.sunShare, (1 - v.sunShare) * NIGHT_FILL * v.sunE[1]], 44);
    this.stats.sunOnPicture = v.sunE[1] * v.pre;
    writeParts(u, HEAD, v.craft, v.look);
    if (K) writeLauncher(u, HEAD, K.parts);
    const Q = K ? v.lamps : undefined;
    const lit = Q?.at.slice(0, LAMPS) ?? [];
    const fire = Q?.fire.slice(0, FIRES) ?? [];
    u.set([Q?.level ?? 0, lit.length, fire.length, 0], LIGHTS);
    lit.forEach((q, i) => u.set([...q, 1], LIGHTS + 4 + 4 * i));
    fire.forEach((q, i) => u.set([q.at[0]!, q.at[1]!, q.at[2]!, q.e], LIGHTS + 4 * (1 + LAMPS) + 4 * i));
    const rocket = (pass: GPURenderPassEncoder, level: number, all: boolean) => {
      if (!K || !this.atlas) return;
      pass.setVertexBuffer(0, this.atlas.vbuf);
      pass.setIndexBuffer(this.atlas.ibuf, "uint32");
      for (const q of K.parts) {
        if (!all && !q.held) continue;
        const s = this.atlas.levels[3 * LAUNCHER_GROUPS.indexOf(q.group) + level]!;
        pass.drawIndexed(s.count, 1, s.first, 0, SOHO_PARTS.length + LAUNCHER_PARTS.indexOf(q.piece));
      }
    };
    const d = this.device;
    d.queue.writeBuffer(g.uniform, 0, u);

    if (shadowed) {
      if (!this.shadowTex) {
        this.shadowTex = d.createTexture({
          label: "soho: shadow map",
          size: [SHADOW, SHADOW],
          format: "depth32float",
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        });
        this.shadowSun = null;
      }
      if (this.shadowStale(sunM, u)) {
        const sp = enc.beginRenderPass({
          label: "soho: shadow map",
          colorAttachments: [],
          depthStencilAttachment: { view: this.shadowTex.createView(), depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" },
        });
        sp.setPipeline(g.shadowPipe);
        sp.setBindGroup(0, g.shadowBind);
        sp.setVertexBuffer(0, mesh.vbuf);
        sp.setIndexBuffer(mesh.ibuf, "uint32");
        const l = mesh.levels[0]!;
        if (!capped) sp.drawIndexed(l.count, 1, l.first);
        if (C) sp.drawIndexed(mesh.levels[3]!.count, 1, mesh.levels[3]!.first);
        rocket(sp, 1, false);
        sp.end();
        this.shadowSun = sunM;
        this.shadowParts.set(u.subarray(HEAD, LIGHTS));
        this.stats.shadowDraws++;
      }
    }
    const shadowTex = this.shadowTex ?? g.noShadow;
    if (this.bind?.sceneDepth !== sceneDepth || this.bind.shadow !== shadowTex) {
      this.bind = {
        sceneDepth,
        shadow: shadowTex,
        g: d.createBindGroup({
          layout: g.pipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: g.uniform } },
            { binding: 1, resource: { buffer: sceneDepth } },
            { binding: 2, resource: shadowTex.createView() },
            { binding: 3, resource: g.sampler },
          ],
        }),
      };
    }
    const level = Math.min(2, px >= SOHO_LOD_PX[0] ? 0 : px >= SOHO_LOD_PX[1] ? 1 : 2);
    const l = mesh.levels[level]!;
    const rp = enc.beginRenderPass({ label: "soho", ...meshBoxPass(box) });
    rp.setPipeline(g.pipe);
    rp.setBindGroup(0, this.bind.g);
    rp.setVertexBuffer(0, mesh.vbuf);
    rp.setIndexBuffer(mesh.ibuf, "uint32");
    if (!capped) rp.drawIndexed(l.count, 1, l.first);
    if (C) rp.drawIndexed(mesh.levels[3 + level]!.count, 1, mesh.levels[3 + level]!.first);
    rocket(rp, level, true);
    rp.end();
    compositeMeshBox(d, enc, "soho composite", hdr, g.comp, g.uniform, box, bx, by);
    if (shown) compositeMeshBox(d, enc, "soho composite (shown)", hdr, g.comp, g.uniform, box, bx, by, { out: shown, k: shown.width / W });
    this.rect = [bx, by, box.w, box.h];
    this.stats.draws++;
    this.stats.level = level;
    this.stats.triangles =
      ((capped ? 0 : l.count) +
        (K && this.atlas ? K.parts.reduce((a, q) => a + this.atlas!.levels[3 * LAUNCHER_GROUPS.indexOf(q.group) + level]!.count, 0) : 0)) /
      3;
  }

  private stamp: { pipe: GPUComputePipeline; uni: GPUBuffer; depth: GPUBuffer | null } | null = null;
  /** The scene's depth with its own in it — the launch's smoke marched to it, before it and behind (launch/fx-renderer.ts) —, once drawn: a copy
   *  (the scene's is kept from an image to the next while nothing moves; it would hide itself the image after). */
  stampDepth(enc: GPUCommandEncoder, sceneDepth: GPUBuffer, W: number, H: number, mPerM: number): GPUBuffer | null {
    const box = this.depthTexture();
    if (!box) return null;
    const d = this.device;
    if (!this.stamp) {
      const module = d.createShaderModule({ code: STAMP, label: "soho: depth" });
      this.stamp = {
        pipe: d.createComputePipeline({ label: "soho: depth", layout: "auto", compute: { module, entryPoint: "main" } }),
        uni: d.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: "soho: depth" }),
        depth: null,
      };
    }
    const S = this.stamp;
    if (S.depth?.size !== sceneDepth.size) {
      const old = S.depth;
      if (old) void d.queue.onSubmittedWorkDone().then(() => old.destroy());
      S.depth = d.createBuffer({ size: sceneDepth.size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: "soho: depth" });
    }
    const { pipe, uni } = S;
    const depth = S.depth!;
    enc.copyBufferToBuffer(sceneDepth, 0, depth, 0, sceneDepth.size);
    d.queue.writeBuffer(uni, 0, new Float32Array([...this.rect, W, H, mPerM, 0]));
    const c = enc.beginComputePass({ label: "soho: depth" });
    c.setPipeline(pipe);
    c.setBindGroup(
      0,
      d.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uni } },
          { binding: 1, resource: { buffer: depth } },
          { binding: 2, resource: box.createView() },
        ],
      }),
    );
    c.dispatchWorkgroups(Math.ceil(this.rect[2] / 8), Math.ceil(this.rect[3] / 8));
    c.end();
    return depth;
  }

  /** The Sun or a part moved in its frame since the map was drawn */
  private shadowStale(sunM: Vec3, u: Float32Array): boolean {
    const s = this.shadowSun;
    if (!s || Math.hypot(sunM[0] - s[0], sunM[1] - s[1], sunM[2] - s[2]) > SHADOW_REDRAW_RAD) return true;
    for (let i = 0; i < PARTS_FLOATS; i++) {
      // (their looks aside: 12…15 of each)
      if (i % 16 < 12 && Math.abs(this.shadowParts[i]! - u[HEAD + i]!) > 2e-4) return true;
    }
    return false;
  }
}
