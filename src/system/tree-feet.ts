// The trees set on the ground as it is drawn (Sam, 1 Jan 2027: « les buildings qui flottent… » — docs/PROBLEMES-A-REGLER.md). A tree's word
// holds its foot on the survey (forest.ts packCell); past the 9.5 m grid the ground is drawn with a node every 38 m, then 153 m: a cliff's edge
// planed off left its trees in the air. Here each tree's word gets, in the scenery's own buffer, its foot on the triangles drawn at its
// distance: what reads the words — the raster's cull and proxies, their shadows, the tracer — is left as it was.
//
// No copy of the words on the GPU (12 MB at Yosemite): far off a foot is read anew from the drawn ground, whatever it was; near, the page
// puts the survey's words back (SceneryContact's own, the walker's collisions) under the 9.5 m grid when it moves. Run only when what is drawn
// has changed — a grid moved, its heights baked again or fading in —, a slice of the forest a frame (SLICE_CELLS); a scene's first time whole.

import { TABLE_TERRAIN, TABLE_TERRAIN_PREV } from "../gpu-tables";
import type { DrawnGrid } from "./drawn-ground";
import { DRAWN_RIM } from "./drawn-ground";
import { FOREST_BLOCK, FOREST_HEADER, FOREST_SINK, type ForestFrame, forestBlockBounds, forestBlocks, forestPlaceOf } from "./forest";
import { localPoint, type sceneryFrame } from "./scenery-data";
import { TERRAIN_CACHE_HEADER, TERRAIN_CACHE_N, TERRAIN_CACHE_NODE_VEC4S, TERRAIN_CACHE_ROUNDS } from "./terrain-cache-layout";
import forestWGSL from "../shaders/forest.wgsl" with { type: "text" };

/** the finest grid whose own trees keep the survey's feet (9.5 m between nodes: 0.03 % of them over 5 m off), the coarsest read */
export const TREE_EXACT = 2;
const COARSEST = 5;
const LEVELS = COARSEST - TREE_EXACT + 1;
/** the cells looked at a frame: a dense forest whole, 3.2 million, is 0.8 ms of an M1 Max (1.0 at worst); 540 000 went over 0.2 ms */
export const SLICE_CELLS = 400_000;
const LAST = TERRAIN_CACHE_N - 1;
/** the lattice the places are counted on */
const BASE = 3;
const FLOATS = 4 * (8 + LEVELS);
/** the slice's place in the uniform [floats] */
const SLICE_AT = 4 * (7 + LEVELS);

/** what draws the ground, for the trees: its grids (drawn-ground.ts), each level's bakes' count and its last bake's fade, the zoom's heights */
export interface TreeGround {
  grids: readonly DrawnGrid[];
  /** each level's bakes so far; whether one fades in now */
  baked: readonly number[];
  fading: readonly boolean[];
  /** the zoom's grid: its heights, how much of it shows (0 … 1) */
  zoom: { heights: GPUBuffer; share: number } | null;
  /** the sea's surface over the ellipsoid [m], at a place [rad]: the geoid and the tide */
  sea: (lat: number, lon: number) => number;
}
/** a scene's forest as the page holds it */
export interface TreeScene {
  buffer: GPUBuffer;
  /** the forest's section in the buffer [vec4] */
  at: number;
  forest: { frame: ForestFrame; cells: Uint32Array };
  frame: ReturnType<typeof sceneryFrame>;
}

/** x's turns taken off towards `near` */
const unturn = (x: number, near: number, round: number) => x - Math.round((x - near) / round) * round;

/**
 * The uniform: where a tree of the forest's grid stands on each drawn grid, and the height there as the scenery's frame has it. Places are
 * counted in nodes of the 38 m lattice from the forest's middle: a longitude is straight along u, a latitude a parabola along v (Mercator: under
 * a centimetre off over 7 km). Null: a grid is missing.
 */
