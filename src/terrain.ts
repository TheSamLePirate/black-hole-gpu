// The planets' relief on the CPU: the same function as the tracer's (trace.wgsl: relief), so the
// ship stands on the ground that is drawn. Gradient noise on the PCG hash (32-bit integer
// arithmetic, as on the GPU); heights in metres above the sphere at a unit direction on the body's
// own axes (x away from its primary, y along its orbit, z north).

import { WGS84_A } from "./system/ellipsoid";
import { levelOver } from "./game/runway-grade";
import { seaTide, standsAt } from "./sea/tide";
import { geoidAt } from "./system/geoid-grid";

export type V3 = [number, number, number];

/** surface kinds, as the GPU body list numbers them */
export const SURF = { ocean: 0, ice: 1, rock: 2, gas: 3 } as const;

function pcg(v: number): number {
  const s = (Math.imul(v >>> 0, 747796405) + 2891336453) >>> 0;
  const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
}
const hash3u = (x: number, y: number, z: number) => pcg((x ^ pcg((y ^ pcg(z)) >>> 0)) >>> 0);

/** `pcg` on signed 32-bit integers: the same bits, without the unsigned results JS engines keep as floats. */
function pcgBits(v: number): number {
  const s = (Math.imul(v, 747796405) + 2891336453) | 0;
  const w = Math.imul((s >>> ((s >>> 28) + 4)) ^ s, 277803737);
  return (w >>> 22) ^ w;
}
const fade5 = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);
/** a lattice corner's gradient (its hash's three 10-bit fields) along the offset (x, y, z) from it */
const gradDot = (h: number, x: number, y: number, z: number) =>
  (((h & 0x3ff) * 2) / 1023 - 1) * x + ((((h >>> 10) & 0x3ff) * 2) / 1023 - 1) * y + ((((h >>> 20) & 0x3ff) * 2) / 1023 - 1) * z;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Gradient noise (the tracer's gnoise). No allocation: some twenty small arrays a call were most of Edmunds' forest's placement
 *  (28 Dec 2026); the same result to the bit (tests/terrain-noise.test.ts). */
export function gnoise(p: V3): number {
  const x0 = Math.floor(p[0]),
    y0 = Math.floor(p[1]),
    z0 = Math.floor(p[2]);
  const x = p[0] - x0,
    y = p[1] - y0,
    z = p[2] - z0;
  const x1 = x - 1,
    y1 = y - 1,
    z1 = z - 1;
  const i = x0 | 0,
    j = y0 | 0,
    k = z0 | 0;
  // (the corners' hashes share their z, then their y: hash3u(x, y, z) = pcg(x ^ pcg(y ^ pcg(z))))
  const h0 = pcgBits(k),
    h1 = pcgBits(k + 1);
  const h00 = pcgBits(j ^ h0),
    h10 = pcgBits((j + 1) ^ h0),
    h01 = pcgBits(j ^ h1),
    h11 = pcgBits((j + 1) ^ h1);
  const u = fade5(x),
    v = fade5(y);
  const near = mix(
    mix(gradDot(pcgBits(i ^ h00), x, y, z), gradDot(pcgBits((i + 1) ^ h00), x1, y, z), u),
    mix(gradDot(pcgBits(i ^ h10), x, y1, z), gradDot(pcgBits((i + 1) ^ h10), x1, y1, z), u),
    v,
  );
  const far = mix(
    mix(gradDot(pcgBits(i ^ h01), x, y, z1), gradDot(pcgBits((i + 1) ^ h01), x1, y, z1), u),
    mix(gradDot(pcgBits(i ^ h11), x, y1, z1), gradDot(pcgBits((i + 1) ^ h11), x1, y1, z1), u),
    v,
  );
  return 1.6 * mix(near, far, fade5(z));
}

function tfbm(p0: V3, oct: number): number {
  let p = p0;
  let a = 0.5,
    s = 0,
    n = 0;
  for (let i = 0; i < oct; i++) {
    s += a * gnoise(p);
    n += a;
    p = [p[0] * 2.03 + 1.7, p[1] * 2.03 + 9.2, p[2] * 2.03 + 3.1];
    a *= 0.5;
  }
  return s / n;
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
  return t * t * (3 - 2 * t);
};

const layerOct = (f: number, foot: number, mR: number, most: number) =>
  Math.min(Math.max(Math.trunc(Math.log2(mR / (f * 4 * Math.max(foot, 0.05)))), 0), most);

function ridged(p: V3, oct: number) {
  if (oct <= 0) return 0.5;
  const r = 1 - Math.abs(tfbm(p, oct));
  return r * r;
}

const sc = (q: V3, k: number, o = 0): V3 => [q[0] * k + o, q[1] * k + o, q[2] * k + o];

const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);

export interface EdmundsMacro {
  landRaw: number;
  humid: number;
  tect: number;
  volc: number;
  polar: number;
  erg: number;
  oasis: number;
  mesaZone: number;
}

export interface EdmundsSample {
  /** surface height [m] (>= 0; 0 on inland seas and canyon rivers) */
  h: number;
  /** bathymetric water depth [m] (> 0 on inland seas and canyon rivers) */
  depth: number;
  /** incised canyon intensity (0…1) */
  canyon: number;
  macro: EdmundsMacro;
}

/**
 * Edmunds' planet-scale climate & tectonic fields (trace.wgsl edmundsMacro, identical):
 * continents & inland sea basins, moisture with coastal boost & mountain rain shadow,
 * alpine tectonic belts, volcanic basalt provinces, polar ice caps, ergs, oases & mesas.
 */
let edmMacroQ: V3 = [0, 0, 0];
let edmMacroC: EdmundsMacro | null = null;

/** (its last answer kept for the same direction only: a pure function of `q`. Before 20 Dec 2026 the last one was served for any
 *  direction within 2·10⁻⁴ of it — 1.3 km on the ground —: a height read depended on the one before, up to ~0.6 m — a prop or a tree
 *  rose or sank as its patch was rebuilt, the CPU's ground under a craft with it; tests/edmunds-biomes.test.ts) */
export function edmundsMacro(q: V3): EdmundsMacro {
  if (edmMacroC && q[0] === edmMacroQ[0] && q[1] === edmMacroQ[1] && q[2] === edmMacroQ[2]) return edmMacroC;
  // Domain-warped 4-octave continents -> crisp fractal coastlines, peninsulas & archipelagos (lean: 13 octaves total)
  const wx = tfbm(sc(q, 2.2, 5.7), 1);
  const wy = tfbm(sc(q, 2.2, 19.3), 1);
  const cont = tfbm([q[0] * 2.9 + 1.1 + 0.34 * wx, q[1] * 2.9 + 1.1 + 0.34 * wy, q[2] * 2.9 + 1.1 - 0.28 * wx], 4);
  const humidN = tfbm(sc(q, 4.2, 8.1), 3);
  const tectN = tfbm([q[0] * 4.4 + 5.2 + 0.25 * wy, q[1] * 4.4 + 5.2 - 0.25 * wx, q[2] * 4.4 + 5.2], 2);
  const volcN = tfbm(sc(q, 6.8, 13.4), 2);
  const lat = Math.abs(q[2]);
  const landRaw = cont + 0.13;
  const tectRidge = 1 - Math.abs(tectN);
  const tect = smooth(0.86, 0.985, tectRidge) * smooth(-0.02, 0.13, landRaw);
  const polar = smooth(0.81, 0.93, lat + 0.09 * cont - 0.05 * humidN);
  const coastWet = Math.exp(-Math.max(landRaw, 0) * 6.5);
  const humid = clamp(0.4 + 0.85 * humidN + 0.28 * coastWet - 0.28 * tect, 0, 1);
  const volc = smooth(0.11, 0.29, volcN) * smooth(0.02, 0.15, landRaw) * (1 - 0.8 * tect) * (1 - 0.75 * polar);
  const erg = smooth(0.03, 0.15, landRaw) * smooth(0.46, 0.23, humid) * (1 - tect) * (1 - volc) * (1 - polar);
  const oasis = smooth(0.0, 0.1, landRaw) * smooth(0.51, 0.71, humid) * (1 - 0.85 * tect) * (1 - 0.85 * volc) * (1 - polar);
  const mesaZone = smooth(0.04, 0.2, landRaw) * (1 - 0.85 * tect) * (1 - 0.85 * volc) * (1 - 0.72 * erg) * (1 - 0.7 * polar);
  edmMacroQ = [q[0], q[1], q[2]];
  edmMacroC = { landRaw, humid, tect, volc, polar, erg, oasis, mesaZone };
  return edmMacroC;
}

