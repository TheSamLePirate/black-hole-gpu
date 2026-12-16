// The Earth's maps for the tracer (assets/earth), packed on the GPU:
//   cube (rgba8, a cube map): the day colour (sRGB) and the cloud cover (alpha)
//   night (rg8, a cube map): the city lights (r: the night map's red channel — its dark blue ground has
//     almost none); g: the clouds of the day, the real weather's (PLAN-CIEL C2: day-clouds.ts), 0 till then
//   elev (rg16float, equirectangular): the height above the sea [m] (NOAA's ETOPO 2022:
//     scripts/build-earth-relief.py), the oceans (1) — the relief's normals taken from the heights by the
//     tracer
// The cube maps' faces: `ft` looks at Greenwich (lat 0, lon 0), `rt` at 90° E, `up` at the north pole
// (Greenwich at its bottom edge), `dn` at the south pole (Greenwich at its top edge): on the Earth's
// own axes q (x Greenwich, y 90° E, z north), the cube's direction is (q.y, q.z, q.x) — its faces +X…−Z
// are then rt, lf, up, dn, ft, bk, each seen from outside the way the maps are drawn.
// Two tiers: "med" (faces 2048², the equirectangular maps 4096 × 2048), loaded with the solar
// system's maps; "high" (faces 4096², 8192 × 4096), when the camera comes near the Earth.

import dayMedFt from "../../assets/earth/day-med/ft.jpg";
import dayMedBk from "../../assets/earth/day-med/bk.jpg";
import dayMedLf from "../../assets/earth/day-med/lf.jpg";
import dayMedRt from "../../assets/earth/day-med/rt.jpg";
import dayMedUp from "../../assets/earth/day-med/up.jpg";
import dayMedDn from "../../assets/earth/day-med/dn.jpg";
import dayHighFt from "../../assets/earth/day-high/ft.jpg";
import dayHighBk from "../../assets/earth/day-high/bk.jpg";
import dayHighLf from "../../assets/earth/day-high/lf.jpg";
import dayHighRt from "../../assets/earth/day-high/rt.jpg";
import dayHighUp from "../../assets/earth/day-high/up.jpg";
import dayHighDn from "../../assets/earth/day-high/dn.jpg";
import cloudMedFt from "../../assets/earth/cloud-med/ft.jpg";
import cloudMedBk from "../../assets/earth/cloud-med/bk.jpg";
import cloudMedLf from "../../assets/earth/cloud-med/lf.jpg";
import cloudMedRt from "../../assets/earth/cloud-med/rt.jpg";
import cloudMedUp from "../../assets/earth/cloud-med/up.jpg";
import cloudMedDn from "../../assets/earth/cloud-med/dn.jpg";
import cloudHighFt from "../../assets/earth/cloud-high/ft.jpg";
import cloudHighBk from "../../assets/earth/cloud-high/bk.jpg";
import cloudHighLf from "../../assets/earth/cloud-high/lf.jpg";
import cloudHighRt from "../../assets/earth/cloud-high/rt.jpg";
import cloudHighUp from "../../assets/earth/cloud-high/up.jpg";
import cloudHighDn from "../../assets/earth/cloud-high/dn.jpg";
import nightFt from "../../assets/earth/night/ft.jpg";
import nightBk from "../../assets/earth/night/bk.jpg";
import nightLf from "../../assets/earth/night/lf.jpg";
import nightRt from "../../assets/earth/night/rt.jpg";
import nightUp from "../../assets/earth/night/up.jpg";
import nightDn from "../../assets/earth/night/dn.jpg";
import oceanMed from "../../assets/earth/ocean-med.jpg";
import oceanHigh from "../../assets/earth/ocean-high.jpg";
/** the oceans' mask (1 the sea), 4096 × 2048 equirectangular — the sea's own life's on the CPU too (game/seasim.ts) */
export const OCEAN_MASK_URL = oceanMed;
import reliefMed from "../../assets/earth/relief-med.bin";
import reliefHigh from "../../assets/earth/relief-high.bin";
import ktxMedRt from "../../assets/earth/ktx2/med-rt.ktx2";
import ktxMedLf from "../../assets/earth/ktx2/med-lf.ktx2";
import ktxMedUp from "../../assets/earth/ktx2/med-up.ktx2";
import ktxMedDn from "../../assets/earth/ktx2/med-dn.ktx2";
import ktxMedFt from "../../assets/earth/ktx2/med-ft.ktx2";
import ktxMedBk from "../../assets/earth/ktx2/med-bk.ktx2";
import ktxHighRt from "../../assets/earth/ktx2/high-rt.ktx2";
import ktxHighLf from "../../assets/earth/ktx2/high-lf.ktx2";
import ktxHighUp from "../../assets/earth/ktx2/high-up.ktx2";
import ktxHighDn from "../../assets/earth/ktx2/high-dn.ktx2";
import ktxHighFt from "../../assets/earth/ktx2/high-ft.ktx2";
import ktxHighBk from "../../assets/earth/ktx2/high-bk.ktx2";
import { KTX_PRIORITY, ktxFormat, ktxLevels, ktxTarget, writeLevels } from "./ktx2";
import { type HeightMap, loadHeights } from "./heights-file";

