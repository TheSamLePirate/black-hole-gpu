// The near sea in the game (docs/PLAN-MER-PROCHE-AAA.md): within some hundred metres of the Earth's sea, the water of src/sea/near/ —
// breakers, foam, the wash on the sand, the view under water — takes the place of the game's own, which keeps the rest of it out to the
// horizon. This part decides when, reads the coast (near-coast.ts), hands the frame over and lays the water's image back; the water
// itself, its Three.js host and its workers are fetched the first time they serve (/near-sea/index.js).
import shader from "../shaders/near-sea.wgsl" with { type: "text" };
import type { NearCamera, NearSeaQuality, NearSeaState, Vec3 } from "./near/frame";
import type { NearSea } from "./near/host";
import type { SeaHeard } from "../audio/sea-voice";
import type { SeaWorld } from "./world";
import { inMediterranean } from "../system/shore-relief";
import { ROTOR_OVER_M, washBack, washHold, washReach, washRing, washShare, washTorn } from "./rotor-wash";
import { CELL, Coast, type CoastAnchor, coastAnchor, SIDE, toLocal } from "./near-coast";

/** drawn whole under this height over the sea, gone at the second [m] */
export const NEAR_SEA_TOP = [170, 260] as const;
/** its image gives way to the game's sea between these distances [m] */
export const NEAR_SEA_FAR = [700, 1500] as const;
/**
 * The sizes of its water (vendor/overclock water.js WATER_QUALITY has the others'). medium: theirs, but the water in motion 43 m wide about the eye
 * instead of 64, its cells as fine, the squares about it as wide as theirs with their cells half as wide again (docs/PLAN-MER-PROCHE-AAA.md L2).
 */
export const NEAR_SEA_SIZES = {
  low: "low",
  medium: {
    cells: 256,
    cell: 0.1667,
    still: [1, 4, 16],
    quad: 0.1667,
    rings: 8,
    foam: 1024,
    most: 3,
    ripples: 384,
    spray: 16384,
    clumps: 6000,
  },
  high: "high",
} as const;
/** The size of its image for the game's: a share of its side, never larger than it, nor too small to be one. */
export function nearSize(width: number, height: number, share: number): [number, number] {
  const k = Number.isFinite(share) ? Math.min(Math.max(share, 0.25), 1) : 1;
  return [Math.min(Math.max(Math.round(width * k), 16), width), Math.min(Math.max(Math.round(height * k), 16), height)];
}
/** a new anchor past this way from the last [m]: single floats hold the water's places to some millimetres until there */
const ANCHOR_REACH = 30_000;
/** no sea nearer than this: none of it [m] */
const SHORE_REACH = 900;

export { inMediterranean };
type NearModule = typeof import("./near/index");
const moduleUrl = () => new URL("near-sea/index.js", document.baseURI).href;

/**
 * How fast a craft down on the water takes it along [m/s, east and south]: a third of its own way, 2 m/s at most. The water library takes the whole
 * column under a body along at the body's speed, 6 m/s at most: right for a ship's displacement; a craft 8 m wide sliding on its belly raised a wall
 * of 1.8 m (v²/2g) and a storm that outlasted it by a minute (30 Dec 2026).
 */
export const glided = (speed: number, yaw: number) => {
  const v = Math.min(speed / 3, 2);
  return { x: v * Math.cos(yaw), z: v * Math.sin(yaw) };
};

export interface NearSeaView {
  world: SeaWorld;
  /** the raster draws the frame: the water can lie in it (else only whether there is a sea near is kept) */
  drawable: boolean;
  /** what moves in it: its place [rad], its foot over the mean sea [m], the way it points (from east towards south) [rad], its box
   *  along, up, across [m]; feet: it walks; glides: it slides over the water more than it takes it along (`glided`) */
  bodies: { lat: number; lon: number; h: number; yaw: number; size: Vec3; feet: boolean; speed?: number; glides?: boolean }[];
  /** a rotor or jets pressing on it: from the camera on the local axes [m], its span [m], the share of its weight they hold */
  press: {
    from: Vec3;
    span: number;
    share: number;
    rotor: boolean /** its way over the water, east and south [m/s] */;
    go?: [number, number];
  } | null;
  /** the camera's place [rad], its height over the mean sea [m], and the tide there [m] */
  lat: number;
  lon: number;
  h: number;
  tide?: number;
  /** the camera on the local axes (x east, y up, z south): its place is filled in here */
  camera: Omit<NearCamera, "position">;
  /** the scene's clock [s], and the page's */
  time: number;
  now: number;
  sun: Vec3;
  /** the Sun's light on a face turned to it, in the image's units (the exposure's scale in it) */
  sunlight: Vec3;
  sea: NearSeaState;
  /** the weather over it: how much of it there is (0 … 1), its haze's and fog's extinction [1/m], its rain (0 … 1) */
  weather?: { cover: number; veil: number; rain: number };
  quality: NearSeaQuality;
  /** the side of its image over the game's own (1: as fine): what it costs goes by its pixels (docs/PLAN-MER-PROCHE-AAA.md §7) */
  scale: number;
  /** metres a unit of the scene's depths */
  mPerM: number;
  probe: { texture: GPUTexture; axes: [Vec3, Vec3, Vec3]; scale: number; at: number } | null;
  /** the clouds in volume the probe has not, on the local axes, and what gives them their light (edmunds-clouds.ts sky) */
  clouds?: { texture: GPUTexture; gain: number } | null;
  /** the image's units a unit of radiance (the pre-exposure) */
  pre: number;
}
export interface NearSeaTarget {
  width: number;
  height: number;
  hdr: GPUTexture;
  moments: GPUBuffer;
  sceneDepth: GPUBuffer;
  /** the moving surfaces' motion, asked when the water is drawn (renderer.ts sceneMotion) */
  motion: () => GPUTexture;
  /** what the craft shade of the sea at rest, in the image (ship.ts encodeSeaShadow); null: none */
  shadows?: GPUTexture | null;
}
type Profile = (label: string) => GPUComputePassDescriptor;

/**
 * The coast's water from its Kd490 [1/m] (system/water-kd.ts; 0: unknown, a clear coast): Overclock's own open ocean, lagoon and sea
 * (vendor/overclock water/looks.js) stand near the Kd490 their numbers make (absorption + back-scatter at 490 nm: 0.036, 0.063, 0.118);
 * the last, a silty bay, from the game's far sea at 0.5 (trace.wgsl seaWaterOf). Between two, by the log of Kd490.
 * (Their lagoon and their sea are milky: they send back 12 % of the green light that enters them, a clear coast's water 1 to 3 %. A dark meadow under
 * five metres of it was turquoise, next to black in the IGN's photograph — Sam, 30 Dec 2026. The turquoise is the sand's, seen through it. The murkier coasts, from 0.118 on — the
 * Channel, the Atlantic, Rio —, are as they were.)
 */
