// Le Canigou vu de Marseille : la géométrie et la date, avec les fonctions du jeu (src/eclipse/earth-moon azAltAt, l'air
// stratifié de R2 — refraction-layered.ts —, le relèvement du sol de R4 — refraction-lift.ts liftOf). Aucune constante k
// choisie à la main : le relèvement vient du profil de réfractivité que le jeu dessine pour l'air donné.
// Les hauteurs des lieux sont MSL : la grille EGM2008 du jeu les convertit sur l'ellipsoïde avant chaque visée.
// Le profil du massif n'est pas lu ici : seul le sommet fait foi.
import { azAltAt } from "../../../src/eclipse/earth-moon";
import { WGS84_A, WGS84_F, geodeticNormal, geodeticToCart } from "../../../src/system/ellipsoid";
import { type AirState, airProfile, apparentElevation, profileFor } from "../../../src/system/refraction-layered";
import { liftOf } from "../../../src/system/refraction-lift";
import { geoidDeg } from "../../../src/system/geoid-grid";
import type { HeightMap } from "../../../src/system/heights-file";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";

// (lu d'un trait, sans `await` au niveau du module : sous `bun test --parallel`, le mode de la CI, un module qui attend est lu par
// son test avant d'être fini — « Cannot access 'GARDE' before initialization », main rouge le 28 déc. 2026, vert sans --parallel.
// Le même décodage que heights-file.ts loadHeights.)
const GEOID: HeightMap = (() => {
  const b = new Uint8Array(gunzipSync(readFileSync(new URL("../../../assets/earth/geoid-egm2008-15.bin", import.meta.url))));
  const [magic, W, H] = new Uint32Array(b.buffer, 0, 3) as unknown as [number, number, number];
  if (magic !== 0x31564c45) throw new Error("geoid : en-tête inattendu");
  const n = W * H;
  const map = new Int16Array(n);
  for (let y = 0; y < H; y++)
    for (let x = 0, o = y * W, v = 0; x < W; x++, o++) map[o] = v = v + (((b[16 + o]! | (b[16 + n + o]! << 8)) << 16) >> 16);
  return { map, W, H };
})();

const D = Math.PI / 180;
export interface Place {
  lat: number;
  lon: number;
  /** m au-dessus de la mer */
  h: number;
}
/** le pic du Canigou (IGN) */
export const CANIGOU: Place = { lat: 42.51889, lon: 2.45667, h: 2784.66 };
/** Notre-Dame-de-la-Garde, œil à 162 m MSL (hauteur d'observation de la référence IMCCE). */
export const GARDE: Place = { lat: 43.28398, lon: 5.37131, h: 162 };
/** le Pilon du Roy, massif de l'Étoile (670 m) */
export const ETOILE: Place = { lat: 43.3735, lon: 5.4306, h: 672 };
/** l'air standard que le jeu dessine sans météo réelle (renderer.airState) */
export const STD_AIR: AirState = { pMsl: 101325, tGround: 15, rh: 0.5 };
/** un soir de février après le mistral (renderer.airState de `weatherReal.air` : 8 °C, point de rosée −4 °C, 1 022 hPa) —
 *  un air plausible, pas une observation : sa table relève le sol comme le jeu le fait */
export const MISTRAL = { T: 8, Td: -4, qnh: 1022 };
export const MISTRAL_AIR: AirState = (() => {
  const mag = (t: number) => Math.exp((17.625 * t) / (243.04 + t));
  return { pMsl: MISTRAL.qnh * 100, tGround: MISTRAL.T, rh: Math.min(1, mag(MISTRAL.Td) / mag(MISTRAL.T)) };
})();

const ellipsoidHeight = (p: Place) => p.h + geoidDeg(p.lat, p.lon, GEOID);
const ecef = (p: Place) => geodeticToCart(WGS84_A, WGS84_F, p.lat * D, p.lon * D, ellipsoidHeight(p));
const sub = (a: number[], b: number[]) => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!] as [number, number, number];
const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const len = (a: number[]) => Math.sqrt(dot(a, a));