/** The highest ground that a climate can make [m] (trace.wgsl edmundsCeil, identical): each layer of `edmundsSample` at its most. The camp's terrace (380 m) apart. */
export const edmundsCeil = (m: EdmundsMacro) =>
  Math.max(m.landRaw * 1250, 0) +
  (850 + 95) * m.mesaZone +
  (4300 * m.tect + 230) * m.tect +
  (1850 + 150) * m.volc +
  44 * m.erg +
  280 * m.polar +
  162;

/** Brand's Camp (-4° S, 123° E) natural leveled terrace: unit direction & elevation [m] (identical in trace.wgsl edmundsRelief). */
const BRANDS_CAMP_Q: V3 = [
  Math.cos((-4 * Math.PI) / 180) * Math.cos((123 * Math.PI) / 180),
  Math.cos((-4 * Math.PI) / 180) * Math.sin((123 * Math.PI) / 180),
  Math.sin((-4 * Math.PI) / 180),
];
const BRANDS_CAMP_H = 380;

/** Shield volcano & sunken caldera height contribution [m] inside Edmunds' volcanic provinces (trace.wgsl edmundsCaldera). */
function edmundsCaldera(q: V3, foot: number, mR: number): number {
  const w = ownFade(12000, foot);
  if (w <= 0) return 0;
  const p = sc(q, 28);
  const c = [Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])];
  const r = hash4(c[0]! ^ 0x9e3779b9, c[1]! ^ 0x2545f491, c[2]! ^ 0x85ebca6b);
  if (r[3] >= 0.42) return 0;
  const ctr = [c[0]! + 0.5 + (r[0] - 0.5) * 0.35, c[1]! + 0.5 + (r[1] - 0.5) * 0.35, c[2]! + 0.5 + (r[2] - 0.5) * 0.35];
  const x = Math.hypot(p[0] - ctr[0]!, p[1] - ctr[1]!, p[2] - ctr[2]!);
  const rad = 0.13 + 0.11 * fract(r[0] * 7.13);
  const shield = 640 * smooth(rad * 2.6, rad * 0.95, x);
  const bowl = 440 * (1 - smooth(rad * 0.78, rad * 1.02, x));
  const dr = (x - rad * 1.02) / (0.14 * rad);
  const rim = 110 * Math.exp(-dr * dr);
  void mR;
  return w * (shield + rim - bowl);
}

/**
 * Edmunds's seabed near its shores (docs/PLAN-MER-EDMUNDS-AAA.md ME3; Sam, 30 Dec 2026: "the underwater part only"). Its relief runs on under the
 * sea at a third of a percent: no wave broke, no bed showed. The bed falls away by up to SEABED_DROP metres more, most of it in the first
 * SEABED_LENGTH metres of the old depth. Nothing at the depth 0: the land and the shoreline cannot move. The seas alone, not the canyons'
 * rivers. trace.wgsl edmundsSeabed, identical.
 */
export const SEABED_DROP = 5;
export const SEABED_LENGTH = 0.8;
/** 1 on Edmunds's seas, 0 in the canyons cut under their level, from the continents' own field */
export const edmundsOpenSea = (landRaw: number): number => smooth(0.06, 0.02, landRaw);
export function edmundsSeabed(depth: number, landRaw: number): number {
  if (depth <= 0) return 0;
  return depth + SEABED_DROP * edmundsOpenSea(landRaw) * (1 - Math.exp(-depth / SEABED_LENGTH));
}