const WATERS: [number, Vec3, Vec3][] = [
  [0.036, [0.34, 0.05, 0.025], [0.0007, 0.002, 0.0029]],
  [0.07, [0.36, 0.062, 0.034], [0.0015, 0.004, 0.0052]],
  [0.118, [0.38, 0.088, 0.098], [0.014, 0.022, 0.023]],
  [0.5, [0.4, 0.34, 0.65], [0.17, 0.24, 0.2]],
];
export function coastWater(kd: number): NearSeaState["look"] {
  const k = Math.min(Math.max(kd || 0.063, WATERS[0]![0]), WATERS[WATERS.length - 1]![0]);
  const n = Math.max(
      WATERS.findIndex((w) => k <= w[0]),
      1,
    ),
    a = WATERS[n - 1]!,
    b = WATERS[n]!,
    t = Math.log(k / a[0]) / Math.log(b[0] / a[0]);
  const mix = (p: Vec3, q: Vec3) => p.map((x, c) => +(x + (q[c]! - x) * t).toFixed(4)) as Vec3;
  return { absorption: mix(a[1], b[1]), scattering: mix(a[2], b[2]) };
}
/** the flats' wet sand until one is seen: what the game's ground shows there (trace.wgsl baredGround) */
const FLAT_SAND: Vec3 = [0.2, 0.176, 0.144];
/** A sand's albedo from how it shines on level ground: [the light seen, the sky's on it, the Sun's height (sine), the Sun's facing it] */
export function beachAlbedo(seen: Vec3, sky: Vec3, height: number, sunlight: Vec3): Vec3 {
  const a = seen.map((c, i) => (Math.PI * c) / Math.max(sunlight[i]! * height + sky[i]!, 1e-6)),
    mean = Math.max((a[0]! + a[1]! + a[2]!) / 3, 1e-6),
    to = Math.min(Math.max(mean, 0.06), 0.62);
  // (its hue within what sands have: a lawn's or a lit wall's does not tint it whole)
  return a.map((c, i) => to * Math.min(Math.max(c / mean, [0.95, 0.85, 0.5][i]!), [1.35, 1.08, 1.02][i]!)) as Vec3;
}
/** How much of the light on it a craft's shadow leaves the water: the sky's share of it, and a third of the rest, come in through the water beside. */
export const shadeLeft = (sky: number, sun: number): number => 1 - 0.7 * (sun > 0 ? sun / (sky + sun) : 0);
const FLOATS = 20 + 28 + 4 + 64 + 4 + 8 + 4;
/** so long at most the first image waits for the water laid on an older ground [ms] */
const ASTRAY_MS = 20_000;
/** the ground's news is read again no sooner than this after the last [ms] */
const AGAIN_MS = 2500;

/** the waves are laid anew no sooner than this after the last [ms]: some seconds of work beside the page, and another sea's crests */
const SEA_KEPT_MS = 30_000;
const turned = (a: readonly number[], b: readonly number[]) =>
  Math.acos(
    Math.min(Math.max((a[0]! * b[0]! + a[1]! * b[1]!) / Math.max(Math.hypot(a[0]!, a[1]!) * Math.hypot(b[0]!, b[1]!), 1e-9), -1), 1),
  );
/** The swells its water is made with: a sea never lies quite still. With no swell and no wind to raise one the vendored water has no wave at all, and
 *  could not be made (« failed » after three tries, the game's own sea for good, 30 Dec 2026): three centimetres then, the way the air goes. */
export function leastSwell(sea: NearSeaState): NearSeaState["swell"] {
  const u = Math.hypot(...sea.wind);
  if (sea.swell.length || u > 4) return sea.swell;
  return [{ height: 0.03, period: 6, towards: u > 0.1 ? sea.wind : [1, 0], spread: 14 }];
}
/** The sea has become another one, that a watcher would see: the wind, a swell, the water itself — not a tenth of a knot more. */
export function seaChanged(a: NearSeaState, b: NearSeaState): boolean {
  const ua = Math.hypot(...a.wind),
    ub = Math.hypot(...b.wind);
  if (Math.abs(ua - ub) > Math.max(1.5, 0.25 * ua) || (Math.min(ua, ub) > 3 && turned(a.wind, b.wind) > 0.45)) return true;
  if (a.swell.length !== b.swell.length) return true;
  for (const [i, p] of a.swell.entries()) {
    const q = b.swell[i]!;
    if (Math.abs(p.height - q.height) > Math.max(0.25, 0.2 * p.height) || Math.abs(p.period - q.period) > 1.5) return true;
    if (turned(p.towards, q.towards) > 0.3) return true;
  }
  return a.look.absorption.some((c, i) => Math.abs(c - b.look.absorption[i]!) > 0.25 * c);
}

/** What the sky it mirrors was made from: its light on level water, the way to the Sun, when [ms]. */
export interface MirroredSky {
  light: Vec3;
  sun: Vec3;
  at: number;
}
/** Whether the sky it mirrors is to be made anew — its rough levels are thirty draws, a tenth of a frame's budget at once —: another
 *  light (4 %), a Sun that has turned by half a degree, or half a minute gone by. */
export function skyStale(was: MirroredSky | null, light: Vec3, sun: Vec3, now: number): boolean {
  if (!was || now - was.at > 30_000) return true;
  const most = Math.max(...was.light, ...light);
  if (light.some((c, k) => Math.abs(c - was.light[k]!) > 0.04 * most)) return true;
  return sun[0] * was.sun[0] + sun[1] * was.sun[1] + sun[2] * was.sun[2] < Math.cos(Math.PI / 360);
}
/** The match of the near sea's sky to the one that is seen: `ratio` the seen one over ours, ours made `madeWith` that match; a share of the
 *  way there (1: at once), its limits a storm's night and a sky twice the probe's. */
export function matchSky(now: number, madeWith: number, ratio: number, share: number): number {
  if (!(ratio > 0)) return now;
  const to = madeWith * ratio;
  return Math.min(Math.max(now * (to / now) ** share, 0.015), 2);
}
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Another swell altogether — a half more or less of it, by more than 40 cm, or turned by 25° —: the player's choice, not the weather's
 *  drift; not waited for. */
export function swellJumped(a: NearSeaState, b: NearSeaState): boolean {
  const high = (s: NearSeaState) => Math.hypot(...s.swell.map((w) => w.height));
  const [p, q] = [a.swell[0], b.swell[0]];
  return Math.abs(high(a) - high(b)) > Math.max(0.4, 0.5 * high(a)) || (!!p && !!q && turned(p.towards, q.towards) > 0.43);
}

