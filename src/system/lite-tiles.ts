/**
 * The ground's material by the screen's tiles (23 Dec 2026): shadeLite in two kernels — the whole one, and the bare ground's, compiled
 * without the trees', bridges', buildings' and runways' code (trace.wgsl LITE_TILES) —, each launched over its own 8 × 8 tiles alone.
 * On an Apple GPU a kernel pays for the code it holds, run or not: measured first as a ceiling, that code cost 2.7 ms of the material's
 * 6.4–10.6 over the Alps (M1 Max).
 *
 * A small kernel sorts the tiles from the visibility just drawn: bare — nothing of the scenery and no runway in any of its pixels —,
 * whole, or empty — the sky: in neither list. One list a tile each, the bare ones from its start, the others from its end; the kernels
 * read it at the stamps' tail (trace.wgsl liteTilePixel), where the water's list takes its place afterwards.
 *
 * (A third kernel tried and left out the same day, for the tiles built but plain — far buildings, cars, bridges' parts: 4 000 of the
 * 6 300 others at Nice airport —, half the whole one's code: 0.7 ms of the material's 9.1 there, nothing on the coast nor over the
 * Alps, for one more kernel to compile.)
 *
 * Under the near sea (31 Dec 2026, PLAN-MER-OPTIM): its image covers the ground there, all of it water, and shadeLite left those pixels at
 * once — from the bare ground's kernel all the same, 7 of an image's 58 ms where nothing but water is seen (kerr-mini). So the bare tiles
 * near enough are given first to a kernel that holds that way out alone (LITE_TILES 3); those it finished whole — each of its pixels
 * stamped with this frame — launch nothing more, the others go to the bare ground's, as before.
 */
import { TILE_ROWS_WGSL } from "./screen-tiles";
import { RASTER_CODE, RASTER_CODE_SCALE } from "./terrain-raster-hint";

/** the words before the list in the kernel's output: two launches (x, y, z, —), then the two counts, copied with the list */
export const LITE_TILE_HEAD = 10;
/** the metres added about a runway's marks when its tiles are sorted: the air's lift and the frame's jitter move a pixel's point a little */
const RUNWAY_MARGIN_M = 10;