/** Full Edmunds terrain & biome sample (trace.wgsl edmundsRelief, identical — continuous fractional-octave LOD, zero clipmap seams). */
export function edmundsSample(q: V3, mR = 6.371e6, foot = 0.05): EdmundsSample {
  const m = edmundsMacro(q);
  let h = m.landRaw * 1250;
  let canyon = 0;
  if (m.landRaw > -0.04) {
    const landFade = smooth(-0.01, 0.05, m.landRaw);
    const ow = layerOctF(180, foot, mR, 2);
    const warp = ow > 0 ? tfbmF(sc(q, 180, 11.2), ow) * Math.min(ow, 1) : 0;

    // 1) Multi-tier Monument Valley mesas & buttes (1.5–12 km scale, continuous fractional octave fade)
    if (m.mesaZone > 0.01) {
      const om = layerOctF(380, foot, mR, 3.5);
      if (om > 0) {
        const mesaN = 0.5 + 0.5 * tfbmF([q[0] * 380 + 2.1 + 0.4 * warp, q[1] * 380 + 2.1 - 0.4 * warp, q[2] * 380 + 2.1], om);
        const talus = smooth(0.32, 0.54, mesaN) * 150;
        const bench1 = smooth(0.46, 0.54, mesaN) * 260;
        const bench2 = smooth(0.6, 0.65, mesaN) * 440;
        h += (talus + bench1 + bench2) * m.mesaZone * Math.min(om, 1);
      }
    }

    // 2) Deep meandering Grand Canyons (2–18 km scale, 500–850 m deep gorges slicing down to canyon rivers)
    const canyonMask = smooth(0.05, 0.2, m.landRaw) * (1 - 0.85 * m.polar);
    if (canyonMask > 0.01) {
      const ocn = layerOctF(320, foot, mR, 3.5);
      if (ocn > 0) {
        const cn = tfbmF([q[0] * 320 + 9 + 0.55 * warp, q[1] * 320 + 9 - 0.55 * warp, q[2] * 320 + 9], ocn);
        const ridge = 1 - Math.abs(cn);
        const gorgeOuter = smooth(0.7, 0.89, ridge);
        const gorgeInner = smooth(0.86, 0.97, ridge);
        const w = Math.min(ocn, 1);
        canyon = Math.max(gorgeOuter * 0.5, gorgeInner) * canyonMask * w;
        h -= (gorgeOuter * 360 + gorgeInner * 420) * canyonMask * w;
      }
    }

    // 3) Sweeping Alpine Cordilleras (sharp jagged ridges up to ~5 200 m)
    if (m.tect > 0.01) {
      const oa = layerOctF(340, foot, mR, 4);
      if (oa > 0) {
        const alpN = 1 - Math.abs(tfbmF(sc(q, 340, 5.4), oa));
        h += (1450 + 2850 * alpN * alpN) * m.tect * m.tect * Math.min(oa, 1);
      }
    }

    // 4) Volcanic basalt shields & circular calderas
    if (m.volc > 0.01) {
      const ov = layerOctF(140, foot, mR, 3);
      if (ov > 0) {
        const volcH = 0.5 + 0.5 * tfbmF(sc(q, 140, 15.2), ov);
        h += (320 + 780 * volcH) * m.volc * Math.min(ov, 1);
      }
      h += edmundsCaldera(q, foot, mR) * m.volc;
    }

    // 5) Meso-scale crags, ravines, badlands ridges & sculpted cliffs (300 m – 2.2 km scale, continuous LOD)
    let meso = 0;
    if (landFade > 0.01) {
      const oh = layerOctF(2600, foot, mR, 3);
      if (oh > 0) {
        meso = tfbmF(sc(q, 2600, 3.2), oh);
        const crag = 1 - Math.abs(meso);
        const amp = (130 + 230 * m.tect + 150 * m.volc + 95 * m.mesaZone) * (1 - 0.72 * m.erg);
        h += (0.45 * (0.5 + 0.5 * meso) + 0.55 * crag * crag) * amp * landFade * Math.min(oh, 1);
      }
    }

    // 6) Sinuous wind-carved sand dunes (fixed base wind axes + bounded domain warp -> organic curved dunes, ZERO bullseye rings)
    const wDune = ownFade(220, foot);
    if (m.erg > 0.01 && wDune > 0) {
      const u1 = q[0] * 0.6 + q[1] * 0.8 + q[2] * 0.15;
      const u2 = -q[0] * 0.8 + q[1] * 0.6 + q[2] * 0.1;
      const ph1 = u1 * 14000 + 3.2 * warp + 1.8 * meso;
      const x1 = fract(ph1 / (2 * Math.PI));
      const d1 = x1 < 0.76 ? smooth(0, 0.76, x1) : smooth(1, 0.76, x1);
      const ph2 = u2 * 9500 - 2.4 * meso + 1.6 * warp;
      const x2 = fract(ph2 / (2 * Math.PI));
      const d2 = x2 < 0.74 ? smooth(0, 0.74, x2) : smooth(1, 0.74, x2);
      h += (d1 * 32 + d2 * 12) * m.erg * wDune;
    }

    // 7) Close-range rock outcrops, arroyos & cliff buttresses (80–300 m scale -> silhouettes on foot, continuous LOD)
    if (landFade > 0.01) {
      const oo = layerOctF(22000, foot, mR, 2.5);
      if (oo > 0) {
        const outN = tfbmF(sc(q, 22000, 14.1), oo);
        const outRidge = 1 - Math.abs(outN);
        h += (0.5 + 0.5 * outN + 0.6 * outRidge * outRidge) * 20 * (1 - 0.8 * m.erg) * landFade * Math.min(oo, 1);
      }
    }

    h += 280 * m.polar * smooth(-0.05, 0.08, m.landRaw);
  }
  const dCamp = Math.hypot(q[0] - BRANDS_CAMP_Q[0], q[1] - BRANDS_CAMP_Q[1], q[2] - BRANDS_CAMP_Q[2]);
  if (dCamp < 6.6e-5) {
    const flat = smooth(6.6e-5, 2.8e-5, dCamp);
    h = h + (BRANDS_CAMP_H - h) * flat;
  }
  return { h: Math.max(h, 0), depth: edmundsSeabed(-h, m.landRaw), canyon, macro: m };
}

/**
 * Edmunds' ground vegetation class (ESA WorldCover codes reused by grass-layout.ts / character-renderer.ts)
 * and linear K2-adapted flora tint at a body-fixed point `p` [m] on Edmunds' axes.
 */
export function edmundsVegetationAt(p: V3, mR = 6.371e6): { cover: number; rgb: number } {
  const l = Math.hypot(p[0], p[1], p[2]) || 1;
  const q: V3 = [p[0] / l, p[1] / l, p[2] / l];
  if (Math.hypot(q[0] - BRANDS_CAMP_Q[0], q[1] - BRANDS_CAMP_Q[1], q[2] - BRANDS_CAMP_Q[2]) < 1.8e-5) {
    return { cover: 0, rgb: 0x8a7254 };
  }
  const m = edmundsMacro(q);
  if (m.landRaw < -0.02 || m.polar > 0.35 || m.volc > 0.45 || m.erg > 0.45) {
    return { cover: 0, rgb: 0x8a7254 };
  }
  if (m.oasis < 0.15 && m.humid < 0.48) return { cover: 0, rgb: 0x8a7254 };
  const s = edmundsSample(q, mR, 8);
  if (s.depth > 0 || s.h < 2.2) return { cover: 0, rgb: 0x8a7254 };
  const canyonOasis = s.canyon * smooth(240, 15, s.h);
  const fertility = Math.max(m.oasis, canyonOasis * 0.92);
  if (fertility < 0.2 && m.humid < 0.52) return { cover: 0, rgb: 0x8a7254 };
  // Shoreline / canyon riverbank reeds (warm K2 olive-bronze sRGB)
  if (s.h < 22 && fertility > 0.28) return { cover: 90, rgb: 0x7c8a46 };
  // Lush K2 golden-olive oasis meadow or steppe shrubs
  const patch = 0.5 + 0.5 * gnoise(sc(q, 60000, 4.1));
  if (fertility > 0.36) {
    return patch > 0.68 ? { cover: 20, rgb: 0xa09148 } : { cover: 30, rgb: 0x88944a };
  }
  // Sparse dry golden steppe tufts on semi-arid plains & valley margins
  return patch > 0.45 ? { cover: 60, rgb: 0xa89254 } : { cover: 0, rgb: 0x8a7254 };
}

/** Mann's continents at q (0 … 1, the glaciers the low ones): relief's first noise, mannCrevasse's `base` */
export const mannBase = (q: V3, mR: number, foot = 0.05) => 0.5 + 0.5 * tfbm(sc(q, 6), Math.max(layerOct(6, foot, mR, 5), 1));

/**
 * The ground's height [m] at a unit direction on the body's axes, as the tracer draws it at a pixel
 * footprint `foot` [m] (the finest detail: 0.05 m) on a body of `mR` metres per radius. Miller: its giant waves at the
 * scene's clock `tSec` [s] (millerWave — felt, PLAN-PLANETES-AAA P3); without a clock, the sea's level.
 */
export function relief(surf: number, q: V3, mR: number, foot = 0.05, tSec?: number): number {
  if (surf === SURF.ocean) return tSec === undefined ? 0 : millerWaves(q, tSec, mR, foot);
  if (surf === SURF.ice) {
    const base = mannBase(q, mR, foot);
    let h = base * 1400 - MANN_CREVASSE_DEPTH * mannCrevasse(q, base, foot, mR);
    h += ridged(sc(q, 24, 5), layerOct(24, foot, mR, 4)) * 900;
    const oh = layerOctF(300, foot, mR, 5);
    if (oh > 0) h += ridgedMF(sc(q, 300, 2), oh) * 1800;
    const oc = layerOct(3000, foot, mR, 3);
    if (oc > 0) h += ridged(sc(q, 3000, 7), oc) * 300;
    const orc = layerOct(30000, foot, mR, 3);
    if (orc > 0) h += (0.5 + 0.5 * tfbm(sc(q, 30000), orc)) * 40;
    const ou = layerOct(300000, foot, mR, 2);
    if (ou > 0) h += (0.5 + 0.5 * tfbm(sc(q, 300000), ou)) * 4;
    return h;
  }
  if (surf === SURF.rock) return edmundsSample(q, mR, foot).h;
  return 0;
}