/** the tide the coast is read at moves by so much at a time [m]; between, the water itself rises */
const LEVEL_STEP_M = 0.5;
/** Whether the water of a coast read at `level` can stand at a tide: it rises or falls by a metre there (host.ts rise). */
const reaches = (level: number, tide: number) => Math.abs(tide - level) <= 1.05;
/** The level to read the coast at for a tide, the one it has now being `now`: kept while the water can rise to it (host.ts: up to a metre). */
export const coastLevel = (tide: number, now: number | null) =>
  now !== null && tide - now > -0.08 && tide - now < LEVEL_STEP_M + 0.15 ? now : Math.floor(tide / LEVEL_STEP_M + 0.1) * LEVEL_STEP_M;

export class NearSeaLayer {
  /** a measure's lever, and the player's setting */
  on = true;
  /** why there is none now, or "drawn" */
  state: string = "off";
  coast: Coast | null = null;
  /** the same coast at the level the tide has come to, being read beside the one drawn */
  private coming: Coast | null = null;
  private anchor: CoastAnchor | null = null;
  private module: Promise<NearModule> | null = null;
  private sea: {
    water: NearSea;
    quality: NearSeaQuality;
    state: NearSeaState;
    coast: Coast;
    clock: number;
    born: number;
    shown?: boolean;
  } | null = null;
  private making = false;
  private failed = 0;
  private share = 0;
  /** what it is still at before it is drawn whole here — its coast read, its water made, its fade in —, null: nothing to wait for */
  get awaited(): string | null {
    const on = ["reading the coast", "making the water", "its bed read again", "the water running up to now"].includes(this.state);
    return on || (this.state === "drawn" && this.share > 0 && this.share < this.wanted) ? `near sea: ${this.state}` : null;
  }
  /** the share it comes to (update) */
  private wanted = 1;
  /** since when its first image waits for its bed; null: it is shown */
  private heldAt: number | null = null;
  private lastNow = 0;
  private lastTime: number | null = null;
  private skyAt = -1e9;
  /** the sky the water has been given */
  private mirrored: MirroredSky | null = null;
  private before: { right: Vec3; up: Vec3; ahead: Vec3; at: Vec3 } | null = null;
  private pipes: {
    in: GPUComputePipeline;
    out: GPUComputePipeline;
    sky: GPUComputePipeline;
    beach: GPUComputePipeline;
    small: GPUComputePipeline;
  } | null = null;
  /** a measure's own side of its image over the game's; null: the setting's (`nearSeaRes`) */
  scale: number | null = null;
  /** how steeply a pixel of its smaller image gives way to the next one (1: straight): the foam and the glints a tenth sharper, seen moving, 30 Dec 2026 */
  crisp = 1.6;
  private asked = false;
  private coastNew = true;
  private shore: GPUTexture;
  private beach: { out: GPUBuffer; back: GPUBuffer; busy: boolean; at: number };
  /** the beach's sand [albedo], from the game's own; null: none seen yet */
  sand: Vec3 | null = null;
  /** weather over it: the sky's light it is given is matched to the one shown, by so much */
  private cloudy = false;
  private skyScale = 1;
  /** the match its sky was last made with; null: no reading of it yet since the weather came */
  private skyWith = 1;
  private skyMatched = false;
  /** the sky seen in the image and the one it mirrors, at the same places [the near sea's units], and the share of the image that showed it */
  skies: Vec3 = [0, 0, 0];
  /** the sky's light on level water [the near sea's units] */
  private skyLight: Vec3 = [0, 0, 0];
  /** the shore's rock, as the sand */
  stone: Vec3 | null = null;
  private U = new Float32Array(FLOATS);
  private uni: GPUBuffer;
  private samp: GPUSampler;
  private skyTex: GPUTexture;
  private noShadow: GPUTexture;
  private noLook: GPUTexture;
  private noDeck: GPUTexture;
  private target: {
    scene: GPUTexture;
    small: GPUTexture | null;
    hdr: GPUTexture;
    hdr0: GPUTextureView;
    width: number;
    height: number;
    w: number;
    h: number;
  } | null = null;

