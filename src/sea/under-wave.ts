// The view from under Miller's giant wave (Sam, 1 Jan 2027: « essayer la vague sous caméra, on doit voir le meme effet que la mer detaillée sous
// l'eau »): a small pass over the finished image, drawn and compiled only while water stands over the free camera there. Its optics are the
// near sea's (shaders/under-wave.wgsl); the near sea itself cannot come here: it lies level, on a coast (src/sea/near-sea.ts).

import type { CameraFrame } from "../camera";
import { dot, type Vec3 } from "../math/vec3";
import shader from "../shaders/under-wave.wgsl" with { type: "text" };
import type { LocalPatch } from "../system/local-patch";
import type { PlanetProbe } from "../system/planet-probe";
import { millerWaves } from "../terrain";

/** the height over the water from which the pass runs [m]: the lens is cut before the eye is under, the ripples' crests first */
export const WAVE_NEAR_M = 0.6;
/** under a giant wave the free camera goes this far down at most [m] (rig.ts): the surface stays in sight over it, its light falls around —
 *  deeper it is soon night, and the wave is a kilometre high */
export const WAVE_DIVE_M = 2.5;
/** Miller's sea between its waves is half a metre deep: no dive in it */
const SHALLOW_M = 3;
/** How far under a metre and a half over Miller's water the free camera may go where the sea stands `h` metres over its level [m]. */
export const waveDive = (h: number) => Math.min(Math.max(h - SHALLOW_M, 0), WAVE_DIVE_M + 1.5);

/** the near sea's own water (vendor/overclock/src/water/looks.js, "sea"): absorbed, sent back [1/m, rgb], scattered onward */
const WATER = { absorb: [0.38, 0.088, 0.098], back: [0.014, 0.022, 0.023], onward: 6 } as const;
/** how bright the eye wants the water it looks level into, once used to it [1: the display's white], and how far it gets used to the dark */
const USED = { to: 0.24, most: 16 } as const;
/** a clear day's light, the near sea's: what Gargantua's orange is brought to (its mean 1) */
const DAY = [0.86, 1, 1.21] as const;
/** how high the disc's light stands at least (under-wave.wgsl HIGH) */
const HIGH = 0.3;
/**
 * How far the eye gets used to the water (after the near sea's own, vendor/overclock/src/water/below.js adapt: its colour a little, its
 * darkness): what every colour is multiplied by. The image's exposure is the air's, where the light falling on Miller is ten times what its
 * water sends back. `beam` and `sky`: the light across the light's rays, and the sky's on a level plane; `high`: how high over the surface
 * the light stands [sine]; `depth` [m]; `shown`: how many times the image's units are shown.
 */
export function usedTo(beam: Vec3, sky: Vec3, high: number, depth: number, shown = 1): Vec3 {
  const d = Math.max(depth, 0);
  const luma = (v: readonly number[]) => 0.3 * v[0]! + 0.5 * v[1]! + 0.2 * v[2]!;
  const falls = [0, 1, 2].map((c) => Math.max(high, HIGH) * beam[c]! + sky[c]!);
  const white = luma(falls);
  if (!(white > 1e-9)) return [1, 1, 1];
  // (the shader's own haze, looking level, under a white light: what each colour sends to the eye. Gargantua's is orange: left in, the
  // water was bottle green, where the near sea's is turquoise)
  const level = [0, 1, 2].map((c) => {
    const scatter = WATER.back[c]! * WATER.onward;
    const loss = WATER.absorb[c]! + 0.75 * scatter;
    const fade = WATER.absorb[c]! + WATER.back[c]!;
    const again = 0.5 / (1 - (0.75 * scatter) / (WATER.absorb[c]! + scatter)) - 0.5;
    return ((scatter / loss) * white * (1 + again) * Math.exp(-1.25 * fade * d)) / (4 * Math.PI);
  });
  const bright = luma(level);
  const gain = Math.min(Math.max(USED.to / (bright * shown), 1), USED.most);
  return level.map(
    (v, c) => gain * DAY[c]! * Math.min(white / Math.max(falls[c]!, 0.1 * white), 4) * Math.min((bright / Math.max(v, 1e-9)) ** 0.18, 2.2),
  ) as Vec3;
}
/** the near plane the surface cuts [m] */
const LENS_M = 0.12;
/** the ripples repeat over this [m] (under-wave.wgsl TRAINS) */
const WRAP_M = 1024;
/** the specks drifting before the eye, a quarter in each of the two far boxes, half in the near one (under-wave.wgsl SPANS) */
export const SPECKS = 2048;
/** the places the ripples are counted from are this far apart [rad]: 64 km on Miller, a jump of theirs at the border between two */
const PLACES = 0.01;
/**
 * Where the eye is along the water [m], counted from a place fixed to the planet: a still eye stays where it is as the wave leans. Counted
 * from the planet's middle on the leaning surface's own axes, as until 1 Jan 2027, it went by tens of metres an image, and the ripples boiled.
 */