// Titan's seas (hd-maps.ts: its seas' map — 128 + 4 per km of signed distance to their shores, the sea over 128): the
// map's texels, read as the tracer reads the relief's blue (trace.wgsl titanSea: bilinear, repeated east–west, clamped
// north–south); none: no sea known
let titanSeas: { px: Uint8Array; W: number; H: number } | null = null;
/** Titan's seas' map's texels (its grey channel, rows from the north), or null */
export function setTitanSeas(px: Uint8Array | null, W = 0, H = 0) {
  titanSeas = px ? { px, W, H } : null;
}
/** The signed distance [km] from Titan's seas' shores at q (> 0 in a sea); −100 with no map */
export function titanSeaAt(q: V3): number {
  const m = titanSeas;
  if (!m) return -100;
  const u = 0.5 + Math.atan2(q[1], q[0]) / (2 * Math.PI);
  const v = 0.5 - Math.asin(Math.min(Math.max(q[2], -1), 1)) / Math.PI;
  const x = u * m.W - 0.5,
    y = v * m.H - 0.5;
  const x0 = Math.floor(x),
    y0 = Math.floor(y),
    fx = x - x0,
    fy = y - y0;
  const at = (i: number, j: number) => m.px[Math.min(Math.max(j, 0), m.H - 1) * m.W + (((i % m.W) + m.W) % m.W)]!;
  const g = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
  return (g - 128) / 4;
}

/**
 * Titan's ground under its haze (trace.wgsl titanRelief, the same): a swell of highlands and basins, ridged hills on the
 * highlands, the polar seas' beds and the land about them above their level, the equatorial belt's linear dunes
 * (east–west, 2.5 km apart, ~90 m), a few metres' roughness [m].
 */
export function titanRelief(q: V3, mR: number, foot = 0.05): number {
  let h = tfbm(sc(q, 4), Math.max(layerOct(4, foot, mR, 4), 1)) * 400;
  const hi = smooth(0, 0.25, tfbm(sc(q, 10, 3), 2));
  const oh = layerOct(60, foot, mR, 4);
  if (oh > 0) h += (ridged(sc(q, 60, 5), oh) - 0.5) * 600 * hi;
  const sd = titanSeaAt(q);
  if (sd > -80) {
    h += (Math.abs(h) * 0.25 + 8 - h) * smooth(-80, -15, sd);
    h += (-2 - 6 * Math.min(Math.max(sd, 0), 30) - h) * smooth(-0.3, 0.3, sd);
  }
  const lat = Math.asin(Math.min(Math.max(q[2], -1), 1));
  const field = smooth(0.45, 0.3, Math.abs(lat)) * smooth(-0.05, 0.25, tfbm(sc(q, 12, 7), 2)) * (1 - hi);
  if (layerOct(1030, foot, mR, 1) > 0 && field > 0.001) {
    const y = (lat * mR) / 2500 + 1.6 * tfbm(sc(q, 150, 11), 2);
    const x = y - Math.floor(y);
    const d = 1 - Math.abs(2 * x - 1);
    h += d * d * (3 - 2 * d) * 90 * field;
  }
  const os = layerOct(8580, foot, mR, 3);
  if (os > 0) h += tfbm(sc(q, 8580), os) * 12;
  return h;
}

const u2f = (h: number) => (h >>> 8) / 16777216;
/** The tracer's hash4: four uniform numbers from a lattice cell (x ^ a, y ^ b, z ^ c). */
function hash4(x: number, y: number, z: number): [number, number, number, number] {
  const h = hash3u(x >>> 0, y >>> 0, z >>> 0);
  const h2 = pcg(h),
    h3 = pcg(h2),
    h4 = pcg(h3);
  return [u2f(h), u2f(h2), u2f(h3), u2f(h4)];
}

/** How cratered one of our airless worlds is, by its map's index (the tracer's craterDensity). */
export function craterDensity(m: number) {
  return m === 2 ? 0.35 : m === 10 ? 0.03 : m === 11 ? 0.12 : m === 15 ? 0.5 : m === 12 ? 0.75 : 1;
}

/**
 * The ground of one of our airless worlds finer than its map (the tracer's craterRelief): craters in six
 * sizes (cells 4 km … 5 m, at most one in each: a bowl, its rim, its ejecta; fresh or worn) and a
 * swell of a few km — height [m] at a unit direction q on its axes (m: its map's index; mR: metres per
 * radius; foot: the pixel's footprint [m]).
 */
export function craterRelief(m: number, q: V3, mR: number, foot = 0.05): number {
  const dens = craterDensity(m);
  let h = 0;
  let ej = 0;
  let cell = 4000;
  for (let l = 0; l < 7; l++) {
    const w = Math.min(Math.max(Math.log2(cell / (8 * Math.max(foot, 0.05))), 0), 1);
    if (w <= 0) break;
    const k = mR / cell;
    const p: V3 = [q[0] * k, q[1] * k, q[2] * k];
    const c = [Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])];
    const r = hash4(c[0]! ^ Math.imul(m, 7919), c[1]! ^ Math.imul(l, 104729), c[2]! ^ 0x9e3779b9);
    if (r[3] < dens * 0.55) {
      const r2 = hash4(c[0]! ^ Math.imul(l, 2654435), c[1]! ^ Math.imul(m, 40503), c[2]! ^ 0x85ebca6b);
      const rad = 0.08 + 0.2 * r2[0] * r2[0];
      const ctr = [0, 1, 2].map((i) => c[i]! + 0.5 + (r[i]! - 0.5) * (1 - 3.2 * rad));
      const x = Math.hypot(p[0] - ctr[0]!, p[1] - ctr[1]!, p[2] - ctr[2]!) / rad;
      if (x < 1.6) {
        const fresh = 0.3 + 0.7 * r2[1];
        const D = 0.4 * rad * cell * fresh;
        const Hr = 0.22 * D;
        h += w * (x < 1 ? (x * x - 1) * D + Hr : Hr * Math.exp(-4 * (x - 1)) * smooth(1.6, 1.15, x));
        if (cell > 40) ej += fresh ** 6 * smooth(1.55, 0.9, x);
      }
    }
    cell *= 0.33333;
  }
  // (the boulders and the cobbles on it — the airless worlds', not Mars's: the ground's geometry, as the body raster draws it)
  if (m !== 2) h += airlessRocks(q, mR, foot, Math.min(ej, 1), Math.max(dens, 0.25), 2).h;
  h += moonOwn(m, q, mR, foot);
  const os = layerOctF(mR / 3000, foot, mR, 5);
  if (os > 0) h += tfbmF(sc(q, mR / 3000, m * 3.7), os) * Math.min(os, 1) * 90;
  return h;
}

/**
 * Rocks on an airless world's ground (the tracer's airlessRocks, the same in float64): three lattices of 8, 2 and 0.5 m cells on
 * the face of the cube the point is on (its two other body axes, metres), at most one rock in each — a lumpy, squashed dome draped
 * on the ground, its footprint inside its cell —, none within two cells of the face's edge, more where a fresh crater threw its
 * ejecta (ej). q: the direction (on the sphere, absolute: q·mR [m]); levels: 2 the geometry (boulders, cobbles), 3 the pebbles
 * too → the height over the ground [m] and its slope (body axes).
 */