export function treeUniform(
  f: ForestFrame,
  frame: ReturnType<typeof sceneryFrame>,
  g: Pick<TreeGround, "grids" | "sea"> & { zoomShare: number },
  at: number,
): Float32Array<ArrayBuffer> | null {
  const rings = g.grids.filter((x) => !x.rim),
    zoom = g.grids.find((x) => x.rim) ?? null;
  const first = Math.max(TREE_EXACT, rings[0]?.level ?? 99);
  const of = (level: number) => rings.find((x) => x.level === level)?.window ?? null;
  for (let l = first; l <= COARSEST; l++) if (!of(l)) return null;
  const D = Math.PI / 180;
  const um = f.w / 2,
    vm = f.h / 2;
  const place = (u: number, v: number) => forestPlaceOf(f.i0 + u, f.j0 + v, f.columns);
  const per = TERRAIN_CACHE_ROUNDS[BASE]! / (2 * Math.PI);
  const [la0, lo0] = place(um, vm);
  const X0 = lo0 * D * per,
    Y0 = la0 * D * per;
  const X1 = (place(um + 1, vm)[1] - lo0) * D * per;
  const H = f.h / 2,
    up = place(um, vm + H)[0] * D * per - Y0,
    down = place(um, vm - H)[0] * D * per - Y0;
  const out = new Float32Array(FLOATS);
  const u = new Uint32Array(out.buffer);
  const [bw, bh] = forestBlocks(f);
  u.set([f.w, f.h, bw, bh], 0);
  const ints = new Int32Array(out.buffer);
  const cellsAt = at + FOREST_HEADER;
  u.set([cellsAt, cellsAt + Math.ceil((f.w * f.h) / 4)], 4);
  ints.set([f.i0, f.j0], 6);
  ints[8] = f.columns;
  u[9] = first;
  out[10] = um;
  out[11] = vm;
  out.set([X1, (up - down) / (2 * H), (up + down) / (2 * H * H), zoom && g.zoomShare > 0 ? g.zoomShare : 0], 12);
  // (the sea's surface in the scenery's frame, a parabola over the forest: the Earth's curve, the geoid's slope)
  const z = (a: number, b: number) => {
    const [la, lo] = place(um + a * um, vm + b * vm);
    return localPoint(frame, la, lo, g.sea(la * D, lo * D))[2] - FOREST_SINK;
  };
  const c = z(0, 0),
    e = z(1, 0),
    w = z(-1, 0),
    n = z(0, 1),
    s = z(0, -1);
  out.set([c, (e - w) / (2 * um), (n - s) / (2 * vm), (z(1, 1) - z(1, -1) - z(-1, 1) + z(-1, -1)) / (4 * um * vm)], 16);
  out.set([(e + w - 2 * c) / (2 * um * um), (n + s - 2 * c) / (2 * vm * vm)], 20);
  // (each grid: a place's nodes on it = its nodes on the 38 m lattice × ratio + offset)
  const grid = (level: number, win: { i: number; j: number }, o: number, rim: readonly [number, number]) => {
    const round = TERRAIN_CACHE_ROUNDS[level]!,
      ratio = round / TERRAIN_CACHE_ROUNDS[BASE]!;
    out.set([unturn(X0 * ratio - win.i, LAST / 2, round), Y0 * ratio - win.j, ratio, rim[1]], o);
  };
  if (zoom) grid(zoom.level, zoom.window, 24, zoom.rim!);
  for (let l = first; l <= COARSEST; l++) grid(l, of(l)!, 28 + 4 * (l - TREE_EXACT), DRAWN_RIM);
  return out;
}

/** the rows of a frame's slice, a whole number of blocks */
export const sliceRows = (f: ForestFrame) => Math.max(FOREST_BLOCK, Math.ceil(SLICE_CELLS / f.w / FOREST_BLOCK) * FOREST_BLOCK);

/** the cells of the forest's grid under a grid's window, one around it, clipped: [i0, j0, i1, j1) — empty when off it */
export function cellsUnder(u: Float32Array, f: ForestFrame, level: number): [number, number, number, number] {
  const o = 28 + 4 * (level - TREE_EXACT);
  const X = u[o]!,
    Y = u[o + 1]!,
    r = u[o + 2]!,
    dx = u[12]! * r,
    dy = u[13]! * r;
  const clip = (x: number, n: number) => Math.min(n, Math.max(0, x));
  // (the latitude's parabola: a cell at most over a forest's half)
  const i0 = clip(Math.floor(u[10]! + (0 - X) / dx) - 2, f.w),
    i1 = clip(Math.ceil(u[10]! + (LAST - X) / dx) + 2, f.w),
    j0 = clip(Math.floor(u[11]! + (0 - Y) / dy) - 4, f.h),
    j1 = clip(Math.ceil(u[11]! + (LAST - Y) / dy) + 4, f.h);
  return [i0, j0, Math.max(i0, i1), Math.max(j0, j1)];
}