/** the kernel's source: params the tracer's frame's vec4s, runways where its runways start among them */
export function liteTilesShader(params: number, runways: number, wake: number): string {
  return `struct Out {
  bareX: u32, bareY: u32, bareZ: u32, pad0: u32,
  restX: u32, restY: u32, restZ: u32, pad1: u32,
  bare: atomic<u32>, rest: atomic<u32>,
  list: array<u32>,
}
struct U {
  // the image [px], the tiles across, their count; the block of pixels a thread stands for (the shading rate's), the bare kernel there,
  // and the frame's stamp with the top bit where the near sea's kernel is there (0: not)
  size: vec4u,
  block: vec4u,
}
// (the raster's view — terrain-raster.ts U —: the camera's axes on the body's, w of right and up the half field's tangents; output.zw
// the frame's jitter)
struct View {
  origin: vec4f, reference: vec4f, figure: vec4f,
  right: vec4f, up: vec4f, forward: vec4f,
  image: vec4f, output: vec4f,
}
@group(0) @binding(0) var seen: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> out: Out;
@group(0) @binding(2) var<uniform> u: U;
@group(0) @binding(3) var<uniform> view: View;
@group(0) @binding(4) var<uniform> P: array<vec4f, ${params}>;
// (the tiles perhaps under the near sea: the same words, their launch and their count in the bare ones' place)
@group(0) @binding(5) var<storage, read_write> low: Out;
@group(0) @binding(6) var<storage, read> stamps: array<u32>;
var<workgroup> some: atomic<u32>;
var<workgroup> more: atomic<u32>;
var<workgroup> far: atomic<u32>;
${TILE_ROWS_WGSL}
// Whether a runway's code may do something at this point (hit: from the camera, the body's axes [m]) — trace.wgsl runwayPave's two
// fields, taken wider: its strip, shoulders and taxiway, the 180 m either side without a town's light (runwayDark); past its ends its approach lights', which the ray may cross before the ground.
fn onRunway(hit: vec3f, margin: f32) -> bool {
  let n = min(u32(P[${runways}].x), 4u);
  for (var k = 0u; k < n; k++) {
    let at = ${runways}u + 4u * k;
    let along = P[at + 2u];
    let across = P[at + 3u];
    let L = P[at + 1u].w;
    let ae = dot(P[at + 4u].xyz, along.xyz);
    let ce = dot(P[at + 4u].xyz, across.xyz);
    let ra = ae + dot(hit, along.xyz);
    let rc = ce + dot(hit, across.xyz);
    if (ra >= -120.0 - margin && ra <= L + 120.0 + margin && rc <= max(along.w + 60.0, 180.0) + margin && rc >= -210.0 - margin) { return true; }
    // (the segment from the eye to the ground, seen from above, through the lights' field: the share of it in each of its two spans)
    let da = select(ra - ae, 1e-3, abs(ra - ae) < 1e-3);
    let dc = select(rc - ce, 1e-3, abs(rc - ce) < 1e-3);
    let ta = vec2f(-1000.0 - margin - ae, L + 1000.0 + margin - ae) / da;
    let tc = vec2f(-25.0 - margin - ce, 25.0 + margin - ce) / dc;
    let t0 = max(max(min(ta.x, ta.y), min(tc.x, tc.y)), 0.0);
    let t1 = min(min(max(ta.x, ta.y), max(tc.x, tc.y)), 1.0);
    if (t0 <= t1) { return true; }
  }
  return false;
}
@compute @workgroup_size(8, 8)
fn sort(@builtin(global_invocation_id) g: vec3u, @builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) li: u32) {
  let near = u32(P[${runways}].x) > 0u;
  for (var j = 0u; j < u.block.y; j++) {
    for (var i = 0u; i < u.block.x; i++) {
      let px = g.xy * u.block.xy + vec2u(i, j);
      if (px.x >= u.size.x || px.y >= u.size.y) { continue; }
      let t = textureLoad(seen, px, 0);
      if (t.r <= 0.0 && t.g == 0.0 && t.a == 0.0) { continue; }
      atomicOr(&some, 1u);
      // (the scenery's: an instance's id, or a code past the ground's; no ground behind: the whole kernel's to say)
      if (t.g != 0.0 || t.a >= ${RASTER_CODE.turbine * RASTER_CODE_SCALE}.0 || t.r <= 0.0) { atomicOr(&more, 1u); continue; }
      if (t.r >= P[${wake}].y) { atomicOr(&far, 1u); }
      if (near) {
        let ndc = vec2f((f32(px.x) + 0.5) / f32(u.size.x) * 2.0 - 1.0, 1.0 - (f32(px.y) + 0.5) / f32(u.size.y) * 2.0) - view.output.zw;
        let d = normalize(view.forward.xyz + view.right.xyz * (ndc.x * view.right.w) + view.up.xyz * (ndc.y * view.up.w));
        if (onRunway(d * t.r, ${RUNWAY_MARGIN_M}.0 + 0.004 * t.r)) { atomicOr(&more, 1u); }
      }
    }
  }
  workgroupBarrier();
  if (li != 0u || atomicLoad(&some) == 0u) { return; }
  let tile = w.y * u.size.z + w.x;
  if (u.block.z != 0u && u.block.w != 0u && atomicLoad(&more) == 0u && atomicLoad(&far) == 0u) { low.list[atomicAdd(&low.bare, 1u)] = tile; }
  else if (u.block.z != 0u && atomicLoad(&more) == 0u) { out.list[atomicAdd(&out.bare, 1u)] = tile; }
  else { out.list[u.size.w - 1u - atomicAdd(&out.rest, 1u)] = tile; }
}
@compute @workgroup_size(1)
fn lowLaunch() {
  let n = tileRows(atomicLoad(&low.bare));
  low.bareX = n.x;
  low.bareY = n.y;
  low.bareZ = n.z;
}
// The tiles the near sea's kernel left a pixel of: back among the bare ones (a tile a thread; its pixels one a thread of the pattern: 1 × 1).
@compute @workgroup_size(64)
fn settle(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= atomicLoad(&low.bare)) { return; }
  let tile = low.list[g.x];
  let at = vec2u(tile % u.size.z, tile / u.size.z) * 8u;
  // (given apart: read from the parameters as a float, a small integer's bits are a denormal — flushed to zero)
  let frame = u.block.w & 0x7fffffffu;
  for (var j = 0u; j < 8u; j++) {
    for (var i = 0u; i < 8u; i++) {
      let px = at + vec2u(i, j);
      if (px.x >= u.size.x || px.y >= u.size.y) { continue; }
      if (stamps[px.y * u.size.x + px.x] != frame) { out.list[atomicAdd(&out.bare, 1u)] = tile; return; }
    }
  }
}
@compute @workgroup_size(1)
fn launches() {
  let bare = tileRows(atomicLoad(&out.bare));
  let rest = tileRows(atomicLoad(&out.rest));
  out.bareX = bare.x;
  out.bareY = bare.y;
  out.bareZ = bare.z;
  out.restX = rest.x;
  out.restY = rest.y;
  out.restZ = rest.z;
}`;
}