export type EarthTier = "med" | "high";

/** the faces in the cube's layer order: +X, −X, +Y, −Y, +Z, −Z */
type Faces = [string, string, string, string, string, string];
const SETS: Record<EarthTier, { size: number; day: Faces; cloud: Faces; ocean: string; relief: string; w: number }> = {
  med: {
    size: 2048,
    w: 4096,
    day: [dayMedRt, dayMedLf, dayMedUp, dayMedDn, dayMedFt, dayMedBk],
    cloud: [cloudMedRt, cloudMedLf, cloudMedUp, cloudMedDn, cloudMedFt, cloudMedBk],
    ocean: oceanMed,
    relief: reliefMed,
  },
  high: {
    size: 4096,
    w: 8192,
    day: [dayHighRt, dayHighLf, dayHighUp, dayHighDn, dayHighFt, dayHighBk],
    cloud: [cloudHighRt, cloudHighLf, cloudHighUp, cloudHighDn, cloudHighFt, cloudHighBk],
    ocean: oceanHigh,
    relief: reliefHigh,
  },
};
const NIGHT: Faces = [nightRt, nightLf, nightUp, nightDn, nightFt, nightBk];
// the day cube GPU-compressed (scripts/build-ktx2.ts: day colour, cloud cover as alpha; mip-mapped)
const KTX: Record<EarthTier, Faces> = {
  med: [ktxMedRt, ktxMedLf, ktxMedUp, ktxMedDn, ktxMedFt, ktxMedBk],
  high: [ktxHighRt, ktxHighLf, ktxHighUp, ktxHighDn, ktxHighFt, ktxHighBk],
};

// Only completion promises are retained: bodies live in the browser's HTTP/SW cache, not JS memory.
const downloads = new Map<string, Promise<void>>();

/** Whether to warm the Earth's maps ahead of need (≈ 24 MB): not when the browser says the user asked
 * to spare the connection (Save-Data) — the maps then come when a view of the Earth needs them. */
export function earthPrefetchWanted(
  nav: { connection?: { saveData?: boolean } } | undefined = globalThis.navigator as { connection?: { saveData?: boolean } } | undefined,
): boolean {
  return !nav?.connection?.saveData;
}

/** Warm the medium Earth maps independently of the scene, without decoding or allocating VRAM.
 * Use the GPU's preferred representation, not both compressed and JPEG day/cloud cubes.
 * Failed requests are evicted so later prefetches or normal on-demand loading can retry. */