export function airlessRocks(q: V3, mR: number, foot: number, ej: number, dens: number, levels = 2): { h: number; g: V3 } {
  const aq = q.map(Math.abs);
  const k = aq[2]! >= Math.max(aq[0]!, aq[1]!) ? 2 : aq[1]! >= aq[0]! ? 1 : 0;
  const i = (k + 1) % 3,
    j = (k + 2) % 3;
  const edge = (aq[k]! - Math.max(aq[i]!, aq[j]!)) * mR;
  let best = { h: 0, g: [0, 0, 0] as V3 };
  for (let l = 0; l < levels; l++) {
    const S = [8, 2, 0.5][l]!;
    const w = Math.min(Math.max(Math.log2(S / (8 * Math.max(foot, 0.05))), 0), 1);
    if (w <= 0) break;
    if (edge < 2 * S) continue;
    const px = (q[i]! * mR) / S,
      py = (q[j]! * mR) / S;
    const cx = Math.floor(px),
      cy = Math.floor(py),
      cz = k * 4 + l;
    const r = hash4(cx ^ 0x2545f491, cy ^ 0x9e3779b9, cz ^ 0x68e31da4);
    const pr = [0.06, 0.08, 0.1][l]! + [0.6, 0.5, 0.4][l]! * ej;
    if (r[3] >= pr * dens) continue;
    const r2 = hash4(cx ^ 0x85ebca6b, cy ^ 0xc2b2ae35, cz ^ 0x27d4eb2f);
    const rad = 0.06 + 0.14 * r2[0] * r2[0];
    const ctr = [cx + 0.5 + (r[0] - 0.5) * (1 - 4 * rad), cy + 0.5 + (r[1] - 0.5) * (1 - 4 * rad)];
    const dl: V3 = [0, 0, 0];
    dl[i] = (px - ctr[0]!) * S;
    dl[j] = (py - ctr[1]!) * S;
    const t = (dl[0] * q[0] + dl[1] * q[1] + dl[2] * q[2]) / q[k]!;
    const dv: V3 = [dl[0] - (k === 0 ? t : 0), dl[1] - (k === 1 ? t : 0), dl[2] - (k === 2 ? t : 0)];
    const d = Math.hypot(...dv);
    const R = rad * S;
    const dir: V3 = [dv[0] / Math.max(d, 1e-6), dv[1] / Math.max(d, 1e-6), dv[2] / Math.max(d, 1e-6)];
    // (irregular: its radius by the direction, three harmonics — 2, 3 and 5 lobes — of random phases)
    const th = Math.atan2(dl[j]!, dl[i]!);
    const am = [0.16, 0.11, 0.06].map((a, n) => a * (0.5 + [r2[1], fract(r2[1] * 3.17), fract(r2[1] * 5.3)][n]!));
    const ph = [r[2], r2[2], r2[3]].map((x) => 6.2831853 * x);
    const Re = R * (1 + am[0]! * Math.cos(2 * th + ph[0]!) + am[1]! * Math.cos(3 * th + ph[1]!) + am[2]! * Math.cos(5 * th + ph[2]!));
    if (d >= 1.3 * Re) continue;
    // (a block, 1 − ρ³, the regolith piled against its foot — trace.wgsl's)
    const kv = 0.45 + 0.4 * fract(r2[1] * 7.31);
    const rho = d / Re;
    const core = Math.max(1 - rho * rho * rho, 0);
    const fil = 0.16 * (1 - smooth(0.75, 1.3, rho));
    const top = kv * R * (core + fil);
    if (top <= 1e-4 || w * top <= best.h) continue;
    const uf = Math.min(Math.max((rho - 0.75) / 0.55, 0), 1);
    const gk = (w * kv * R * (-3 * rho * rho * (rho <= 1 ? 1 : 0) - (0.16 * 6 * uf * (1 - uf)) / 0.55)) / Re;
    best = { h: w * top, g: [gk * dir[0], gk * dir[1], gk * dir[2]] };
  }
  return best;
}

/** a feature of size s [m] faded in as the pixel resolves it (the tracer's ownFade) */
const ownFade = (s: number, foot: number) => Math.min(Math.max(Math.log2(s / (8 * Math.max(foot, 0.05))), 0), 1);
const fract = (x: number) => x - Math.floor(x);
const add = (p: V3, o: V3): V3 => [p[0] + o[0], p[1] + o[1], p[2] + o[2]];

/**
 * The moons' own ground (PLAN-PLANETES-AAA P8 A4; trace.wgsl moonOwn, the same) [m], by their map's index: Europa's double
 * ridges and chaos, Ganymede's grooved lanes, Io's paterae and massifs, Enceladus's tiger stripes.
 */
export function moonOwn(m: number, q: V3, mR: number, foot = 0.05): number {
  if (m === 11) {
    // (three families of double ridges, the younger over the older; the chaos's hummocks where its mask is up)
    let h = 0;
    for (let k = 0; k < 3; k++) {
      const w = ownFade(0.5 * [2400, 840, 300][k]!, foot);
      if (w <= 0) continue;
      const o = [0, 7.3, 2.9][k]!;
      const a = Math.abs(tfbm(add(sc(q, mR / [40000, 14000, 5000][k]!), [o, o, o]), 1)) / 0.06;
      const r = (Math.exp(-a * a) - 0.7 * Math.exp(-9 * a * a)) * [250, 150, 70][k]!;
      h = Math.max(h, w * r) + Math.min(w * r, 0);
    }
    const fc = ownFade(3000, foot);
    if (fc <= 0) return h;
    const n0 = tfbm(sc(q, mR / 250000, 3.3), 1);
    if (n0 < 0.25) return h;
    const c = smooth(0.25, 0.4, n0);
    return h + ((150 * ridged(sc(q, mR / 6000, 1.1), 2) - 60) * fc - h) * c;
  }
  if (m === 12) {
    const w = ownFade(2000, foot);
    if (w <= 0) return 0;
    const lane = smooth(-0.15, 0.05, tfbm(sc(q, mR / 500000, 5.1), 1));
    if (lane <= 0) return 0;
    const wx = tfbm(sc(q, mR / 120000), 1),
      wy = tfbm(sc(q, mR / 120000, 4), 1);
    const k = mR / 300000;
    const c = [Math.floor(q[0] * k + 0.6 * wx), Math.floor(q[1] * k + 0.6 * wy), Math.floor(q[2] * k)];
    const r = hash4(c[0]! ^ 0x2545f491, c[1]! ^ 0x68e31da4, c[2]! ^ 0xb5297a4d);
    const d: V3 = [r[0] - 0.5, r[1] - 0.5, r[2] - 0.5];
    const l = Math.hypot(...d);
    const s = ((q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) / l) * (mR / 4000);
    return w * lane * 500 * (Math.abs(Math.sin(Math.PI * s)) - 0.64);
  }
  if (m === 10) {
    const w = ownFade(60000, foot);
    if (w <= 0) return 0;
    const p = sc(q, mR / 120000);
    const c = [Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])];
    const r = hash4(c[0]! ^ 0x9e3779b9, c[1]! ^ 0x2545f491, c[2]! ^ 0x85ebca6b);
    const x = Math.hypot(...[0, 1, 2].map((i) => p[i]! - (c[i]! + 0.5 + (r[i]! - 0.5) * 0.1)));
    if (r[3] < 0.35) return -w * (700 + 900 * fract(r[1] * 5.7)) * (1 - smooth(0.92, 1.05, x / (0.12 + 0.18 * fract(r[0] * 7.13))));
    if (r[3] > 0.95) {
      const u = x / (0.3 + 0.1 * fract(r[2] * 3.1));
      return w * (4000 + 4000 * fract(r[0] * 11.3)) * smooth(1, 0.2, u) * (0.6 + 0.4 * ridged(sc(q, mR / 20000), 2));
    }
    return 0;
  }
  if (m === 15 && q[2] < -0.45) {
    const w = ownFade(2000, foot);
    if (w <= 0) return 0;
    const x = q[0] * mR,
      y = q[1] * mR;
    const along = x * 0.8253 + y * 0.5646;
    const k = (-x * 0.5646 + y * 0.8253) / 35000;
    const n = Math.min(Math.max(Math.round(k - 0.5) + 0.5, -1.5), 1.5);
    const d = (k - n) * 35000;
    const ad = Math.abs(d) - 2500;
    const prof = -400 * Math.exp(-d * d * 1e-6) + 150 * Math.exp(-ad * ad * 1e-6);
    return w * prof * smooth(75000, 55000, Math.abs(along + 10000 * n)) * smooth(-0.45, -0.6, q[2]);
  }
  return 0;
}