const HASH = (() => {
  const pick = (name: string) => {
    const m = new RegExp(`fn ${name}\\([\\s\\S]*?\\n?\\}\\n`).exec(forestWGSL);
    if (!m) throw new Error(`tree-feet: ${name} is not in forest.wgsl`);
    return m[0];
  };
  return ["forestPcg", "forestHash", "forestUnit"].map(pick).join("");
})();

export const TREE_FEET_WGSL = `
${HASH}
struct U {
  size: vec4u, at: vec2u, origin: vec2i,
  columns: i32, first: u32, middle: vec2f,
  // (x: nodes of the 38 m lattice a cell eastwards; y, z: northwards, its parabola; w: how much of the zoom's grid shows)
  step: vec4f,
  // (the sea's surface less the trunk's sinking, in the scenery's frame)
  sea0: vec4f, sea1: vec4f,
  // (a grid: xy the middle's nodes on it, z its nodes a node of the 38 m lattice, w its rim)
  zoom: vec4f, grid: array<vec4f, ${LEVELS}>,
  // (this frame's slice: its first vec4 of words, past its last; its first vec4 of blocks, past its last)
  slice: vec4u,
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> table: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> scenery: array<vec4u>;
@group(0) @binding(3) var<storage, read> zoomHeights: array<vec4f>;
const N = ${TERRAIN_CACHE_N}u;
const LAST = ${LAST}.0;
fn ownNode(l: u32, i: vec2u) -> f32 {
  let n = i.y * N + i.x;
  let h = table[${TABLE_TERRAIN + TERRAIN_CACHE_HEADER}u + l * ${TERRAIN_CACHE_NODE_VEC4S}u + n / 4u][n % 4u];
  let share = table[${TABLE_TERRAIN}u + 2u * l + 1u].w;
  if (share <= 0.0) { return h; }
  return mix(h, table[${TABLE_TERRAIN_PREV}u + l * ${TERRAIN_CACHE_NODE_VEC4S}u + n / 4u][n % 4u], share);
}
fn onGrid(l: u32, d: vec2f) -> vec2f { let g = u.grid[l - ${TREE_EXACT}u]; return g.xy + d * g.z; }
fn edge(p: vec2f) -> f32 { return min(min(p.x, p.y), min(LAST - p.x, LAST - p.y)); }
fn rimShare(e: f32) -> f32 { return clamp((${DRAWN_RIM[1]}.0 - e) / ${DRAWN_RIM[1] - DRAWN_RIM[0]}.0, 0.0, 1.0); }
fn triangle(h00: f32, h10: f32, h01: f32, h11: f32, f: vec2f) -> f32 {
  if (f.x + f.y <= 1.0) { return h00 + f.x * (h10 - h00) + f.y * (h01 - h00); }
  return h11 + (1.0 - f.x) * (h01 - h11) + (1.0 - f.y) * (h10 - h11);
}
// a level's triangles as they are drawn off its rim
fn plain(l: u32, p: vec2f) -> f32 {
  let c = vec2u(clamp(floor(p), vec2f(0.0), vec2f(LAST - 1.0)));
  let f = clamp(p - vec2f(c), vec2f(0.0), vec2f(1.0));
  return triangle(ownNode(l, c), ownNode(l, c + vec2u(1u, 0u)), ownNode(l, c + vec2u(0u, 1u)), ownNode(l, c + vec2u(1u, 1u)), f);
}
// a node slid along its grid's rim onto the next coarser grid's triangles (terrain-raster.ts levelHeight)
fn drawnNode(l: u32, c: vec2u) -> f32 {
  let h = ownNode(l, c);
  let w = rimShare(edge(vec2f(c)));
  if (w <= 0.0 || l >= ${COARSEST}u) { return h; }
  let g = u.grid[l - ${TREE_EXACT}u];
  return mix(h, plain(l + 1u, onGrid(l + 1u, (vec2f(c) - g.xy) / g.z)), w);
}
fn drawn(l: u32, p: vec2f) -> f32 {
  if (rimShare(edge(p) - 1.0) <= 0.0) { return plain(l, p); }
  let c = vec2u(clamp(floor(p), vec2f(0.0), vec2f(LAST - 1.0)));
  let f = clamp(p - vec2f(c), vec2f(0.0), vec2f(1.0));
  return triangle(drawnNode(l, c), drawnNode(l, c + vec2u(1u, 0u)), drawnNode(l, c + vec2u(0u, 1u)), drawnNode(l, c + vec2u(1u, 1u)), f);
}
fn zoomNode(c: vec2u) -> f32 { let n = c.y * N + c.x; return zoomHeights[n / 4u][n % 4u]; }
@compute @workgroup_size(64)
fn feet(@builtin(global_invocation_id) id: vec3u, @builtin(num_workgroups) groups: vec3u) {
  // (a vec4 of words an invocation: none writes where another does)
  let v = u.slice.x + id.y * groups.x * 64u + id.x;
  if (v >= u.slice.y) { return; }
  var words = scenery[u.at.x + v];
  if (all(words == vec4u(0u))) { return; }
  for (var q = 0u; q < 4u; q++) {
    let word = words[q];
    if (word == 0u) { continue; }
    let k = 4u * v + q;
    let i = i32(k % u.size.x); let j = i32(k / u.size.x);
    let gi = u32(((u.origin.x + i) % u.columns + u.columns) % u.columns); let gj = bitcast<u32>(u.origin.y + j);
    let a = f32(i) + 0.12 + 0.76 * forestUnit(forestHash(gi, gj, 1u)) - u.middle.x;
    let b = f32(j) + 0.12 + 0.76 * forestUnit(forestHash(gi, gj, 2u)) - u.middle.y;
    let d = vec2f(a * u.step.x, b * (u.step.y + b * u.step.z));
    var l = u.first;
    loop { if (l >= ${COARSEST}u || edge(onGrid(l, d)) >= ${DRAWN_RIM[0]}.0) { break; } l++; }
    let p = onGrid(l, d);
    // (within the 9.5 m grid, off its rim: the survey's own foot, as the page put it)
    if (l == ${TREE_EXACT}u && edge(p) >= ${DRAWN_RIM[1] + 1}.0) { continue; }
    var h = drawn(l, p);
    // (the zoom's grid over the coarser ones, where it looks)
    if (u.step.w > 0.0 && l > ${BASE}u) {
      let q = u.zoom.xy + d * u.zoom.z;
      if (edge(q) >= u.zoom.w) {
        let c = vec2u(floor(q));
        h = mix(h, triangle(zoomNode(c), zoomNode(c + vec2u(1u, 0u)), zoomNode(c + vec2u(0u, 1u)), zoomNode(c + vec2u(1u, 1u)), q - vec2f(c)), u.step.w);
      }
    }
    let z = h + u.sea0.x + a * u.sea0.y + b * u.sea0.z + a * b * u.sea0.w + a * a * u.sea1.x + b * b * u.sea1.y;
    words[q] = (word & 0xffc00000u) | u32(clamp(round((z + 20000.0) * 100.0), 0.0, 4194303.0));
  }
  scenery[u.at.x + v] = words;
}
// the blocks' lowest ground and highest crown again (forest.ts forestBlockBounds): two blocks a vec4
@compute @workgroup_size(16)
fn blocks(@builtin(global_invocation_id) id: vec3u) {
  let n = u.size.z * u.size.w;
  let v = u.slice.z + id.x;
  if (v >= u.slice.w) { return; }
  var out = vec4f(3e38, -3e38, 3e38, -3e38);
  for (var s = 0u; s < 2u; s++) {
    let k = 2u * v + s;
    if (k >= n) { break; }
    let c = vec2i(vec2u(k % u.size.z, k / u.size.z)) * 8;
    for (var j = max(c.y - 1, 0); j <= min(c.y + 7, i32(u.size.y) - 1); j++) {
      for (var i = max(c.x - 1, 0); i <= min(c.x + 7, i32(u.size.x) - 1); i++) {
        let at = u32(j) * u.size.x + u32(i);
        let word = scenery[u.at.x + at / 4u][at % 4u];
        if (word == 0u) { continue; }
        let z = f32(word & 0x3fffffu) / 100.0 - 20000.0;
        out[2u * s] = min(out[2u * s], z - ${FOREST_SINK.toFixed(1)});
        out[2u * s + 1u] = max(out[2u * s + 1u], z + 2.0 + f32(word >> 26u) * 0.5);
      }
    }
  }
  scenery[u.at.y + v] = bitcast<vec4u>(out);
}
`;