/** what a target keeps for its lists */
export interface LiteTileLists {
  out: GPUBuffer;
  /** the tiles perhaps under the near sea: as `out`, theirs in the bare ones' place */
  low: GPUBuffer;
  u: GPUBuffer;
  n: number;
  bind: GPUBindGroup | null;
  /** the view's texture and buffer the bind group was made with */
  seen: GPUTexture | null;
  view: GPUBuffer | null;
}

export class LiteTiles {
  private sort: GPUComputePipeline | null = null;
  private launches: GPUComputePipeline | null = null;
  private lowLaunch: GPUComputePipeline | null = null;
  private settle: GPUComputePipeline | null = null;
  private asked = false;
  private readonly layout: GPUBindGroupLayout;
  constructor(
    private readonly device: GPUDevice,
    private readonly params: GPUBuffer,
    /** where the runways start in the tracer's parameters [floats] */
    private readonly runwaysAt: number,
    /** … the near sea's reach (its second float) [floats] */
    private readonly wakeAt: number,
  ) {
    const C = GPUShaderStage.COMPUTE;
    this.layout = device.createBindGroupLayout({
      label: "ground's tiles",
      entries: [
        { binding: 0, visibility: C, texture: { sampleType: "unfilterable-float" } },
        { binding: 1, visibility: C, buffer: { type: "storage" } },
        { binding: 2, visibility: C, buffer: { type: "uniform" } },
        { binding: 3, visibility: C, buffer: { type: "uniform" } },
        { binding: 4, visibility: C, buffer: { type: "uniform" } },
        { binding: 5, visibility: C, buffer: { type: "storage" } },
        { binding: 6, visibility: C, buffer: { type: "read-only-storage" } },
      ],
    });
    this.ask();
  }
  /** its two pipelines in (asked at the start, asked again after a refusal) */
  get ready(): boolean {
    this.ask();
    return !!this.sort && !!this.launches && !!this.lowLaunch && !!this.settle;
  }
  private ask() {
    if (this.asked) return;
    this.asked = true;
    const module = this.device.createShaderModule({
      label: "ground's tiles",
      code: liteTilesShader(Math.floor(this.params.size / 16), this.runwaysAt / 4, this.wakeAt / 4),
    });
    const layout = this.device.createPipelineLayout({ bindGroupLayouts: [this.layout] });
    const make = (entryPoint: string) =>
      this.device.createComputePipelineAsync({ label: `ground's tiles: ${entryPoint}`, layout, compute: { module, entryPoint } });
    Promise.all([make("sort"), make("launches"), make("lowLaunch"), make("settle")]).then(
      ([a, b, c, d]) => {
        this.sort = a;
        this.launches = b;
        this.lowLaunch = c;
        this.settle = d;
      },
      () => {
        this.asked = false;
      },
    );
  }
  static destroy(l: LiteTileLists | undefined) {
    l?.out.destroy();
    l?.low.destroy();
    l?.u.destroy();
  }
  /**
   * Sorts the frame's tiles into `stamps`' tail — the two counts, then the list — and returns the target's lists, whose `out` holds the
   * launches: the bare ground's at 0, the others' at 16. `block`: the pixels a thread stands for; `bare`: the bare kernel is there;
   * `low`: the near sea's kernel launched over its own tiles — their launch at 0 of the buffer it is given —, a thread a pixel alone.
   */
  encode(
    enc: GPUCommandEncoder,
    pass: GPUComputePassDescriptor,
    lists: LiteTileLists | undefined,
    o: {
      width: number;
      height: number;
      block: [number, number];
      bare: boolean;
      seen: GPUTexture;
      view: GPUBuffer;
      stamps: GPUBuffer;
      /** the frame's stamp, as the kernels write it (P.frame.x) */
      frame: number;
      low: ((launch: GPUBuffer) => void) | null;
      /** the pass of the second sorting */
      again: () => GPUComputePassDescriptor;
    },
  ): LiteTileLists | null {
    if (!this.sort || !this.launches || !this.lowLaunch || !this.settle) return null;
    const full = Math.ceil(o.width / 8) * Math.ceil(o.height / 8);
    const nx = Math.ceil(Math.ceil(o.width / o.block[0]) / 8);
    const ny = Math.ceil(Math.ceil(o.height / o.block[1]) / 8);
    const n = nx * ny;
    let l = lists;
    if (!l || l.n !== full) {
      LiteTiles.destroy(l);
      const list = (label: string) =>
        this.device.createBuffer({
          label,
          size: (LITE_TILE_HEAD + full) * 4,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
        });
      l = {
        out: list("ground's tiles"),
        low: list("ground's tiles under the near sea"),
        u: this.device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
        n: full,
        bind: null,
        seen: null,
        view: null,
      };
    }
    if (!l.bind || l.seen !== o.seen || l.view !== o.view) {
      l.seen = o.seen;
      l.view = o.view;
      l.bind = this.device.createBindGroup({
        layout: this.layout,
        entries: [
          { binding: 0, resource: o.seen.createView() },
          { binding: 1, resource: { buffer: l.out } },
          { binding: 2, resource: { buffer: l.u } },
          { binding: 3, resource: { buffer: o.view } },
          { binding: 4, resource: { buffer: this.params, size: Math.floor(this.params.size / 16) * 16 } },
          { binding: 5, resource: { buffer: l.low } },
          { binding: 6, resource: { buffer: o.stamps } },
        ],
      });
    }
    const low = o.block[0] === 1 && o.block[1] === 1 ? o.low : null;
    this.device.queue.writeBuffer(
      l.u,
      0,
      new Uint32Array([
        o.width,
        o.height,
        nx,
        n,
        o.block[0],
        o.block[1],
        o.bare ? 1 : 0,
        low ? ((o.frame & 0x7fffffff) | 0x80000000) >>> 0 : 0,
      ]),
    );
    enc.clearBuffer(l.out, 0, LITE_TILE_HEAD * 4);
    enc.clearBuffer(l.low, 0, LITE_TILE_HEAD * 4);
    // (the stamps' last four words kept — the sea's —, the list before them, the counts before it: trace.wgsl screenTileBase)
    const give = (list: GPUBuffer) => enc.copyBufferToBuffer(list, 32, o.stamps, o.stamps.size - (4 + full + 2) * 4, (2 + n) * 4);
    let p = enc.beginComputePass(pass);
    p.setBindGroup(0, l.bind);
    p.setPipeline(this.sort);
    p.dispatchWorkgroups(nx, ny);
    if (low) {
      p.setPipeline(this.lowLaunch);
      p.dispatchWorkgroups(1);
      p.end();
      give(l.low);
      low(l.low);
      p = enc.beginComputePass(o.again());
      p.setBindGroup(0, l.bind);
      p.setPipeline(this.settle);
      p.dispatchWorkgroups(Math.ceil(n / 64));
    }
    p.setPipeline(this.launches);
    p.dispatchWorkgroups(1);
    p.end();
    give(l.out);
    return l;
  }
}