/** Miller's giant waves (PLAN-PLANETES-AAA P3; trace.wgsl reliefBase, the same): three trains of crests ~3 700 km apart,
 *  each a wall ~1.2 km high — its front face steep (MW_FRONT m from the crest down to the sea: up to ~35°), its back a long
 *  slope (MW_BACK m) —, moving at ~24–35 m/s; the crest's height varying along it. */
export const MW_HEIGHT = 1200;
export const MW_FRONT = 2500;
export const MW_BACK = 18000;
/** where a wall breaks: its lip [m from the crest, ahead] and the share of its height over which the lip curls */
export const MW_LIP = 400;

/** Miller's three trains at a unit direction q, tSec seconds into the scene's clock: each one's way (unit, Miller's axes),
 *  the point's signed distance from its nearest crest [m, + ahead of it — the crest coming], its crest's height there [m]. */
export function millerTrains(q: V3, tSec: number, mR: number, foot = 0.05): { way: V3; s: number; amp: number }[] {
  const out: { way: V3; s: number; amp: number }[] = [];
  for (let i = 0; i < 3; i++) {
    const d = [Math.cos(i * 2.1 + 0.3), Math.sin(i * 2.1 + 0.3), 0.35 * i - 0.3];
    const l = Math.hypot(d[0]!, d[1]!, d[2]!);
    const ph = ((q[0] * d[0]! + q[1] * d[1]! + q[2] * d[2]!) / l) * 14 + i * 1.7 - tSec * (4e-5 + 1e-5 * i);
    // (the crest at the sine's top, as the trains always were: ph = π/2; u the phase from it, (−π, π])
    let u = ph - Math.PI / 2;
    u -= 2 * Math.PI * Math.round(u / (2 * Math.PI));
    out.push({
      way: [d[0]! / l, d[1]! / l, d[2]! / l],
      s: (u / 14) * mR,
      amp: MW_HEIGHT * (0.65 + 0.35 * tfbm(sc(q, 40, i), Math.max(layerOct(40, foot, mR, 5), 1))),
    });
  }
  return out;
}

/** The giant waves at a unit direction q on Miller's axes, tSec seconds into the scene's clock: the sea's height [m], and the
 *  tallest wave's — its crest's height [m] and the point's signed distance from that crest [m, + ahead of it: its face]. */
export function millerWave(q: V3, tSec: number, mR: number, foot = 0.05): { h: number; crest: number; front: number } {
  let h = 0;
  let best = 0;
  let crest = 0;
  let front = Number.POSITIVE_INFINITY;
  for (const t of millerTrains(q, tSec, mR, foot)) {
    let prof: number;
    if (t.s >= 0) {
      const x = Math.min(t.s / MW_FRONT, 1);
      prof = (1 - x) * (1 - x) * (1 + 2 * x);
    } else prof = Math.exp(-((t.s / MW_BACK) ** 2));
    const hi = t.amp * prof;
    h += hi;
    if (hi > best) {
      best = hi;
      crest = t.amp;
      front = t.s;
    }
  }
  return { h, crest, front };
}

/** Miller's giant waves' height [m] (millerWave's) — felt: the ground the ship lands on, flies into, rides up. */
export function millerWaves(q: V3, tSec: number, mR: number, foot = 0.05): number {
  return millerWave(q, tSec, mR, foot).h;
}

/** Mann's crevasses (trace.wgsl mannCrevasse, the same — felt: a walker falls in): in its glaciers — the continents' lows —, fields of
 *  short parallel cracks open at both ends, few of them (Sam, 1 Jan 2027): rows MC_GAP m apart cut in lengths of MC_LONG m, under half
 *  of them holding a crack 60 to 210 m long, 3 to 8.4 m wide at its middle, the narrow ones shallower: their walls never steeper than 10 m
 *  a metre; wider and fainter with the footprint, gone at 14 m.
 *  Their depth's share (0 … 1) at q; `base` the continents' noise there (relief's). */
export const MANN_CREVASSE_DEPTH = 14;
const MC_GAP = 70;
/** a place's number along a way of the planet's axes (the rows, MC_GAP m apart; their lengths, 240 m): 64 m · q, the tracer's mannAt */
const mannAt = (q: V3, m: V3) => 64 * (q[0] * m[0] + q[1] * m[1] + q[2] * m[2]);
const mannDraw = (v: number) => (pcgBits(v) >>> 8) / 16777216;
export function mannCrevasse(q: V3, base: number, foot: number, mR: number): number {
  const glacier = smooth(0.5, 0.38, base) * (1 - smooth(6, 14, foot));
  if (glacier <= 0) return 0;
  const field = smooth(-0.05, 0.15, gnoise(sc(q, 5200, 8)));
  if (field <= 0) return 0;
  const d1 = 0.5 * (q[0] - q[1]) + 0.70710678 * q[2];
  const a = mannAt(q, [711, -711, 1006]) + 1.2 * gnoise(sc(q, 5120, 5));
  const row = Math.floor(a);
  const r1 = mannDraw(row);
  const d2 = 0.5 * (q[0] - q[1]) - 0.70710678 * q[2];
  const v = mannAt(q, [207, -207, -293]) + 7 * r1;
  const seg = Math.floor(v);
  const r2 = mannDraw(seg ^ pcgBits(row));
  // (its length in metres on the ground, as its width below: along a row's circle v goes by √(1 − d1² − d2²) / √(1 − d1²) of that)
  const run = Math.sqrt(Math.max(1 - d1 * d1 - d2 * d2, 0) / Math.max(1 - d1 * d1, 1e-6));
  const s = (2 * (v - seg) - 1) / ((0.25 + 0.65 * r2) * Math.max(run, 0.05));
  if (r2 < 0.45 || Math.abs(s) >= 1) return 0;
  const half = Math.max((1.5 + 2.7 * r1) * (1 - s * s), 0.02);
  const wide = half + 0.8 * Math.max(foot - 0.5, 0);
  const x = (Math.abs(a - row - 0.5 - 0.3 * (r1 - 0.5)) * MC_GAP) / Math.sqrt(Math.max(1 - d1 * d1, 0.04));
  // (none in the belt where that is nothing: they would run on for hundreds of metres; none about the rows' pole: they would turn round it)
  return (
    Math.min(half / 2.4, 1) *
    (half / wide) *
    (1 - smooth(0, wide, x)) *
    glacier *
    field *
    smooth(0.05, 0.12, run) *
    smooth(0.05, 0.12, 1 - d1 * d1)
  );
}

/** Mann's frozen clouds (PLAN-PLANETES-AAA P4; trace.wgsl mannCloud, the same — the film's): slabs of ice ~1.8–2.2 km up, in
 *  patches tens of km across, ~150–500 m thick at their middle, thinning to their edge. Their bottom and top [m over the sphere]
 *  at q, and how much of one is there (0: none). */