export class TreeFeet {
  private uniform: GPUBuffer;
  /** in the zoom's place when it has none */
  private none: GPUBuffer;
  private pipes: [GPUComputePipeline, GPUComputePipeline] | null = null;
  private binds: { of: (GPUBuffer | null)[]; groups: [GPUBindGroup, GPUBindGroup] } | null = null;
  private scene: TreeScene["forest"] | null = null;
  private buffer: GPUBuffer | null = null;
  private key = "";
  /** the 9.5 m grid's window the survey's words were last put under */
  private near = "";
  /** the next slice's first row, and the rows still to do since the ground last changed */
  private row = 0;
  private left = 0;
  /** the words in the buffer no longer the survey's */
  moved = false;
  readonly counts = { runs: 0, whole: 0, restored: 0, put: 0 };
  /** (a lever — the A/B's) */
  on = true;

  constructor(private device: GPUDevice) {
    this.uniform = device.createBuffer({
      label: "trees' feet params",
      size: FLOATS * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    this.none = device.createBuffer({ label: "trees' feet empty", size: 16, usage: GPUBufferUsage.STORAGE });
    const module = device.createShaderModule({ label: "trees' feet", code: TREE_FEET_WGSL });
    const layout = device.createPipelineLayout({
      bindGroupLayouts: [
        device.createBindGroupLayout({
          entries: [
            { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } },
            { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: "read-only-storage" } },
            { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
            { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: "read-only-storage" } },
          ],
        }),
      ],
    });
    const make = (entryPoint: string) =>
      device.createComputePipelineAsync({ label: `trees' ${entryPoint}`, layout, compute: { module, entryPoint } });
    void Promise.all([make("feet"), make("blocks")]).then(
      (p) => (this.pipes = p as [GPUComputePipeline, GPUComputePipeline]),
      (e: unknown) => console.warn("The trees' feet on the drawn ground: not compiled —", e),
    );
  }