export function alongWater(up: Vec3, mR: number): [number, number] {
  const from = unit(up.map((x) => Math.round(x / PLACES) * PLACES) as Vec3);
  const d = [0, 1, 2].map((k) => mR * (up[k]! - from[k]!)) as Vec3;
  const x = unit(cross(Math.abs(from[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], from));
  return [dot(d, x), dot(d, cross(x, from))];
}
/** the uniform's floats: eleven vec4 and the sky's nine harmonics */
export const UNDER_WAVE_FLOATS = 4 * 20;

const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export interface UnderWaveAt {
  /** metres of water over the eye along the vertical; under 0: the eye over it */
  depth: number;
  /** the surface's way out there, and the vertical, on the body's axes */
  out: Vec3;
  up: Vec3;
  /** the planet's radius [m] */
  radius: number;
}

/** how far under the camera the rising water is when the pass is made ready [m]: ten seconds ahead, it rises by 11 m each at most */
export const WAVE_SOON_M = 120;
/** Whether a giant wave rises to the camera on Miller: its pass compiled now, not once the lens is cut — its first frames were drawn without. */
export function waveComing(near: Pick<LocalPatch, "centre" | "axes">, mR: number, tSec: number): boolean {
  const eye = near.axes.map((a) => -dot(near.centre, a) * mR) as Vec3;
  const r = Math.hypot(...eye);
  if (!(r - mR < 1400)) return false;
  const h = millerWaves([eye[0] / r, eye[1] / r, eye[2] / r], tSec, mR);
  return h > SHALLOW_M && h - (r - mR) > -WAVE_SOON_M;
}

/** The water over the camera on Miller, null: none near it. `near` in units of its radius, `mR` metres each; `tSec` the waves' clock. */
export function underWaveAt(near: Pick<LocalPatch, "centre" | "axes">, mR: number, tSec: number): UnderWaveAt | null {
  const eye = near.axes.map((a) => -dot(near.centre, a) * mR) as Vec3;
  const r = Math.hypot(...eye);
  const up: Vec3 = [eye[0] / r, eye[1] / r, eye[2] / r];
  // (no wave stands higher: nothing read)
  if (!(r - mR < 1400)) return null;
  const sea = (q: Vec3) => millerWaves(q, tSec, mR);
  const h = sea(up);
  const depth = h - (r - mR);
  // (the knee-deep sea between them: nobody is under it)
  if (depth < -WAVE_NEAR_M || h < SHALLOW_M) return null;
  const e1 = unit(cross(Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], up));
  const e2 = cross(up, e1);
  const step = 20;
  const at = (e: Vec3, m: number) => sea(unit([up[0] + (e[0] * m) / mR, up[1] + (e[1] * m) / mR, up[2] + (e[2] * m) / mR]));
  const [s1, s2] = [(at(e1, step) - at(e1, -step)) / (2 * step), (at(e2, step) - at(e2, -step)) / (2 * step)];
  const out = unit([up[0] - s1 * e1[0] - s2 * e2[0], up[1] - s1 * e1[1] - s2 * e2[1], up[2] - s1 * e1[2] - s2 * e2[2]]);
  return { depth, out, up, radius: mR };
}