export function mannCloud(q: V3): { bottom: number; top: number; mask: number } {
  const mask = smooth(0.6, 0.68, 0.5 + 0.5 * tfbm(sc(q, 120, 31), 4));
  const mid = 1950 + 400 * tfbm(sc(q, 900, 7), 3);
  const half = 0.5 * (150 + 350 * (0.5 + 0.5 * tfbm(sc(q, 3000, 5), 3))) * mask;
  return { bottom: mid - half, top: mid + half, mask };
}

/** The Earth's radius [m] (its relief's scale): WGS84's a — the ellipsoid on its squashed axes the sphere (ellipsoid.ts). */
export const EARTH_RM = WGS84_A;

/** Musgrave's ridged multifractal (the tracer's ridgedMF): sharp crests, smooth valleys; 0 … ~1; `oct`
 *  fractional (the last octave faded in). */
function ridgedMF(p0: V3, oct: number): number {
  let p = p0;
  let sig = 1 - Math.abs(gnoise(p));
  sig *= sig;
  let sum = sig,
    amp = 1,
    norm = 1;
  for (let i = 1; i < oct; i++) {
    p = [p[0] * 2.03 + 1.7, p[1] * 2.03 + 9.2, p[2] * 2.03 + 3.1];
    const w = Math.min(Math.max(sig * 1.8, 0), 1);
    amp *= 0.5;
    const fade = Math.min(Math.max(oct - i, 0), 1);
    sig = 1 - Math.abs(gnoise(p));
    sig = sig * sig * w;
    sum += sig * amp * fade;
    norm += amp * fade;
  }
  return sum / norm;
}
/** Fractal noise with a fractional number of octaves (the tracer's tfbmF). */
function tfbmF(p0: V3, oct: number): number {
  let p = p0;
  let a = 0.5,
    s = 0,
    n = 0;
  for (let i = 0; i < oct; i++) {
    const fade = Math.min(Math.max(oct - i, 0), 1);
    s += a * fade * gnoise(p);
    n += a * fade;
    p = [p[0] * 2.03 + 1.7, p[1] * 2.03 + 9.2, p[2] * 2.03 + 3.1];
    a *= 0.5;
  }
  return s / Math.max(n, 1e-6);
}
/** The tracer's octaveKept, ridgedMFw, tfbmFw: each octave (wavelength λ [m]) weighed by what the
 *  heights hold — drawn where their resolution res is coarser, faded out where they resolve it. */
const octaveKept = (lam: number, res: number) => 1 - smooth(res, 3 * res, lam);
/** the first octave kept (λ < 3 res) of a ladder from lam0 halved by 2.03 (the tracer's firstKept) */
const firstKept = (lam0: number, res: number) => Math.max(Math.floor(Math.fround(Math.log2(lam0 / (3 * res)) / 1.0215)) + 1, 0);
function ridgedMFw(p0: V3, oct: number, lam0: number, res: number): number {
  const i0 = firstKept(lam0, res);
  let p = p0;
  let lam = lam0,
    amp = 1,
    norm = 1;
  for (let i = 1; i <= i0; i++) {
    p = [p[0] * 2.03 + 1.7, p[1] * 2.03 + 9.2, p[2] * 2.03 + 3.1];
    lam /= 2.03;
    amp *= 0.5;
    norm += amp * Math.min(Math.max(oct - i, 0), 1);
  }
  if (i0 >= oct) return 0;
  let sig = 1 - Math.abs(gnoise(p));
  sig *= sig;
  let sum = (sig - 0.3) * amp * (i0 === 0 ? 1 : Math.min(Math.max(oct - i0, 0), 1)) * octaveKept(lam, res);
  for (let i = i0 + 1; i < oct; i++) {
    p = [p[0] * 2.03 + 1.7, p[1] * 2.03 + 9.2, p[2] * 2.03 + 3.1];
    lam /= 2.03;
    const w = Math.min(Math.max(sig * 1.8, 0), 1);
    amp *= 0.5;
    const fade = Math.min(Math.max(oct - i, 0), 1);
    sig = 1 - Math.abs(gnoise(p));
    sig = sig * sig * w;
    sum += (sig - 0.3) * amp * fade * octaveKept(lam, res);
    norm += amp * fade;
  }
  return sum / norm;
}
/** (25 Nov 2026, Sam's decision of 25 Nov) the data's resolution [m] from which no survey holds the ground — the global data's
 *  (earth-tiles.ts TILE_RES_MIN; trace.wgsl DETAIL_SURVEY_RES) */
export const DETAIL_SURVEY_RES = 25;
/** How much of an octave (wavelength λ [m]) of the finest layer is drawn over data of resolution res [m]: the coarser layers'
 *  rule (octaveKept) on the surveyed ground — whole there by res ≤ DETAIL_SURVEY_RES / 2 —, none of it on the global data's (res ≥
 *  DETAIL_SURVEY_RES: the detail unchanged where nothing is surveyed), smooth between (no seam at a survey's edge). */
export const surveyKept = (lam: number, res: number) =>
  1 - (1 - smooth(DETAIL_SURVEY_RES / 2, DETAIL_SURVEY_RES, res)) * (1 - octaveKept(lam, res));
/** tfbmF with each octave weighed by surveyKept (an octave weighed 0 not computed) — the finest layer's */
function tfbmFs(p0: V3, oct: number, lam0: number, res: number): number {
  let p = p0;
  let a = 0.5,
    s = 0,
    n = 0,
    lam = lam0;
  for (let i = 0; i < oct; i++) {
    const fade = Math.min(Math.max(oct - i, 0), 1);
    const w = surveyKept(lam, res);
    if (w > 0) s += a * fade * gnoise(p) * w;
    n += a * fade;
    p = [p[0] * 2.03 + 1.7, p[1] * 2.03 + 9.2, p[2] * 2.03 + 3.1];
    a *= 0.5;
    lam /= 2.03;
  }
  return s / Math.max(n, 1e-6);
}
function tfbmFw(p0: V3, oct: number, lam0: number, res: number): number {
  const i0 = firstKept(lam0, res);
  let p = p0;
  let a = 0.5,
    s = 0,
    n = 0,
    lam = lam0;
  for (let i = 0; i < oct; i++) {
    const fade = Math.min(Math.max(oct - i, 0), 1);
    if (i >= i0) s += a * fade * gnoise(p) * octaveKept(lam, res);
    n += a * fade;
    p = [p[0] * 2.03 + 1.7, p[1] * 2.03 + 9.2, p[2] * 2.03 + 3.1];
    a *= 0.5;
    lam /= 2.03;
  }
  return s / Math.max(n, 1e-6);
}
/** A layer's octaves resolved at a footprint, fractional (the tracer's layerOctF). */
const layerOctF = (f: number, foot: number, mR: number, most: number) =>
  Math.min(Math.max(Math.log2(mR / (f * 4 * Math.max(foot, 0.05))), 0), most);

/** The mountains' warp at a geodetic direction q (the tracer's earthWarpExact — on the GPU read from grids round
 *  the camera, system/warp-grid.ts): the ridged lattice's move, in its units. */
export function earthWarp(q: V3): V3 {
  return [0.7 * tfbm(sc(q, 600, 3.1), 2), 0.7 * tfbm(sc(q, 600, 7.7), 2), 0.7 * tfbm(sc(q, 600, 1.3), 2)];
}