  /** A frame, before the trees are culled. `whole`: a film's — all of them at once. */
  encode(
    enc: GPUCommandEncoder,
    pass: () => GPUComputePassDescriptor,
    table: GPUBuffer,
    s: TreeScene | null,
    g: TreeGround | null,
    whole = false,
  ) {
    if (!s || !this.pipes) return;
    if (!this.on || !g) return this.restore(s);
    if (s.forest !== this.scene || s.buffer !== this.buffer) {
      this.scene = s.forest;
      this.buffer = s.buffer;
      this.key = this.near = "";
      this.moved = false;
    }
    const tide = g.sea(0, 0);
    const reads = g.grids.filter((x) => x.level >= TREE_EXACT && x.level <= COARSEST);
    // (a fade, the zoom's too: another ground each frame)
    const moving = reads.some((x) => g.fading[x.level]) || (!!g.zoom && g.zoom.share > 0 && g.zoom.share < 1);
    const key = `${reads.map((x) => `${x.level}:${x.window.i}:${x.window.j}:${x.rim ? "z" : g.baked[x.level]}`).join("|")}|${g.zoom?.share ?? 0}|${tide.toFixed(1)}`;
    const f = s.forest.frame,
      changed = key !== this.key || moving;
    if (!changed && this.left <= 0) return;
    const u = treeUniform(f, s.frame, { grids: g.grids, sea: g.sea, zoomShare: g.zoom?.share ?? 0 }, s.at);
    if (!u) return;
    if (changed) this.left = f.h;
    this.key = moving ? "" : key;
    const words = new Uint32Array(u.buffer);
    // (the survey's words again where the 9.5 m grid comes)
    const close = words[9] === TREE_EXACT ? reads.find((x) => x.level === TREE_EXACT && !x.rim)!.window : null;
    const near = close ? `${close.i}:${close.j}` : "";
    if (this.moved && close && near !== this.near) this.put(s, cellsUnder(u, f, TREE_EXACT));
    this.near = near;
    // (the slice: round the forest's rows, until all of them have been seen since the last change)
    const all = whole || !this.moved;
    if (all || this.row >= f.h) this.row = 0;
    const from = this.row,
      to = all ? f.h : Math.min(f.h, from + sliceRows(f));
    this.row = to;
    this.left = all ? 0 : this.left - (to - from);
    const [bw, bh] = forestBlocks(f);
    const v0 = (from * f.w) / 4,
      v1 = Math.ceil((to * f.w) / 4);
    const b0 = Math.floor(((from / FOREST_BLOCK) * bw) / 2),
      b1 = Math.ceil(((to >= f.h ? bh : to / FOREST_BLOCK) * bw) / 2);
    words.set([v0, v1, b0, b1], SLICE_AT);
    this.device.queue.writeBuffer(this.uniform, 0, u);
    const of = [table, s.buffer, g.zoom?.heights ?? null];
    if (!this.binds || of.some((b, i) => b !== this.binds!.of[i])) {
      const group = (p: GPUComputePipeline) =>
        this.device.createBindGroup({
          layout: p.getBindGroupLayout(0),
          entries: [this.uniform, table, s.buffer, g.zoom?.heights ?? this.none].map((buffer, binding) => ({
            binding,
            resource: { buffer },
          })),
        });
      this.binds = { of, groups: [group(this.pipes[0]), group(this.pipes[1])] };
    }
    const n = Math.ceil((v1 - v0) / 64);
    const p = enc.beginComputePass(pass());
    p.setPipeline(this.pipes[0]);
    p.setBindGroup(0, this.binds.groups[0]);
    p.dispatchWorkgroups(Math.min(n, 256), Math.ceil(n / 256));
    p.setPipeline(this.pipes[1]);
    p.setBindGroup(0, this.binds.groups[1]);
    p.dispatchWorkgroups(Math.ceil((b1 - b0) / 16));
    p.end();
    this.moved = true;
    this.counts.runs++;
    if (all) this.counts.whole++;
  }