/** The shader's uniform (under-wave.wgsl U): the view and the light from the camera's rest frame to the surface's own axes. */
export function underWaveUniform(
  w: UnderWaveAt,
  v: {
    near: Pick<LocalPatch, "axes">;
    camera: Pick<CameraFrame, "right" | "up" | "fwd">;
    fovDegrees: number;
    width: number;
    height: number;
    time: number;
    probe: Pick<PlanetProbe, "sh" | "dir">;
    /** what a light of 1 is in the image, and how many times that is shown */
    exposure: number;
    shown?: number;
  },
  f: Float32Array<ArrayBuffer> = new Float32Array(UNDER_WAVE_FLOATS),
): Float32Array<ArrayBuffer> {
  // the surface's axes on the body's, its x along a direction fixed to the body: the ripples stay where they are as the eye turns
  const x = unit(cross(Math.abs(w.out[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], w.out));
  const z = cross(x, w.out);
  const A = [x, w.out, z];
  /** from the camera's rest frame (the ZAMO's axes) to them */
  const on = (d: Vec3): Vec3 => {
    const b: Vec3 = v.near.axes.reduce<Vec3>((s, a, k) => ((s[k] = dot(a, d)), s), [0, 0, 0]);
    return [dot(b, A[0]!), dot(b, A[1]!), dot(b, A[2]!)];
  };
  const body = (d: Vec3): Vec3 => [dot(d, A[0]!), dot(d, A[1]!), dot(d, A[2]!)];
  const tan = Math.tan((v.fovDegrees * Math.PI) / 360);
  const times = (d: Vec3, k: number): Vec3 => [d[0] * k, d[1] * k, d[2] * k];
  const sun = on(v.probe.dir);
  const E = (d: Vec3) => irradiance(v.probe.sh, d).map((e) => Math.max(e, 0) * v.exposure) as Vec3;
  const level = E(
    unit([0, 1, 2].map((k) => v.near.axes[0]![k]! * w.out[0] + v.near.axes[1]![k]! * w.out[1] + v.near.axes[2]![k]! * w.out[2]) as Vec3),
  );
  const straight = E(v.probe.dir);
  const wrap = (m: number) => m - Math.floor(m / WRAP_M) * WRAP_M;
  // (the depth along the surface's own way out: a slope's water is nearer to its side than over the head)
  const along = w.depth * dot(w.up, w.out);
  f.set([...times(on(v.camera.right), (tan * v.width) / v.height), along], 0);
  f.set([...times(on(v.camera.up), tan), 0], 4);
  f.set([...on(v.camera.fwd), v.time % 3600], 8);
  f.set([...body(w.up), w.depth], 12);
  // (the light low over the surface, or behind the wave: what reaches the water then is the sky's)
  f.set([...sun, 0.985], 16);
  // (the harmonics hold both: the greater part of what comes from the brightest side taken as its beam, half of the level plane's as the sky's)
  const beam = times(straight, 0.6),
    sky = times(level, 0.5);
  f.set([...beam, 0], 20);
  f.set([...sky, 0], 24);
  f.set([...usedTo(beam as Vec3, sky as Vec3, sun[1]!, along, v.shown), 0], 76);
  f.set([...WATER.absorb, 0], 28);
  f.set([...WATER.back, WATER.onward], 32);
  const [px, pz] = alongWater(w.up, w.radius);
  f.set([wrap(px), wrap(pz), (2 * tan) / v.height, LENS_M], 36);
  const turned = turnHarmonics(v.probe.sh, (d) => backFrom(A, v.near.axes, d));
  turned.forEach((c, k) => f.set([...times(c, v.exposure), 0], 40 + 4 * k));
  return f;
}

/** a direction of the surface's axes in the camera's rest frame */
function backFrom(A: readonly Vec3[], axes: readonly Vec3[], d: Vec3): Vec3 {
  const b = [0, 1, 2].map((k) => A[0]![k]! * d[0] + A[1]![k]! * d[1] + A[2]![k]! * d[2]);
  return [0, 1, 2].map((k) => axes[0]![k]! * b[0]! + axes[1]![k]! * b[1]! + axes[2]![k]! * b[2]!) as Vec3;
}
const basis = (d: Vec3) => [
  0.282095,
  0.488603 * d[1],
  0.488603 * d[2],
  0.488603 * d[0],
  1.092548 * d[0] * d[1],
  1.092548 * d[1] * d[2],
  0.315392 * (3 * d[2] * d[2] - 1),
  1.092548 * d[0] * d[2],
  0.546274 * (d[0] * d[0] - d[1] * d[1]),
];
const BANDS = [Math.PI, 2.094395, 2.094395, 2.094395, 0.785398, 0.785398, 0.785398, 0.785398, 0.785398];
/** the irradiance of a sky of harmonics on a plane turned towards `d` (trace.wgsl shIrradiance) */
function irradiance(sh: readonly Vec3[], d: Vec3): Vec3 {
  const b = basis(d);
  return [0, 1, 2].map((c) => sh.reduce((s, h, k) => s + BANDS[k]! * b[k]! * h[c]!, 0)) as Vec3;
}
// (a hundred and sixty ways, even over the sphere: nine harmonics are found again from them to a thousandth)
const WAYS: Vec3[] = Array.from({ length: 160 }, (_, i) => {
  const y = 1 - (2 * i + 1) / 160,
    r = Math.sqrt(1 - y * y),
    a = i * 2.399963229728653;
  return [r * Math.cos(a), y, r * Math.sin(a)];
});
/** the same sky on other axes: `to` gives a direction of theirs on the harmonics' own */
export function turnHarmonics(sh: readonly Vec3[], to: (d: Vec3) => Vec3): Vec3[] {
  const out: Vec3[] = sh.map(() => [0, 0, 0]);
  for (const d of WAYS) {
    const own = basis(to(d)),
      b = basis(d);
    const L = [0, 1, 2].map((c) => sh.reduce((s, h, k) => s + own[k]! * h[c]!, 0));
    for (let k = 0; k < 9; k++) for (let c = 0; c < 3; c++) out[k]![c]! += (L[c]! * b[k]! * 4 * Math.PI) / WAYS.length;
  }
  return out;
}

const LABEL = "miller: under the wave";
const FORMAT = "rgba16float";
/** the water's own image: this many times narrower and lower than the largest it is laid on */
const WATER_DIV = 2;
export class UnderWave {
  /** the water into its own image, that image laid over the picture, what drifts in it */
  private water: GPURenderPipeline | null = null;
  private pipe: GPURenderPipeline | null = null;
  private specks: GPURenderPipeline | null = null;
  /** (a measure's lever) the water without what drifts in it */
  specksOff = false;
  private asked = false;
  private uni: GPUBuffer | null = null;
  private image: GPUTexture | null = null;
  private smp: GPUSampler | null = null;
  private data = new Float32Array(UNDER_WAVE_FLOATS);
  /** frames it was drawn in (the tests, the census) */
  drawn = 0;
  constructor(private device: GPUDevice) {}
  get ready() {
    return !!this.pipe && !!this.water;
  }
  /** Compiled when a wave comes near the camera, before it is over it. */
  prepare() {
    if (this.asked) return;
    this.asked = true;
    this.uni = this.device.createBuffer({
      size: this.data.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      label: LABEL,
    });
    this.smp = this.device.createSampler({ magFilter: "linear", minFilter: "linear" });
    const module = this.device.createShaderModule({ code: shader, label: LABEL });
    const make = (
      vs: string,
      fs: string,
      colour: GPUBlendComponent | null,
      topology: GPUPrimitiveTopology,
      into: (p: GPURenderPipeline) => void,
    ) =>
      void this.device
        .createRenderPipelineAsync({
          label: LABEL,
          layout: "auto",
          vertex: { module, entryPoint: vs },
          // (the image's alpha as it was)
          fragment: {
            module,
            entryPoint: fs,
            targets: [
              colour ? { format: FORMAT, blend: { color: colour, alpha: { srcFactor: "zero", dstFactor: "one" } } } : { format: FORMAT },
            ],
          },
          primitive: { topology },
        })
        .then(into, (e) => console.error(`under the wave, ${fs}:`, e));
    make("vs", "waterFs", null, "triangle-list", (p) => (this.water = p));
    make("vs", "fs", { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" }, "triangle-list", (p) => (this.pipe = p));
    // (light added to the water's)
    make("speckVs", "speckFs", { srcFactor: "one", dstFactor: "one" }, "triangle-strip", (p) => (this.specks = p));
  }
  /** Over the finished image, after its history: the water is its own, and still from frame to frame. `images`: the render's, and the one
   *  shown when it is another (the temporal upsampling's), each whole. */
  encode(
    enc: GPUCommandEncoder,
    images: readonly GPUTexture[],
    fill: (into: Float32Array<ArrayBuffer>) => void,
    stamp: (name: string) => unknown,
  ) {
    if (!this.pipe || !this.water || !this.uni || !this.smp || !images.length) return;
    const size = [0, 1].map((k) => Math.max(1, Math.ceil(Math.max(...images.map((i) => (k ? i.height : i.width))) / WATER_DIV))) as [
      number,
      number,
    ];
    if (this.image?.width !== size[0] || this.image.height !== size[1]) {
      this.image?.destroy();
      this.image = this.device.createTexture({
        label: LABEL,
        size,
        format: FORMAT,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
    }
    fill(this.data);
    // (the angle of a pixel of that image: its half-view's tangent over half its rows)
    this.data[27] = (2 * Math.hypot(this.data[4]!, this.data[5]!, this.data[6]!)) / size[1];
    this.device.queue.writeBuffer(this.uni, 0, this.data);
    const uniform = { binding: 0, resource: { buffer: this.uni } };
    const bound = (p: GPURenderPipeline, more: GPUBindGroupEntry[] = []) =>
      this.device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [uniform, ...more] });
    const view = this.image.createView();
    const pass = (to: GPUTextureView, loadOp: GPULoadOp) =>
      enc.beginRenderPass({
        label: LABEL,
        colorAttachments: [{ view: to, loadOp, storeOp: "store", clearValue: [0, 0, 0, 0] }],
        timestampWrites: stamp(LABEL) as GPURenderPassTimestampWrites | undefined,
      });
    const water = pass(view, "clear");
    water.setPipeline(this.water);
    water.setBindGroup(0, bound(this.water));
    water.draw(3);
    water.end();
    const laid = bound(this.pipe, [
      { binding: 1, resource: view },
      { binding: 2, resource: this.smp },
    ]);
    const adrift = this.specksOff ? null : this.specks;
    const specks = adrift && bound(adrift);
    for (const image of images) {
      const rp = pass(image.createView({ baseMipLevel: 0, mipLevelCount: 1 }), "load");
      rp.setPipeline(this.pipe);
      rp.setBindGroup(0, laid);
      rp.draw(3);
      if (adrift && specks) {
        rp.setPipeline(adrift);
        rp.setBindGroup(0, specks);
        rp.draw(4, SPECKS);
      }
      rp.end();
    }
    this.drawn++;
  }
}