/**
 * The Earth's relief finer than its height map (h0: the map's height there [m]; res: the heights'
 * resolution there [m] — the layers it resolves faded out): on its mountains a ridged multifractal on a
 * warped lattice (ridges ~4 km apart down to ~100 m), hills on its plains, rocks — the tracer's
 * earthDetail, at a pixel footprint `foot` [m].
 */
export function earthDetail(q: V3, h0: number, foot = 0.05, res = EARTH_MAP_RES): number {
  const mount = smooth(300, 2500, h0);
  const land = smooth(0, 40, h0);
  let h = 0;
  const o1 = layerOctF(1500, foot, EARTH_RM, 7);
  if (o1 > firstKept(EARTH_RM / 1500, res) && mount > 0) {
    const w = earthWarp(q);
    const pw: V3 = [q[0] * 1500 + 11 + w[0], q[1] * 1500 + 11 + w[1], q[2] * 1500 + 11 + w[2]];
    h += ridgedMFw(pw, o1, EARTH_RM / 1500, res) * 1500 * mount;
  }
  const o2 = layerOctF(20000, foot, EARTH_RM, 3);
  if (o2 > 0 && land > 0) h += tfbmFw(sc(q, 20000, 5), o2, EARTH_RM / 20000, res) * Math.min(o2, 1) * 50 * land * (1 - mount);
  // (the finest layer, 32 → 8 m: faded where a survey holds it — Sam's decision of 25 Nov 2026: it had put ±0.4 m back across the
  // levelled streets of Paris; the global data's ground unchanged)
  const o3 = layerOctF(200000, foot, EARTH_RM, 3);
  if (o3 > 0 && land > 0) h += tfbmFs(sc(q, 200000, 3), o3, EARTH_RM / 200000, res) * Math.min(o3, 1) * (3 + 8 * mount) * land;
  return h;
}

/** The global height map's texel at the equator [m] (8192 wide: the resolution earthDetail assumes). */
export const EARTH_MAP_RES = (EARTH_RM * 2 * Math.PI) / 8192;

/** Cubic B-spline weights for the texels −1 … +2 around a fraction t. */
const bspline4 = (t: number) => {
  const t2 = t * t,
    t3 = t2 * t;
  return [(1 - 3 * t + 3 * t2 - t3) / 6, (4 - 6 * t2 + 3 * t3) / 6, (1 + 3 * t + 3 * t2 - 3 * t3) / 6, t3 / 6];
};

/** A value as a half float holds it (the tracer's r16float height map: 1 m steps up to 2 048 m, 4 m to 8 192). */
export function toHalf(v: number): number {
  const a = Math.abs(v);
  if (a < 6.103515625e-5) return Math.round(v / 5.960464477539063e-8) * 5.960464477539063e-8;
  const e = Math.floor(Math.log2(a));
  const ulp = 2 ** (e - 10);
  return Math.round(v / ulp) * ulp;
}

/**
 * A height map's height [m] at a unit direction on its body's axes (whole metres per texel, W × H
 * equirectangular: u = 0.5 + longitude/360°, texel centres — as the tracer holds them: half floats) as
 * the tracer samples it near: a cubic B-spline over its texels, wrapping in longitude (trace.wgsl:
 * earthH0, demH0 — the same weights).
 */
export function mapHeightSampler(map: Int16Array, W: number, H: number) {
  return (q: V3): number => {
    const lon = Math.atan2(q[1], q[0]);
    const lat = Math.asin(Math.min(Math.max(q[2], -1), 1));
    const x = (0.5 + lon / (2 * Math.PI)) * W - 0.5;
    const y = (0.5 - lat / Math.PI) * H - 0.5;
    const x0 = Math.floor(x),
      y0 = Math.floor(y);
    const wx = bspline4(x - x0),
      wy = bspline4(y - y0);
    let v = 0;
    for (let j = 0; j < 4; j++) {
      const yy = Math.min(Math.max(y0 + j - 1, 0), H - 1);
      let row = 0;
      for (let i = 0; i < 4; i++) row += wx[i]! * toHalf(map[yy * W + ((((x0 + i - 1) % W) + W) % W)]!);
      v += wy[j]! * row;
    }
    return v;
  };
}

/**
 * The heights a terrain tile takes where its own will not load (offline, refused, timed out): the map's,
 * sampled as the ground had them (mapHeightSampler's B-spline, the sea floor at 0) — on a runway, graded
 * flat, the very ground the craft rolled on before the tile; elsewhere a ground as smooth as the map's
 * (the tracer's detail then the tile's own octaves: finer, no longer the map's — a change in the hills,
 * never a step). (Read at the map's nearest texel, they once made terraces — steps of metres a kilometre
 * apart: a landing's rollout at Edwards ran into one and broke its gear.)
 */
export function tileFallbackSampler(map: Int16Array, W: number, H: number) {
  const fromMap = mapHeightSampler(map, W, H);
  return (q: V3): number => Math.max(fromMap(q), 0);
}

/**
 * The Earth's height [m] at a unit direction on its axes, from its height map (whole metres per texel,
 * W × H equirectangular, the sea floor below 0 — as the tracer holds them: half floats) as the tracer
 * samples it near — a cubic B-spline over its texels, wrapping in longitude — under the terrain tiles
 * near the camera (tiles: earth-tiles.ts, their heights and what they leave to the map), and the detail
 * finer than them; the sea at 0 — all above the sea, then over the ellipsoid: raised by the geoid (geoid-grid.ts,
 * trace.wgsl earthHeightG), the sea's surface at N.
 */
export function earthHeightSampler(
  map: Int16Array,
  W: number,
  H: number,
  tiles?: (q: V3, foot: number) => { h: number; res: number; rem: number },
  /** where the ground is graded (runways: game/sites.ts runwayGrade) — flat, 0…1: the drawn detail taken off
   * there; level, 0…1: the relief brought to elev [m] */
  graded?: (q: V3) => { flat: number; level: number; elev: number; cut?: number; past?: number },
  /** whether the map has a place dry, whatever its height: a high tide does not flood it (sea/tide.ts standsAt) */
  dry: (q: V3) => boolean = () => false,
) {
  const texelA = (EARTH_RM * 2 * Math.PI) / W;
  const fromMap = mapHeightSampler(map, W, H);
  // (`bare`: the same ground without the procedural detail — the data's alone, the tiles' or the map's, graded —: what an approach is
  // judged on, a decision of Sam's of 16 Nov 2026 (PLAN-APPROCHES §9 q. 4): the detail is no data, it refused real airfields)
  const sample = (q: V3, foot: number, detail: boolean): number => {
    let h0: number, res: number;
    const t = tiles?.(q, foot);
    if (t && t.rem < 1) {
      h0 = t.h + (t.rem >= 1e-4 ? t.rem * fromMap(q) : 0);
      res = t.res + (t.rem >= 1e-4 ? t.rem * texelA : 0);
    } else {
      h0 = fromMap(q);
      res = texelA;
    }
    const g = graded?.(q);
    // (the detail taken off where the runways grade it — their airfields, and their approaches' funnels: runway-grade.ts cut)
    const cut = g ? (g.cut ?? g.flat) : 0;
    if (g && g.level > 0) h0 += (g.elev - h0) * levelOver(g, h0);
    return standsAt(h0 + (detail && cut < 1 ? (1 - cut) * earthDetail(q, h0, foot, res) : 0), res, seaTide(), () => dry(q)) + geoidAt(q);
  };
  return Object.assign((q: V3, foot = 0.05): number => sample(q, foot, true), {
    bare: (q: V3, foot = 0.05): number => sample(q, foot, false),
  });
}