  /** The survey's words again, all of them: the ground traced, exact, or the lever off. */
  restore(s: TreeScene | null) {
    if (!this.moved || !s) return;
    this.moved = false;
    this.key = this.near = "";
    if (s.forest !== this.scene || s.buffer !== this.buffer) return;
    const { frame: f, cells } = s.forest;
    this.put(s, [0, 0, f.w, f.h]);
    this.device.queue.writeBuffer(
      s.buffer,
      (s.at + FOREST_HEADER + Math.ceil((f.w * f.h) / 4)) * 16,
      forestBlockBounds(f, cells).map((v) => (Number.isFinite(v) ? v : v > 0 ? 3e38 : -3e38)),
    );
    this.counts.restored++;
  }

  private put(s: TreeScene, [i0, j0, i1, j1]: [number, number, number, number]) {
    const { frame: f, cells } = s.forest;
    if (i1 <= i0 || j1 <= j0) return;
    this.counts.put++;
    const at = (s.at + FOREST_HEADER) * 16;
    // (whole rows when most of them is wanted: one write, not hundreds)
    if (i1 - i0 > f.w / 2)
      return void this.device.queue.writeBuffer(s.buffer, at + j0 * f.w * 4, cells as Uint32Array<ArrayBuffer>, j0 * f.w, (j1 - j0) * f.w);
    for (let j = j0; j < j1; j++)
      this.device.queue.writeBuffer(s.buffer, at + (j * f.w + i0) * 4, cells as Uint32Array<ArrayBuffer>, j * f.w + i0, i1 - i0);
  }
  dispose() {
    this.uniform.destroy();
    this.none.destroy();
  }
}