  constructor(
    private device: GPUDevice,
    /** the world whose sea it is */
    public world: SeaWorld,
  ) {
    this.uni = device.createBuffer({ label: "near sea", size: FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.samp = device.createSampler({ addressModeU: "repeat", magFilter: "linear", minFilter: "linear" });
    this.skyTex = device.createTexture({
      label: "near sea sky",
      size: [128, 64],
      format: "rgba16float",
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
    });
    this.noShadow = device.createTexture({
      label: "near sea shadow stub",
      size: [1, 1],
      format: "r8unorm",
      usage: GPUTextureUsage.TEXTURE_BINDING,
    });
    this.noLook = device.createTexture({
      label: "near sea look stub",
      size: [1, 1],
      format: "rgba32uint",
      usage: GPUTextureUsage.TEXTURE_BINDING,
    });
    this.noDeck = device.createTexture({
      label: "near sea clouds stub",
      size: [1, 1],
      format: "rgba16float",
      usage: GPUTextureUsage.TEXTURE_BINDING,
    });
    this.beach = {
      out: device.createBuffer({ label: "near sea beach", size: 64, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }),
      back: device.createBuffer({ label: "near sea beach back", size: 64, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
      busy: false,
      at: -1e9,
    };
    this.shore = device.createTexture({
      label: "near sea shore",
      size: [SIDE, SIDE],
      format: "rg32float",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
  }
  /**
   * The sand's albedo from the game's beach as lit: its light over the Sun's and the sky's on level ground. It goes there slowly — a
   * cloud, a wet patch —, and stays a sand's, a gravel's or a rock's.
   */
  private readBeach(sun: Vec3, sunlight: Vec3) {
    const b = this.beach;
    b.busy = true;
    const skyWith = this.skyWith;
    void b.back
      .mapAsync(GPUMapMode.READ)
      .then(() => {
        const f = new Float32Array(b.back.getMappedRange().slice(0)),
          of = (k: number) => [f[k]!, f[k + 1]!, f[k + 2]!] as Vec3;
        b.back.unmap();
        this.skyLight = of(4);
        this.skies = [f[12]!, f[13]!, f[14]!];
        // (under clouds the probe has them flat, all of one grey: brought to the sky that is seen, step by step)
        if (this.cloudy && f[14]! > 0.02 && f[13]! > 0) {
          this.skyScale = matchSky(this.skyScale, skyWith, f[12]! / f[13]!, this.skyMatched ? 0.6 : 1);
          this.skyMatched = true;
        }
        // (a flat world's beach at dusk too: whatever light its ground is given there, the two sands stay one)
        if (sun[1] < 0.06 && !this.world.flat) return;
        const nearer = (had: Vec3 | null, seen: Vec3) => (had ? (had.map((c, i) => c + (seen[i]! - c) * 0.35) as Vec3) : seen);
        if (f[3]! >= 0.004) this.sand = nearer(this.sand, beachAlbedo(of(0), of(4), sun[1], sunlight));
        // (a rock's faces stand every way: half the Sun it would have level)
        if (f[11]! >= 0.004) this.stone = nearer(this.stone, beachAlbedo(of(8), of(4), 0.5, sunlight));
        this.sea?.water.sand(this.sand, this.stone);
      })
      .catch(() => {})
      .finally(() => (b.busy = false));
  }
  /** the water, for what floats and moves in it (its places on `coast.anchor`'s axes); null: none drawn */
  get water(): NearSea | null {
    return this.sea?.water ?? null;
  }
  /** metres of water over the lens; null: none known */
  get under(): number | null {
    return this.state === "drawn" ? (this.sea?.water.under ?? null) : null;
  }
  /** the distance within which its image leaves nothing of the game's own water [m]; 0: nowhere (not drawn, or coming in) */
  get covers(): number {
    // (asked before this frame's update: a tide that has just jumped, the water still on the shore of the one before — black, Sam, 29 Dec 2026)
    if (this.sea && !reaches(this.sea.coast.level, this.world.tide())) return 0;
    return this.state !== "drawn" || this.share < 1 ? 0 : (this.sea?.water.under ?? -1) > 0 ? 1e6 : NEAR_SEA_FAR[0];
  }
  /** the coast and the bed read on the relief that is in: nothing left to come */
  get settled() {
    return !!this.coast?.ready && this.coast.idle && !this.making && !!this.sea?.water.settled;
  }
  get drawn() {
    return this.state === "drawn";
  }
  private stamp = -1;
  private readAt = -1e9;
  /** The relief has a new stamp: the coast read again, beside the frames, once it has been still for a while or long enough. */
  /** by the sea, whatever draws it */
  near = false;
  /** the bed's and the strand's stamp: another one, other heights */
  bedStamp = 0;
  /** what is followed in the water, found again by its place from one frame to the next */
  private followed: {
    position: { x: number; y: number; z: number };
    yaw: number;
    size: Vec3;
    seen: boolean;
    velocity?: { x: number; z: number };
  }[] = [];
  private move(v: NearSeaView, s: { water: NearSea; coast: Coast }, eye: Vec3, dt: number) {
    const W = s.water.water;
    for (const f of this.followed) f.seen = false;
    for (const b of v.bodies) {
      const [x, z] = toLocal(s.coast.anchor, b.lat, b.lon);
      if (Math.hypot(x - eye[0], z - eye[2]) - b.size[0] > 180) continue;
      let f = this.followed.find(
        (f) => !f.seen && Math.abs(f.size[0] - b.size[0]) < 0.01 && Math.hypot(f.position.x - x, f.position.z - z) < 10 + 60 * dt,
      );
      if (!f) {
        f = { position: { x, y: 0, z }, yaw: b.yaw, size: b.size, seen: true };
        this.followed.push(f);
        // (a hull is fine at its ends: a box's push threw a wall of water over a trawler's own wheelhouse — 29 Dec 2026)
        W.follow(f, { size: b.size, feet: b.feet, solid: b.feet ? 0.3 : 0.25 });
      }
      f.seen = true;
      Object.assign(f.position, { x, y: b.h - s.coast.level + b.size[1] / 2, z });
      f.yaw = b.yaw;
      if (b.glides) f.velocity = glided(b.speed ?? 0, b.yaw);
    }
    this.followed = this.followed.filter((f) => {
      if (!f.seen) W.unfollow(f);
      return f.seen;
    });
    // (a rotor's column spreads to a ring a radius or so out, a jet's foot strikes hard and narrow; both hollow the water and drive it out,
    // less with height. What a rotor draws on it — rings, crown, threads — is the pixels' (rotor-wash.wgsl), its spray the drops')
    const p = v.press;
    W.surface.picture.wash = p?.rotor ? this.wash(v, W, p, eye, dt) : null;
    if (!p) return;
    // (a spacecraft afloat has its jets under the waterline: they churn it from there — 30 Dec 2026, off Edmunds' shore they pushed nothing)
    const over = eye[1] + p.from[1],
      h = Math.max(over, 0),
      reach = (p.rotor ? 2.5 : 4) * p.span;
    if (over < (p.rotor ? 0 : -2) || h > reach || dt <= 0) return;
    const k = p.share * (1 - h / reach) ** 2,
      x = eye[0] + p.from[0],
      z = eye[2] + p.from[2],
      wide = p.rotor ? 0.5 * p.span + 0.25 * h : 1.6 + 0.12 * h;
    const pace = Math.min(dt * 30, 1),
      // (a rotor on its way has no time to hollow it: the water boiled white under one at 6 m/s, a wave ran along under one at 16)
      still = Math.max(1 - Math.hypot(...(p.go ?? [0, 0])) / 2, 0);
    if (p.rotor && !still) return;
    W.push({
      x,
      z,
      radius: wide,
      lift: -(p.rotor ? 0.02 * still : 0.12) * k * pace,
      spread: (p.rotor ? 0.12 * still : 1.6) * k * pace,
      foam: (p.rotor ? 0 : 0.5) * k * pace,
    });
    if (p.rotor) return;
    // (the gusts at the column's edge, here and there: cat's paws running out, spray torn off)
    for (let n = 0; n < 3; n++) {
      const a = 2.39996 * (this.gust = (this.gust + 1) % 4096),
        r = wide * (0.8 + 0.7 * ((n * 0.37 + this.gust * 0.6180339) % 1));
      W.push({
        x: x + Math.cos(a) * r,
        z: z + Math.sin(a) * r,
        radius: 0.12 * p.span,
        lift: -0.03 * k * pace,
        pushX: Math.cos(a) * 1.4 * k * pace,
        pushZ: Math.sin(a) * 1.4 * k * pace,
        spread: 0,
        foam: 0.25 * k * pace,
      });
    }
  }
  /** A rotor's wash where it meets the water, and the spray it tears off there. */
  private wash(v: NearSeaView, W: Loose, p: NonNullable<NearSeaView["press"]>, eye: Vec3, dt: number) {
    const R = p.span / 2,
      height = Math.max(eye[1] + p.from[1], 0) + ROTOR_OVER_M,
      go = p.go ?? [0, 0],
      wind = v.sea.wind ?? [0, 0],
      past: [number, number] = [wind[0] - go[0], wind[1] - go[1]],
      back = washBack(height, past),
      strength = p.share * washShare(Math.hypot(...past));
    if (strength < 0.03) return null;
    const x = eye[0] + p.from[0] + back[0],
      z = eye[2] + p.from[2] + back[1];
    const ring = washRing(R, height),
      torn = washTorn(washHold(R, height, strength));
    if (torn > 0 && dt > 0 && W.spray)
      for (let n = 0; n < 3; n++) {
        // (a tuft here, a tuft there, on the crown)
        const a = 2.39996 * (this.gust = (this.gust + 1) % 4096),
          out: Vec3 = [Math.cos(a), 0, Math.sin(a)],
          r = ring * washReach([out[0], out[2]], past) * (0.95 + 0.5 * ((this.gust * 0.6180339) % 1)),
          speed = 5 + 4 * torn,
          away: Vec3 = [0.95 * out[0] * speed + 0.6 * past[0], 0.2 * speed, 0.95 * out[2] * speed + 0.6 * past[1]],
          fast = Math.hypot(...away),
          sx = x + out[0] * r,
          sz = z + out[2] * r;
        W.spray.throw({
          x: sx,
          y: (W.at(sx, sz)?.level ?? 0) + 0.05,
          z: sz,
          radius: 1.6,
          speed: fast,
          direction: [away[0] / fast, away[1] / fast, away[2] / fast],
          spread: 0.12,
          amount: 1000 * torn * torn * Math.min(dt, 0.05),
          size: 1.3,
          torn: 0.13,
          veil: 1,
          drop: 0.0016,
        });
        // (what it leaves on the water behind it, that lies there when it has gone by)
        if (go[0] * out[0] + go[1] * out[2] < -1.5)
          W.push({
            x: sx,
            z: sz,
            radius: 0.55,
            lift: 0,
            pushX: 0.5 * out[0],
            pushZ: 0.5 * out[2],
            spread: 0,
            foam: 0.07 * torn * Math.min(dt * 30, 1),
          });
      }
    return { x, z, radius: R, height, strength, run: go, past };
  }
  private gust = 0;
  private pace = 0;
  /** how far the water was told to stand over its coast's level [m]; null: nothing told yet */
  private rise: number | null = null;
  /** how hard it was told that it rains (0 … 1) */
  private rain: number | null = null;
  /** The ground's height over the mean sea [m] about the shore: the beach once the coast is read, the bed where its water is drawn;
   *  null: elsewhere. */
  groundAt(lat: number, lon: number): number | null {
    const c = this.coast;
    if (!this.near || !c?.ready) return null;
    const [x, z] = toLocal(c.anchor, lat, lon),
      d = c.toShore(x, z);
    return d > -60 && (d < 0 || this.drawn) ? c.height(x, z, true) + c.level : null;
  }
  /** How far the bed or the strand lies under the ground the game draws there [m]; 0 where they are one. */
  sinkAt(lat: number, lon: number): number {
    const s = this.sea;
    if (!s) return 0;
    const [x, z] = toLocal(s.coast.anchor, lat, lon);
    // (the game's ground is the water's level where the sea is)
    const drawn = this.world.source.land(lat, lon);
    if (s.coast.tidal) return Math.max(this.world.tide() - drawn, 0);
    return s.coast.toShore(x, z) > -CELL ? drawn - s.coast.level - s.coast.height(x, z, true) : 0;
  }
  groundStamp(stamp: number, now: number) {
    if (stamp === this.stamp || now - this.readAt < AGAIN_MS || !this.coast?.idle) return;
    this.stamp = stamp;
    this.readAt = now;
    this.coast.again();
  }

  private prepare() {
    if (this.asked) return;
    this.asked = true;
    const module = this.device.createShaderModule({ label: "near sea", code: shader });
    const make = (entryPoint: string) =>
      this.device.createComputePipelineAsync({ label: `near sea: ${entryPoint}`, layout: "auto", compute: { module, entryPoint } });
    void Promise.all([make("sceneIn"), make("sceneOutMain"), make("skyIn"), make("beachIn"), make("sceneSmall")]).then(
      ([a, b, c, e, f]) => (this.pipes = { in: a!, out: b!, sky: c!, beach: e!, small: f! }),
      () => (this.asked = false),
    );
  }

  /** What to do this frame, before it is encoded: the coast kept, the water asked. Whether it will be drawn. */
  update(v: NearSeaView | null): boolean {
    const dt = v ? Math.min(Math.max((v.now - this.lastNow) / 1000, 0), 0.2) : 0;
    if (v) this.lastNow = v.now;
    this.near = false;
    const tide = v?.tide ?? 0,
      h = v ? v.h - tide : 0;
    if (!v || !this.on || h > NEAR_SEA_TOP[1] || h < -60) {
      this.state = !this.on ? "off" : !v ? "not here" : "too high";
      this.share = 0;
      this.lastTime = null;
      if (this.sea && (!v || h > 1500)) this.release();
      return false;
    }
    if (v.world !== this.world) this.leave(v.world);
    if (!this.anchor || Math.hypot(...toLocal(this.anchor, v.lat, v.lon)) > ANCHOR_REACH) {
      this.anchor = coastAnchor(v.lat, v.lon, v.world.a, v.world.f);
      this.coast = new Coast(this.anchor, this.world.source, coastLevel(tide, null));
      this.coming = null;
    }
    this.prepare();
    const [x, z] = toLocal(this.anchor, v.lat, v.lon);
    // (the tide past what the water rises to on this coast: its shore lies elsewhere now. Read beside the one drawn, then the water made on it)
    const level = coastLevel(tide, this.coast!.level);
    const tidal = this.world.source.tidal?.() ?? false;
    if (level === this.coast!.level && tidal === this.coast!.tidal) this.coming = null;
    else if (this.coming?.level !== level || this.coming.tidal !== tidal) this.coming = new Coast(this.anchor, this.world.source, level);
    if (this.coming?.follow(x, z, this.coast!.ready ? 1.2 : 5)) {
      this.coast = this.coming;
      this.coming = null;
      this.coastNew = true;
      this.bedStamp++;
    }
    const coast = this.coast!;
    // (the first window hurried: nothing is drawn before it)
    const renewed = coast.follow(x, z, coast.ready ? 1.2 : 5);
    if (renewed) this.coastNew = true;
    if (renewed) this.bedStamp++;
    if (renewed && coast.changed.length) this.reads++;
    if (renewed && this.sea?.coast === coast) for (const box of coast.changed) this.sea.water.groundChanged(box);
    if (!coast.ready) {
      this.state = "reading the coast";
      return false;
    }
    if (coast.sea < 0.002 || coast.toShore(x, z) < -SHORE_REACH) {
      this.state = "no sea near";
      return false;
    }
    this.near = true;
    const s = this.sea;
    if (
      !this.making &&
      this.failed < 3 &&
      (!s ||
        s.coast !== coast ||
        s.quality !== v.quality ||
        (v.now - s.born > (swellJumped(s.state, v.sea) ? 2000 : SEA_KEPT_MS) && seaChanged(s.state, v.sea)))
    )
      this.make(v, coast, [x, v.h - coast.level, z]);
    // (the water of the coast before drawn until the new one is there, its place the same)
    if (!this.sea || this.sea.coast.anchor !== coast.anchor || !this.pipes || !v.probe) {
      this.state = this.failed >= 3 ? "failed" : "making the water";
      this.share = 0;
      return false;
    }
    // (another tide altogether: the game's own sea until the water of its shore is made)
    if (!reaches(this.sea.coast.level, tide)) {
      this.state = "another tide";
      this.share = 0;
      return false;
    }
    const want = 1 - Math.min(Math.max((h - NEAR_SEA_TOP[0]) / (NEAR_SEA_TOP[1] - NEAR_SEA_TOP[0]), 0), 1);
    if (!v.drawable) {
      this.state = "not drawn by the raster";
      this.share = 0;
      return false;
    }
    // (not shown first on a ground that has changed since it was read: the game's own sea till then)
    this.heldAt ??= v.now;
    if (this.share === 0 && this.sea.water.astray && v.now - this.heldAt < ASTRAY_MS) {
      this.sea.water.tend(x, z);
      this.state = "its bed read again";
      return false;
    }
    if (this.share > 0) this.heldAt = null;
    // (its last seconds are worked out behind the game's own sea, before it comes in)
    if (this.share === 0 && !this.sea.shown) {
      const s = this.sea;
      this.state = "the water running up to now";
      if (!s.water.arrive({ ...v.camera, position: [x, v.h - s.coast.level, z] }, s.clock)) return false;
    }
    this.sea.shown = true;
    this.wanted = want;
    this.share = Math.min(want, this.share + dt / 0.6);
    this.state = "drawn";
    this.pace = dt;
    return this.share > 0;
  }
  /** the coast's readings that brought other heights */
  private reads = 0;
  /** its image's size, the last time it was drawn [px] */
  private sized: [number, number] | null = null;
  private make(v: NearSeaView, coast: Coast, position: Vec3) {
    this.making = true;
    const read = this.reads;
    // (on rocks a wave bursts, it does not roll over: the vendored water's rolls are a beach's, and stood cut off short before a cliff)
    const sea = { ...v.sea, swell: leastSwell(v.sea), curl: 1 - coast.rock(position[0], position[2]) };
    this.module ??= import(/* @vite-ignore */ moduleUrl()) as Promise<NearModule>;
    const ground = {
      height: (x: number, z: number) => coast.height(x, z, true),
      rock: (x: number, z: number) => coast.rock(x, z),
      read: async (
        { origin, cell, width, height }: { origin: [number, number]; cell: number; width: number; height: number },
        work?: { turn(): Promise<void> },
      ) => {
        const out = new Float32Array(width * height),
          fine = cell <= 2;
        // (some 256 heights between two looks at the clock: about a millisecond)
        for (let j = 0, c = 0, since = 0; j < height; j++) {
          for (let i = 0; i < width; i++, c++) out[c] = coast.height(origin[0] + (i + 0.5) * cell, origin[1] + (j + 0.5) * cell, fine);
          since += width;
          if (since < 256) continue;
          since = 0;
          await work?.turn();
        }
        return out;
      },
    };
    this.module
      .then((m) =>
        m.createNearSea(this.device, {
          ground,
          sea,
          quality: NEAR_SEA_SIZES[v.quality] ?? v.quality,
          clock: () => this.sea?.clock ?? 100,
          camera: { ...v.camera, position },
          sky: this.skyTex,
          size: this.sized ?? undefined,
          tideMost: 1,
        }),
      )
      .then(
        (water) => {
          const old = this.sea;
          this.followed = [];
          this.bedStamp++;
          this.sea = { water, quality: v.quality, state: v.sea, coast, clock: old?.clock ?? 100, born: v.now };
          this.skyAt = -1e9;
          this.mirrored = null;
          this.coastNew = true;
          this.before = null;
          this.rise = null;
          this.rain = null;
          // (the relief came in finer while the water was being made: made over both, its waves break where the shore no longer is)
          if (this.reads !== read) water.groundChanged();
          water.sand(this.sand ?? (coast.tidal && !this.world.flat ? FLAT_SAND : null), this.stone);
          // (freed once the frames that read it are done)
          if (old) setTimeout(() => old.water.dispose(), 500);
          this.failed = 0;
        },
        (e) => {
          this.failed++;
          this.module = null;
          console.error("near sea:", e);
        },
      )
      .finally(() => {
        this.making = false;
      });
  }
  /** Another world: nothing of the last one's shore, water, sand nor sky is this one's. */
  private leave(to: SeaWorld) {
    this.release();
    this.world = to;
    this.anchor = this.coast = this.coming = null;
    this.sand = this.stone = null;
    this.mirrored = this.before = this.heldAt = this.rise = this.rain = null;
    this.share = this.failed = 0;
    this.stamp = -1;
    this.skyAt = -1e9;
    this.followed = [];
    this.bedStamp++;
  }
  release() {
    this.sea?.water.dispose();
    this.sea = null;
    this.target?.scene.destroy();
    this.target?.small?.destroy();
    this.target = null;
  }

  /**
   * The water into the image: after everything opaque of the scene, before its histories. `split` hands the frame's commands so far to
   * the queue: the water submits its own.
   */
  encode(enc: GPUCommandEncoder, split: () => void, t: NearSeaTarget, v: NearSeaView, pass: Profile, timed: <R>(f: () => R) => R) {
    const s = this.sea,
      p = this.pipes;
    if (!s || !p || !v.probe) return;
    const d = this.device;
    const [w, h] = nearSize(t.width, t.height, this.scale ?? v.scale);
    this.sized = [w, h];
    if (
      this.target?.width !== t.width ||
      this.target.height !== t.height ||
      this.target.hdr !== t.hdr ||
      this.target.w !== w ||
      this.target.h !== h
    ) {
      this.target?.scene.destroy();
      this.target?.small?.destroy();
      const image = (label: string, width: number, height: number) =>
        d.createTexture({
          label,
          size: [width, height],
          format: "rgba32float",
          usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
        });
      this.target = {
        width: t.width,
        height: t.height,
        w,
        h,
        small: w < t.width ? image("near sea scene, smaller", w, h) : null,
        hdr: t.hdr,
        hdr0: t.hdr.createView({ baseMipLevel: 0, mipLevelCount: 1 }),
        scene: image("near sea scene", t.width, t.height),
      };
    }
    const T = this.target!,
      [x, z] = toLocal(s.coast.anchor, v.lat, v.lon),
      y = v.h - s.coast.level;
    const most = Math.max(...v.sunlight, 1e-9);
    // (a sunlit white near 1 in the near sea: its half floats, and what it counts as dazzling; by night the sky's own light)
    const light = Math.max(most / 4, v.pre * 1e-4);
    const under = (s.water.under ?? -1) > 0;
    const A = v.probe.axes;
    this.U.set([t.width, t.height, v.mPerM, light, this.share, ...NEAR_SEA_FAR, under ? 1 : 0], 0);
    this.cloudy = (v.weather?.cover ?? 0) > 0;
    if (!this.cloudy) {
      this.skyScale = 1;
      this.skyMatched = false;
    }
    const veil = v.weather?.veil ?? 0;
    this.U.set(
      [...A[0], (v.probe.scale * (light / v.pre)) / this.skyScale, ...A[1], s.coast.tidal && !this.world.flat ? 1 : 0, ...A[2], veil],
      8,
    );
    // (this frame's camera and the last one's: the axes over the half-view's tangents, so that a point's place in the image is two dots)
    const ty = Math.tan(v.camera.fov / 2),
      tx = (ty * t.width) / t.height,
      over = (a: Vec3, k: number) => a.map((c) => c * k) as Vec3;
    const c = v.camera,
      now = { right: over(c.right, 1 / tx), up: over(c.up, 1 / ty), ahead: c.ahead, at: [x, y, z] as Vec3 },
      was = this.before && Math.hypot(...now.at.map((q, k) => q - this.before!.at[k]!)) < 50 ? this.before : now;
    this.before = now;
    this.ear = { at: [x, y, z], right: c.right, up: c.up, ahead: c.ahead };
    this.U.set([...over(c.right, tx), x, ...over(c.up, ty), y, ...c.ahead, z], 20);
    this.U.set(
      [
        ...was.right,
        now.at[0] - was.at[0],
        ...was.up,
        now.at[1] - was.at[1],
        ...was.ahead,
        now.at[2] - was.at[2],
        ...c.jitter,
        ...s.coast.corner,
      ],
      32,
    );
    if (this.coastNew) {
      this.coastNew = false;
      const two = new Float32Array(2 * SIDE * SIDE);
      for (let c = 0; c < SIDE * SIDE; c++) (two[2 * c] = s.coast.signed[c]!), (two[2 * c + 1] = s.coast.rocks[c]!);
      d.queue.writeTexture({ texture: this.shore }, two, { bytesPerRow: SIDE * 8 }, [SIDE, SIDE]);
    }
    // (white water: nearly all the light that falls on it, as a sheet of paper)
    const lit = v.sunlight.map((c, k) => (0.75 / Math.PI) * ((c / light) * Math.max(v.sun[1], 0) + this.skyLight[k]!));
    this.U.fill(0, 48);
    this.U.set([Math.min(v.weather?.cover ?? 0, 1), v.weather?.rain ?? 0, this.crisp, this.world.flat ? 1 : 0], 116);
    // (the share of the light a shadow leaves the water: the sky's, and what comes in from beside it)
    const left = v.sunlight.map((c, k) => shadeLeft(this.skyLight[k]!, (c / light) * Math.max(v.sun[1], 0)));
    // (w: what a metre of this water keeps of the light the eye is most open to)
    this.U.set([...v.sun, t.shadows ? 1 : 0, ...left, v.sea.look.absorption[1] + v.sea.look.scattering[1]], 120);
    this.U.set([v.clouds ? (v.clouds.gain * v.pre) / light : 0, 0, 0, 0], 128);
    this.U.set([...lit, s.clock % 4096], 48);
    let n = 0;
    for (const b of v.bodies) {
      if (b.feet || n >= 8) continue;
      const [bx, bz] = toLocal(s.coast.anchor, b.lat, b.lon);
      if (Math.hypot(bx - x, bz - z) > 6 * b.size[0] + 1700) continue;
      this.U.set([bx, bz, Math.cos(b.yaw), Math.sin(b.yaw), b.speed ?? 0, b.size[0], b.size[2], 0], 52 + 8 * n++);
    }
    d.queue.writeBuffer(this.uni, 0, this.U);
    const group = (pipe: GPUComputePipeline, entries: [number, GPUBindingResource][]) =>
      d.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [[0, { buffer: this.uni }] as [number, GPUBindingResource], ...entries].map(([binding, resource]) => ({
          binding,
          resource,
        })),
      });
    const run = (label: string, pipe: GPUComputePipeline, bind: GPUBindGroup, w: number, h: number) => {
      const c = enc.beginComputePass(pass(label));
      c.setPipeline(pipe);
      c.setBindGroup(0, bind);
      c.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
      c.end();
    };
    // (under the water the game's probe stands in the dark: the sky as it was above)
    const fresh = v.now - this.skyAt > 1500 && (v.h - (v.tide ?? 0) > 0.6 || this.skyAt < 0);
    if (fresh) this.skyWith = this.skyScale;
    if (fresh)
      run(
        "near sea: the sky in",
        p.sky,
        group(p.sky, [
          [9, v.probe.texture.createView({ baseMipLevel: 0, mipLevelCount: 1 })],
          [10, this.samp],
          [11, this.skyTex.createView()],
          [19, (v.clouds?.texture ?? this.noDeck).createView()],
        ]),
        128,
        64,
      );
    run(
      "near sea: the scene in",
      p.in,
      group(p.in, [
        [1, T.hdr0],
        [2, { buffer: t.moments }],
        [3, { buffer: t.sceneDepth }],
        [4, T.scene.createView()],
        [13, this.shore.createView()],
      ]),
      t.width,
      t.height,
    );
    if (T.small)
      run(
        "near sea: the scene smaller",
        p.small,
        group(p.small, [
          [4, T.small.createView()],
          [6, T.scene.createView()],
        ]),
        w,
        h,
      );
    const look = !this.beach.busy && !under && v.now - this.beach.at > 700;
    if (look) {
      this.beach.at = v.now;
      run(
        "near sea: the beach's sand",
        p.beach,
        group(p.beach, [
          [1, T.hdr0],
          [2, { buffer: t.moments }],
          [3, { buffer: t.sceneDepth }],
          [13, this.shore.createView()],
          [14, { buffer: this.beach.out }],
          [15, this.skyTex.createView()],
        ]),
        1,
        1,
      );
      enc.copyBufferToBuffer(this.beach.out, 0, this.beach.back, 0, 64);
    }
    split();
    if (look) this.readBeach(v.sun, v.sunlight.map((c) => c / light) as Vec3);
    // (the scene's clock while it runs like a clock; stood still or turned fast, the water goes by its own)
    const gone = this.lastTime === null ? 0 : v.time - this.lastTime;
    this.lastTime = v.time;
    s.clock += Math.min(Math.max(gone, 0), 0.1);
    timed(() => {
      if (fresh) this.skyAt = v.now;
      // (its light is read back some frames after it is made: a sky that changes is given the next time)
      if (fresh && skyStale(this.mirrored, this.skyLight, v.sun, v.now)) {
        s.water.sky(this.skyTex);
        this.mirrored = { light: this.skyLight, sun: v.sun, at: v.now };
      }
      // (the tide between two readings of the coast: the water rises or falls on this one)
      const rise = Math.min(Math.max((v.tide ?? 0) - s.coast.level, -1), 1);
      if (this.rise === null || Math.abs(rise - this.rise) > 0.02) {
        s.water.rise(rise, this.rise === null ? 0 : 3);
        this.rise = rise;
      }
      const rain = Math.min(Math.max(v.weather?.rain ?? 0, 0), 1);
      if (this.rain === null || Math.abs(rain - this.rain) > 0.05) {
        s.water.rain(rain);
        this.rain = rain;
      }
      this.move(v, s, [x, y, z], this.pace);
      s.water.render({
        // (the frame's shift is of a part of one of the game's pixels: the same place in the view)
        camera: { ...v.camera, position: [x, y, z], jitter: [(v.camera.jitter[0] * w) / t.width, (v.camera.jitter[1] * h) / t.height] },
        width: w,
        height: h,
        time: s.clock,
        sun: v.sun,
        sunlight: v.sunlight.map((c) => c / light) as Vec3,
        scale: light,
        scene: T.small ?? T.scene,
      });
    });
    const out = s.water.output;
    if (!out) return;
    run(
      "near sea: over the scene",
      p.out,
      group(p.out, [
        [5, out.createView()],
        [6, T.scene.createView()],
        [7, T.hdr0],
        [8, { buffer: t.sceneDepth }],
        [12, t.motion().createView()],
        [13, this.shore.createView()],
        [15, this.skyTex.createView()],
        [16, (T.small ?? T.scene).createView()],
        [17, (t.shadows ?? this.noShadow).createView()],
        [18, (s.water.looks ?? this.noLook).createView()],
      ]),
      t.width,
      t.height,
    );
  }
  /** What there is to hear of it from the eye (audio/sea-voice.ts): each wave that breaks, where the water's edge is and how it moves; read
   *  ten times a second. Null where it is not drawn. */
  heard(now = performance.now()): Pick<SeaHeard, "breakers" | "edge" | "shore" | "under"> | null {
    const s = this.sea,
      ear = this.ear;
    if (!s || !ear || this.state !== "drawn") return null;
    const H = this.hears;
    if (H.last && H.of === s && now - H.at < 100) return H.last;
    // (its axes: x east, y up, z south; the listener's: x right, y up, z behind)
    const from = (x: number, y: number, z: number): Vec3 => {
      const d: Vec3 = [x - ear.at[0], y - ear.at[1], z - ear.at[2]];
      return [dot(d, ear.right), dot(d, ear.up), -dot(d, ear.ahead)];
    };
    const [x, , z] = ear.at;
    const all = s.water.breakers(x, z);
    const breakers = all.map((b) => {
      // (heard from where it is nearest)
      let at = b.line[0]!,
        by = Infinity;
      for (const p of b.line) {
        const d = Math.hypot(p[0] - x, p[1] - z);
        if (d < by) (by = d), (at = p);
      }
      return {
        wave: b.wave,
        at: from(at[0], 0.5 * b.height, at[1]),
        height: b.height,
        strength: b.strength,
        since: b.since,
        length: b.length,
      };
    });
    const c = s.coast,
      off = c.toShore(x, z);
    let edge: SeaHeard["edge"] = null;
    if (Math.abs(off) < 70) {
      const gx = (c.toShore(x + 2, z) - c.toShore(x - 2, z)) / 4,
        gz = (c.toShore(x, z + 2) - c.toShore(x, z - 2)) / 4,
        l = Math.hypot(gx, gz);
      if (l > 0.2) {
        const ex = x - (gx / l) * off,
          ez = z - (gz / l) * off;
        // (the first metres are dry between two waves, and the shore is read four metres at a time: as near as there is water at rest. The
        // speed is one place's: another one's height is no movement)
        let level: number | null = null,
          out = 0;
        for (const m of [2.5, 5, 8, 12]) {
          level = s.water.level(ex + (gx / l) * m, ez + (gz / l) * m);
          out = m;
          if (level !== null) break;
        }
        const since = (now - H.at) / 1000;
        const speed =
          level !== null && H.level !== null && H.out === out && H.of === s && since < 1 ? (level - H.level) / Math.max(since, 0.02) : 0;
        H.level = level;
        H.out = out;
        edge = { at: from(ex, 0, ez), speed, stone: c.rock(ex, ez) };
      }
    } else H.level = null;
    H.at = now;
    H.of = s;
    return (H.last = { breakers, edge, shore: off, under: (s.water.under ?? -1) > 0 });
  }
  private ear: { at: Vec3; right: Vec3; up: Vec3; ahead: Vec3 } | null = null;
  private hears = { at: -1e9, of: null as unknown, level: null as number | null, out: 0, last: null as ReturnType<NearSeaLayer["heard"]> };

  /** The water's height over the mean sea [m] at a place [rad], its waves with it, where the near sea is drawn whole; null elsewhere. */
  waveAt(lat: number, lon: number): number | null {
    const s = this.sea;
    if (!this.covers || !s) return null;
    const [x, z] = toLocal(s.coast.anchor, lat, lon);
    const y = s.water.level(x, z);
    return y === null ? null : y + s.coast.level;
  }
  /** The bed's height over the mean sea [m] at a place [rad] where the near sea is drawn — how deep a camera may dive —; null elsewhere. */
  bedAt(lat: number, lon: number): number | null {
    const s = this.sea;
    if (!this.drawn || !s) return null;
    const [x, z] = toLocal(s.coast.anchor, lat, lon);
    return s.coast.toShore(x, z) > 0 ? s.coast.height(x, z) + s.coast.level : null;
  }
  stats() {
    return { state: this.state, share: this.share, sea: this.coast?.sea ?? 0, under: this.under, water: this.sea?.water.stats() ?? null };
  }
}