/** azimut [°], élévation géométrique [°] et distance oblique [m] d'un point vu d'un autre, sur l'ellipsoïde */
export function sight(eye: Place, p: Place) {
  const E = ecef(eye);
  const v = sub(ecef(p), E);
  const up = geodeticNormal(WGS84_A, WGS84_F, E);
  const north: [number, number, number] = [
    -Math.sin(eye.lat * D) * Math.cos(eye.lon * D),
    -Math.sin(eye.lat * D) * Math.sin(eye.lon * D),
    Math.cos(eye.lat * D),
  ];
  const east: [number, number, number] = [-Math.sin(eye.lon * D), Math.cos(eye.lon * D), 0];
  const d = len(v);
  return {
    az: (((Math.atan2(dot(v, east), dot(v, north)) / D) % 360) + 360) % 360,
    alt: Math.asin(dot(v, up) / d) / D,
    d,
  };
}

/** n − 1 du profil du jeu à h (linéaire entre ses couches de 10 m) */
function nOf(air: AirState) {
  const P = airProfile(air);
  const N = (h: number) => {
    const x = Math.max(h, 0) / 10;
    const i = Math.min(Math.floor(x), P.N.length - 2);
    return P.N[i]! + (P.N[i + 1]! - P.N[i]!) * (x - i);
  };
  return { P, N };
}

/**
 * Ce que l'œil voit : l'élévation apparente du sommet (géométrique + Λ/d, le relèvement de R4), celle de l'horizon de mer
 * le long de la même visée (le plus haut des points de mer relevés), la marge entre les deux, la hauteur cachée et le k effectif.
 */
export function canigouSeen(eye: Place = GARDE, air: AirState = STD_AIR, peak: Place = CANIGOU) {
  const { N } = nOf(air);
  const s = sight(eye, peak);
  const lift = liftOf(N, eye.h, peak.h, s.d);
  const appAlt = s.alt + Math.atan2(lift, s.d) / D;
  // (l'horizon de mer : les points à 0 m sous la visée, de 1 à 99 % du chemin, relevés comme le jeu les relève)
  let seaGeo = -90;
  let seaApp = -90;
  for (let i = 1; i < 400; i++) {
    const u = i / 400;
    const q = { lat: eye.lat + (peak.lat - eye.lat) * u, lon: eye.lon + (peak.lon - eye.lon) * u, h: 0 };
    const t = sight(eye, q);
    seaGeo = Math.max(seaGeo, t.alt);
    seaApp = Math.max(seaApp, t.alt + Math.atan2(liftOf(N, eye.h, 0, t.d), t.d) / D);
  }
  const k = (2 * 6371e3 * lift) / (s.d * s.d);
  return {
    az: s.az,
    distKm: s.d / 1000,
    geoAlt: s.alt,
    appAlt,
    liftM: lift,
    k,
    seaGeoAlt: seaGeo,
    seaAppAlt: seaApp,
    /** au-dessus de l'horizon de mer [′] : > 0 le sommet émerge */
    marginArcmin: (appAlt - seaApp) * 60,
    marginGeoArcmin: (s.alt - seaGeo) * 60,
    /** la hauteur du sommet au-dessus de l'horizon apparent, à sa distance [m] */
    aboveM: (appAlt - seaApp) * D * s.d,
  };
}

/** le Soleil apparent (géométrique de azAltAt, réfracté par l'air du jeu à la hauteur de l'œil) [°] */
export function sunSeen(eye: Place, ms: number, air: AirState = STD_AIR) {
  const g = azAltAt("sun", eye.lat * D, eye.lon * D, ellipsoidHeight(eye), ms);
  const app = apparentElevation(profileFor(air), g.alt * D, eye.h);
  return { az: g.az, alt: g.alt, appAlt: app === null ? g.alt : app / D };
}