export function prefetchEarthMaps(
  device: Pick<GPUDevice, "features">,
  fetcher: (url: string) => Promise<Response> = (url) => fetch(url, { cache: "force-cache", priority: "low" }),
): Promise<void> {
  const color = ktxTarget(device) === "rgba" ? [...SETS.med.day, ...SETS.med.cloud] : KTX.med;
  const urls = [...color, ...NIGHT, SETS.med.ocean, SETS.med.relief];
  const tasks = urls.map((url) => {
    let task = downloads.get(url);
    if (!task) {
      task = Promise.resolve()
        .then(() => fetcher(url))
        .then(async (response) => {
          if (!response.ok) throw new Error(`${url}: ${response.status}`);
          await response.arrayBuffer(); // consume fully to populate the cache, then discard the body
        });
      downloads.set(url, task);
      const pending = task;
      void task.catch(() => {
        if (downloads.get(url) === pending) downloads.delete(url);
      });
    }
    return task;
  });
  return Promise.all(tasks).then(() => {});
}

/**
 * The day cube from its KTX2 faces, in this GPU's compressed format (BC7, ASTC): a quarter of rgba8's
 * memory. Null when it has none, or the transcoder is not there (the JPEG faces then).
 */
async function compressedCube(device: GPUDevice, tier: EarthTier): Promise<GPUTexture | null> {
  const target = ktxTarget(device);
  if (target === "rgba") return null;
  let cube: GPUTexture | null = null;
  // (the six faces asked at once, first in the transcoder's queue — KTX_PRIORITY.earth —, written in their order as they come: asked
  // one after the other, each waited behind every planet's map — the iPad, 9 Dec 2026: the Earth's maps at 148 s)
  const faces = Array.from({ length: 6 }, (_, f) => ktxLevels(KTX[tier][f]!, target, KTX_PRIORITY.earth));
  for (const p of faces) p.catch(() => {});
  try {
    for (let f = 0; f < 6; f++) {
      // (a face that failed — a download cut mid-body, the transcoder's error — asked once more before the whole cube goes to the JPEGs:
      // their rgba8 cube is four times the compressed one's memory, 128 MiB at 2048², and on the iPad over KLAX, 9 Dec 2026, that
      // fallback's 96 MiB more came as iOS closed Safari's GPU process)
      const k = await faces[f]!.catch((e) => {
        console.warn(`Compressed Earth map face ${f} failed, asked again:`, e);
        return ktxLevels(KTX[tier][f]!, target, KTX_PRIORITY.earth);
      });
      cube ??= device.createTexture({
        size: [k.width, k.height, 6],
        format: ktxFormat(target),
        mipLevelCount: k.levels.length,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
      writeLevels(device, cube, k.levels, k.width, k.height, target, f);
    }
    return cube;
  } catch (e) {
    console.warn("Compressed Earth maps unavailable, JPEG instead:", e);
    cube?.destroy();
    return null;
  }
}
const NIGHT_SIZE = 2048;
/** (lightEarthMaps — PLAN-REGLAGES-MACHINES M2, 10 Dec 2026 —: the night's lights at 1024² a face, 16 MiB of rg8 with mips instead
 *  of 64; the relief map at half its width, 2048 × 1024 on the iPad's tier, 11 MiB of rg16float instead of 43. The tracer reads
 *  their sizes — textureDimensions —, the ground's heights on the CPU stay whole) */
const NIGHT_SIZE_LIGHT = 1024;

/** The Earth's heights [m] as the tracer has them (its elev map: their texels), W × H equirectangular. */
export type EarthHeights = HeightMap;

export interface EarthMaps {
  cube: GPUTexture;
  night: GPUTexture;
  elev: GPUTexture;
  /** the heights on the CPU (the ground the ship stands on): null for the placeholder */
  heights: EarthHeights | null;
  tier: EarthTier | null;
  /** made light (lightEarthMaps): the night's lights at 1024², the relief map at half its width */
  light?: boolean;
}

/** the night map's dark ground (its level under which nothing is lit) and the power its light is drawn with (trace.wgsl
 *  earthGround: pow(max(l − 0.07, 0) / 0.93, 1.4)) — the lights' mips keep that light's mean (lightsDown) */
export const LIGHTS_FLOOR = 0.07;
export const LIGHTS_POW = 1.4;
/** (CPU twin of PACK's downLights, for its tests) a lights level from the four texels above it */
export function lightsDown(r: readonly number[]): number {
  const f = r.reduce((a, x) => a + lightsDrawn(x), 0) / r.length;
  return f > 0 ? LIGHTS_FLOOR + (1 - LIGHTS_FLOOR) * f ** (1 / LIGHTS_POW) : r.reduce((a, b) => a + b, 0) / r.length;
}
/** the light the tracer draws for a level l of the night map (its lamp's power) */
export function lightsDrawn(l: number): number {
  return (Math.max(l - LIGHTS_FLOOR, 0) / (1 - LIGHTS_FLOOR)) ** LIGHTS_POW;
}

const PACK = /* wgsl */ `
@group(0) @binding(0) var a: texture_2d<f32>;
@group(0) @binding(1) var b: texture_2d<f32>;
@group(0) @binding(2) var c: texture_2d<f32>;
@group(0) @binding(3) var s: sampler;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
  let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: V;
  o.p = vec4f(uv * 2.0 - 1.0, 0.0, 1.0);
  o.uv = vec2f(uv.x, 1.0 - uv.y);
  return o;
}
// a face: the day colour, the cloud cover
@fragment fn face(v: V) -> @location(0) vec4f {
  return vec4f(textureSampleLevel(a, s, v.uv, 0.0).rgb, textureSampleLevel(b, s, v.uv, 0.0).r);
}
// the city lights (r), no clouds of the day yet (g)
@fragment fn lights(v: V) -> @location(0) vec4f {
  return vec4f(textureLoad(a, vec2u(v.p.xy), 0).r, 0.0, 0.0, 1.0);
}
// the heights [m], from their whole metres (r16sint), and the oceans (b)
@group(0) @binding(4) var m: texture_2d<i32>;
@fragment fn elev(v: V) -> @location(0) vec4f {
  return vec4f(f32(textureLoad(m, vec2i(v.p.xy), 0).r), textureSampleLevel(b, s, v.uv, 0.0).r, 0.0, 1.0);
}
// a mip level from the one above (2 × 2 texels): colour averaged in linear light, or plainly
fn quad(p: vec2u) -> array<vec4f, 4> {
  return array<vec4f, 4>(textureLoad(a, 2u * p, 0), textureLoad(a, 2u * p + vec2u(1u, 0u), 0),
    textureLoad(a, 2u * p + vec2u(0u, 1u), 0), textureLoad(a, 2u * p + vec2u(1u, 1u), 0));
}
@fragment fn downSrgb(v: V) -> @location(0) vec4f {
  let q = quad(vec2u(v.p.xy));
  var rgb = vec3f(0.0);
  var al = 0.0;
  for (var i = 0; i < 4; i++) { rgb += pow(q[i].rgb, vec3f(2.2)); al += q[i].a; }
  return vec4f(pow(rgb * 0.25, vec3f(1.0 / 2.2)), al * 0.25);
}
@fragment fn downLin(v: V) -> @location(0) vec4f {
  let q = quad(vec2u(v.p.xy));
  return (q[0] + q[1] + q[2] + q[3]) * 0.25;
}
// the city lights' level (r): the light the tracer draws averaged — its law pow(max(l − ${LIGHTS_FLOOR}, 0) / ${1 - LIGHTS_FLOOR}, ${LIGHTS_POW})
// (trace.wgsl earthGround, shadeLite, cityGlowUp) —, put back into the map's own scale; where none is lit, the dark ground's mean.
// Averaged plainly (15 Dec 2026: Sam's view from 59 445 km), a town in a dark countryside fell under the floor once its texel
// was a few times wider than it: the cities faded out with the distance, at the same exposure. g (the day's clouds) plainly
@fragment fn downLights(v: V) -> @location(0) vec4f {
  let q = quad(vec2u(v.p.xy));
  var f = 0.0;
  var l = 0.0;
  for (var i = 0; i < 4; i++) {
    f += pow(max(q[i].r - ${LIGHTS_FLOOR}, 0.0) / ${1 - LIGHTS_FLOOR}, ${LIGHTS_POW});
    l += q[i].r;
  }
  f *= 0.25;
  let r = select(l * 0.25, ${LIGHTS_FLOOR} + ${1 - LIGHTS_FLOOR} * pow(f, ${1 / LIGHTS_POW}), f > 0.0);
  return vec4f(r, (q[0].g + q[1].g + q[2].g + q[3].g) * 0.25, 0.0, 1.0);
}
`;

const levels = (n: number) => Math.floor(Math.log2(n)) + 1;

/** Placeholders (one texel each) until the maps are loaded. */
export function placeholderEarth(device: GPUDevice): EarthMaps {
  const mk = (format: GPUTextureFormat, layers: number, px: Uint8Array<ArrayBuffer>) => {
    const t = device.createTexture({
      size: [1, 1, layers],
      format,
      viewFormats: format === "rgba8unorm" ? ["rgba8unorm-srgb"] : [],
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    for (let l = 0; l < layers; l++) device.queue.writeTexture({ texture: t, origin: [0, 0, l] }, px, {}, [1, 1]);
    return t;
  };
  return {
    cube: mk("rgba8unorm", 6, new Uint8Array([40, 60, 90, 0])),
    night: mk("rg8unorm", 6, new Uint8Array([0, 0])),
    elev: mk("rg16float", 1, new Uint8Array([0, 0, 0, 0])),
    heights: null,
    tier: null,
  };
}

// (PLAN-REGLAGES-MACHINES B5: the packer's module and pipelines kept a device — before, a new Packer made them anew at each load)
const packers = new WeakMap<GPUDevice, { mod: GPUShaderModule; pipes: Map<string, Promise<GPURenderPipeline>> }>();

class Packer {
  private mod: GPUShaderModule;
  private pipes: Map<string, Promise<GPURenderPipeline>>;
  private samp: GPUSampler;
  constructor(private device: GPUDevice) {
    let cache = packers.get(device);
    if (!cache) packers.set(device, (cache = { mod: device.createShaderModule({ code: PACK, label: "earth pack" }), pipes: new Map() }));
    this.mod = cache.mod;
    this.pipes = cache.pipes;
    this.samp = device.createSampler({ magFilter: "linear", minFilter: "linear", addressModeU: "repeat" });
  }
  /** (B5, 16 Dec 2026 — LOAD-4: compiled asynchronously, awaited by the load; a refusal forgotten, asked again) */
  private pipe(entry: string, format: GPUTextureFormat): Promise<GPURenderPipeline> {
    const key = `${entry}/${format}`;
    let p = this.pipes.get(key);
    if (!p) {
      p = this.device.createRenderPipelineAsync({
        layout: "auto",
        vertex: { module: this.mod, entryPoint: "vs" },
        fragment: { module: this.mod, entryPoint: entry, targets: [{ format }] },
        primitive: { topology: "triangle-list" },
      });
      p.catch(() => this.pipes.delete(key));
      this.pipes.set(key, p);
    }
    return p;
  }
  /** a full-screen pass of `entry` into one level of one layer of dst, reading a, b, c */
  async draw(entry: string, dst: GPUTexture, layer: number, level: number, src: GPUTextureView[]) {
    const d = this.device;
    const p = await this.pipe(entry, dst.format);
    const layout = p.getBindGroupLayout(0);
    // (an entry point's layout holds only the bindings it uses)
    const used = entry === "face" ? [0, 1, 3] : entry === "elev" ? [1, 3, 4] : [0];
    const bind = d.createBindGroup({
      layout,
      entries: used.map((b) => ({ binding: b, resource: b === 3 ? this.samp : b === 4 ? src[0]! : src[b]! })),
    });
    const enc = d.createCommandEncoder();
    const pass = enc.beginRenderPass({
      colorAttachments: [
        {
          view: dst.createView({ dimension: "2d", baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel: level, mipLevelCount: 1 }),
          loadOp: "clear",
          storeOp: "store",
          clearValue: [0, 0, 0, 0],
        },
      ],
    });
    pass.setPipeline(p);
    pass.setBindGroup(0, bind);
    pass.draw(3);
    pass.end();
    d.queue.submit([enc.finish()]);
  }
  /** the mip chain of one layer, from its level 0 */
  async mips(dst: GPUTexture, layer: number, mode: "srgb" | "lin" | "lights") {
    const entry = mode === "srgb" ? "downSrgb" : mode === "lights" ? "downLights" : "downLin";
    for (let l = 1; l < dst.mipLevelCount; l++) {
      const above = dst.createView({ dimension: "2d", baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel: l - 1, mipLevelCount: 1 });
      await this.draw(entry, dst, layer, l, [above]);
    }
  }
}

/** (the downloads, counted by the loading screen) */
let get: (url: string) => Promise<Response> = (u) => fetch(u);

/** An image into a new texture (level 0 only), in the given format (r8unorm: its red channel). */
async function upload(device: GPUDevice, url: string, format: GPUTextureFormat = "rgba8unorm") {
  const blob = await (await get(url)).blob();
  const img = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const t = device.createTexture({
    size: [img.width, img.height],
    format,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  device.queue.copyExternalImageToTexture({ source: img }, { texture: t }, [img.width, img.height]);
  img.close();
  return t;
}

export async function loadEarthMaps(
  device: GPUDevice,
  tier: EarthTier,
  fetcher?: (url: string) => Promise<Response>,
  light = false,
): Promise<EarthMaps> {
  if (fetcher) get = fetcher;
  const set = SETS[tier];
  const pk = new Packer(device);
  const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC;
  const nightSize = light ? NIGHT_SIZE_LIGHT : NIGHT_SIZE;
  const night = device.createTexture({
    size: [nightSize, nightSize, 6],
    format: "rg8unorm",
    mipLevelCount: levels(nightSize),
    usage,
    label: `the Earth's night lights ${nightSize}²`,
  });
  let cube = await compressedCube(device, tier);
  if (!cube) {
    cube = device.createTexture({
      size: [set.size, set.size, 6],
      format: "rgba8unorm",
      viewFormats: ["rgba8unorm-srgb"],
      mipLevelCount: levels(set.size),
      usage,
    });
    // (face by face: a few large images decoded at a time)
    for (let f = 0; f < 6; f++) {
      const [day, cloud] = await Promise.all([upload(device, set.day[f]!), upload(device, set.cloud[f]!, "r8unorm")]);
      await pk.draw("face", cube, f, 0, [day.createView(), cloud.createView()]);
      await pk.mips(cube, f, "srgb");
      day.destroy();
      cloud.destroy();
    }
  }
  for (let f = 0; f < 6; f++) {
    const lights = await upload(device, NIGHT[f]!, "r8unorm");
    await pk.draw("lights", night, f, 0, [lights.createView()]);
    await pk.mips(night, f, "lights");
    lights.destroy();
  }
  const [heights, o] = await Promise.all([loadHeights(set.relief, get), upload(device, set.ocean, "r8unorm")]);
  const w = light ? set.w / 2 : set.w;
  const elev = device.createTexture({
    size: [w, w / 2],
    format: "rg16float",
    mipLevelCount: levels(w),
    usage,
    label: `the Earth's relief map ${w}×${w / 2}`,
  });
  const whole = device.createTexture({
    size: [heights.W, heights.H],
    format: "r16sint",
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  device.queue.writeTexture({ texture: whole }, heights.map, { bytesPerRow: heights.W * 2 }, [heights.W, heights.H]);
  await pk.draw("elev", elev, 0, 0, [whole.createView(), o.createView()]);
  await pk.mips(elev, 0, "lin");
  whole.destroy();
  o.destroy();
  await device.queue.onSubmittedWorkDone();
  return { cube, night, elev, heights, tier, light };
}