/** The Sun's true altitude [°] whose refracted centre stands at an apparent altitude [°], seen from h [m]: one bisection. */
export function trueAltFor(appAlt: number, h: number, air: AirState = STD_AIR): number {
  const key = `${appAlt}|${h}|${air.pMsl}|${air.tGround}|${air.rh}`;
  const hit = trueAltMemo.get(key);
  if (hit !== undefined) return hit;
  const P = profileFor(air);
  let lo = appAlt - 1.5;
  let hi = appAlt;
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2;
    const a = apparentElevation(P, m * D, h);
    if ((a === null ? m : a / D) > appAlt) hi = m;
    else lo = m;
  }
  trueAltMemo.set(key, (lo + hi) / 2);
  return (lo + hi) / 2;
}
const trueAltMemo = new Map<string, number>();

/**
 * Le passage du Soleil derrière le sommet un jour donné : l'instant où son centre apparent descend à l'élévation apparente du
 * sommet, et l'écart d'azimut à cet instant (> 0 : le Soleil se couche au nord du sommet). null si le Soleil ne descend pas là.
 * `offsetDeg` : le centre à autant de degrés au-dessus du sommet (une image avant l'alignement).
 */
export function crossingOn(
  dayUtc: string,
  eye: Place = GARDE,
  air: AirState = STD_AIR,
  peak: Place = CANIGOU,
  target: { az: number; appAlt: number } = canigouSeen(eye, air, peak),
  offsetDeg = 0,
) {
  let lo = Date.parse(`${dayUtc}T13:00:00Z`);
  let hi = Date.parse(`${dayUtc}T20:30:00Z`);
  // (the refraction solved once for the target's altitude: the day's search purely geometric, exact for the same air)
  const g = trueAltFor(target.appAlt + offsetDeg, eye.h, air);
  const f = (ms: number) => azAltAt("sun", eye.lat * D, eye.lon * D, ellipsoidHeight(eye), ms).alt - g;
  if (!(f(lo) > 0 && f(hi) < 0)) return null;
  for (let i = 0; i < 50 && hi - lo > 200; i++) {
    const m = (lo + hi) / 2;
    if (f(m) > 0) lo = m;
    else hi = m;
  }
  const ms = Math.round((lo + hi) / 2);
  const sun = sunSeen(eye, ms, air);
  return { ms, iso: new Date(ms).toISOString(), sunAz: sun.az, sunAppAlt: sun.appAlt, dAz: sun.az - target.az };
}

/** Les deux couchers quotidiens les mieux centrés : changement de signe d'azimut, puis choix du jour le plus proche.
 * Les heures dépendent du profil d'air du jeu ; ce n'est ni une prévision météo ni une éphéméride indépendante. */
export function alignments(year: number, eye: Place = GARDE, air: AirState = STD_AIR, peak: Place = CANIGOU) {
  const out: { date: string; iso: string; ms: number; dAz: number; dAzPerDay: number }[] = [];
  const target = canigouSeen(eye, air, peak);
  let prev: { day: string; c: NonNullable<ReturnType<typeof crossingOn>> } | null = null;
  for (let t = Date.UTC(year, 0, 1); t < Date.UTC(year + 1, 0, 1); t += 86400e3) {
    const day = new Date(t).toISOString().slice(0, 10);
    const c = crossingOn(day, eye, air, peak, target);
    if (c && prev && Math.sign(c.dAz) !== Math.sign(prev.c.dAz)) {
      const best = Math.abs(prev.c.dAz) < Math.abs(c.dAz) ? prev : { day, c };
      out.push({ date: best.day, iso: best.c.iso, ms: best.c.ms, dAz: best.c.dAz, dAzPerDay: c.dAz - prev.c.dAz });
    }
    if (c) prev = { day, c };
  }
  return out;
}
