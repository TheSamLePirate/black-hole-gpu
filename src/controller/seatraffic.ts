// The CameraController — the real ships on the sea (docs/PLAN-AVIATION-AAA.md, T3; traffic/feed.ts their AIS
// reports): each drawn as the aircraft are (controller/traffic.ts), the setting's delay behind the real time, on its
// way rebuilt from its reports (game/flightpath.ts: its speed and course over the ground smoothed, integrated); its
// bow on its true heading (between its reports'), else on its course; moored or at anchor, where it lies. Its mesh
// and size by its AIS type and dimensions (game/shiptypes.ts), rolling, pitching and heaving in the sea; its
// navigation lights at night (masthead, sidelights, stern), its label (name · kind · speed), on the radar as a
// surface contact (neutral), and its wake (the sea's shader: renderer.seaWakes).
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import type { ShipTypeId } from "../ship";
import { type FlightKnot, type FlightPath, fitFlight, flightAt } from "../game/flightpath";
import type { RadarObject } from "../game/radar";
import { t } from "../i18n";
import { chopMotion, meshAt, rideWaves, SHIP_MESH, shipLights, shipMotion, shipRcs, shipSize } from "../game/shiptypes";
import { azAltAt } from "../eclipse/earth-moon";
import { J2000_MS } from "../system/timescale";
import { daysOf } from "../system/solar";
import { earthView } from "./netcraft";
import { enuAt, FIT_MS, FitBudget, nearest, placeOf, R_EQ, radii, wrap } from "./traffic";
import { geodeticToCart, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { frameNow } from "../frameclock";
import type { TrafficMark } from "./traffic";
import type { Ship } from "../traffic/feed";
import type { Vec3 } from "../math/vec3";
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { isDroneCraft } from "../vessels";
import { seaTide } from "../sea/tide";
import { geoidDeg } from "../system/geoid-grid";
import { bodyFixedOf, groundRelief, reliefKnown, seaDepthAt, seaWaveAt } from "../system/our-surface";
import { isMoored, MOOR_CELL, moorCell, moored, type Mooring, moorShare } from "../game/moorings";
import { seaGen, simShips } from "../game/seasim";

declare module "../controls" {
  interface CameraController {
    seaNow: typeof seaNow;
    seaShips: typeof seaShips;
    seaOverlay: typeof seaOverlay;
    seaWakes: typeof seaWakes;
    seaStep: typeof seaStep;
    /** the sea's significant wave height about us [m] (M1: the marine forecast's; else the wind's) */
    seaHs?: number;
    /** of it, the wind's own waves [m] */
    seaChop?: number;
    /** where those go [rad, clockwise from the north] */
    seaChopTo?: number;
    /** the Earth's relief as it is in: another number, other heights */
    reliefStamp?: number;
  }
}

const D = Math.PI / 180;
/** a ship's kind (game/shiptypes.ts, game/seasim.ts) as its label says it */
const KIND_WORDS: Record<string, () => string> = {
  cargo: () => t("cargo ship"),
  tanker: () => t("tanker"),
  passenger: () => t("passenger ship"),
  ferry: () => t("ferry"),
  fishing: () => t("fishing boat"),
  sailing: () => t("sailing boat"),
  pleasure: () => t("pleasure craft"),
  tug: () => t("tug"),
  pilot: () => t("pilot boat"),
  SAR: () => t("rescue boat"),
  military: () => t("warship"),
  HSC: () => t("fast ferry"),
  vessel: () => t("ship"),
};

/** A ship now: who it is, its mesh and size, its place, velocity and axes (fixed to the Earth). */
export interface SeaCraft {
  id: string;
  mmsi: number;
  name: string;
  kind: string;
  dest: string;
  mesh: ShipTypeId;
  len: number;
  beam: number;
  p: number[];
  v: number[];
  fwd: number[];
  up: number[];
  right: number[];
  /** its speed over the ground [m/s]; its report's age [s] */
  sog: number;
  age: number;
}

/** two reports this far apart at most [s] on one way; its reports of the last this many [s]; slower than this
 *  [m/s]: lying still */
const GAP_MAX = 400;
const WINDOW = 900;
const STILL = 0.25;

/** Each ship's way through its reports about `td` (refitted when they change: a report in or out), in the lat/lon
 *  of one scaled to metres. */
const ways = new Map<number, { key: string; F: FlightPath; lat: number; lon: number }>();
/** the frame's share for fitting the ships' ways (controller/traffic.ts FitBudget: the aircraft's has its own) */
const fitBudget = new FitBudget(FIT_MS);
function wayOf(hist: readonly Ship[], td: number) {
  const n = hist.length;
  if (n < 2) return null;
  // (its reports from a few minutes before the moment drawn to a few after, none further apart than GAP_MAX)
  let a = 0;
  while (a < n - 1 && hist[a]!.t < td - 0.6 * WINDOW) a++;
  let b = a;
  while (b < n - 1 && b - a < 59 && hist[b + 1]!.t <= td + 0.4 * WINDOW && hist[b + 1]!.t - hist[b]!.t <= GAP_MAX) b++;
  if (b - a < 1) return null;
  const pts = hist.slice(a, b + 1);
  const last = pts.at(-1)!;
  const key = `${pts.length}:${pts[0]!.t}:${last.t}`;
  const W0 = ways.get(last.mmsi);
  if (W0?.key === key) return W0;
  // (the frame's fitting spent — controller/traffic.ts FitBudget —: its way as it was, the rest next frame)
  if (!fitBudget.take()) return W0 ?? null;
  const o = pts[pts.length >> 1]!;
  const c0 = R_EQ * Math.cos(o.lat * D);
  const knots: FlightKnot[] = pts.map((q) => {
    const r = radii(q.lat);
    return {
      t: q.t,
      x: [wrap((q.lon - o.lon) * D) * c0, (q.lat - o.lat) * D * R_EQ, 0],
      gs: q.sog,
      trk: q.cog * D,
      vs: 0,
      ke: c0 / (r.N * Math.cos(q.lat * D)),
      kn: R_EQ / r.M,
    };
  });
  // (a ship's way changes slowly: its course and speed smoothed more than an aircraft's, its places' noise more)
  const W = { key, F: fitFlight(knots, { sPsi: 0.02, lPsi: 3e5, sV: 0.3, lV: 2e3, sX: 20 }), lat: o.lat, lon: o.lon };
  ways.set(last.mmsi, W);
  return W;
}

/** Its heading at `t` [rad]: between its two reports' true headings (the shorter way), else its course. */
function headingAt(hist: readonly Ship[], t: number, course: number): number {
  let i = hist.length - 1;
  while (i > 0 && hist[i]!.t > t) i--;
  const a = hist[i]!,
    b = hist[Math.min(i + 1, hist.length - 1)]!;
  if (a.hdg === null || b.hdg === null) {
    // (its heading unknown: its course — or, the drift its last report showed, kept)
    const q = a.hdg !== null ? a : b.hdg !== null ? b : null;
    return q ? course + wrap((q.hdg! - q.cog) * D) * (q.sog > 1 ? 1 : 0) : course;
  }
  const f = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
  return a.hdg * D + wrap((b.hdg - a.hdg) * D) * f;
}

/**
 * A ship placed: at (lat, lon) carried `e`, `n` metres east and north, its velocity (east, north) [m/s], its heading [rad]; its
 * size; rolling, pitching and heaving in the sea (hs) — afloat at the geoid —; its axes and velocity fixed to the Earth.
 */
function craftAt(
  q: { id: string; mmsi: number; name: string; dest: string; age: number },
  Z: ReturnType<typeof shipSize>,
  lat: number,
  lon: number,
  e: number,
  n: number,
  ve: number,
  vn: number,
  head: number,
  hs: number,
  td: number,
  far = false,
): SeaCraft {
  const sog = Math.hypot(ve, vn);
  const la = lat + n / (D * R_EQ),
    lo = lon + e / (D * R_EQ * Math.cos(lat * D));
  // (on the waves that are drawn, where they are; else as a ship of its size goes in such a sea)
  // (`far`: a small boat whose lean on each wave is not seen — the water's height under its middle alone, a tenth of the work)
  const mid = far ? seaWaveAt("earth", la * D, lo * D) : null;
  const drawn = far
    ? mid === null
      ? null
      : { pitch: 0, roll: 0, level: mid }
    : rideWaves((y, x) => seaWaveAt("earth", y, x), la * D, lo * D, head, Z.len, Z.beam);
  const w = drawn ? chopMotion(Z.len, Z.beam, chopNow, td, q.mmsi) : shipMotion(Z.len, Z.beam, hs, td, q.mmsi);
  const m = {
    pitch: (drawn?.pitch ?? 0) + w.pitch,
    roll: (drawn?.roll ?? 0) + w.roll,
    heave: w.heave,
    level: drawn?.level ?? seaTide(),
  };
  // (afloat: the sea's surface at the geoid)
  const P = placeOf(lat, lon, e, n, m.heave + m.level + geoidDeg(lat, lon));
  const L = enuAt(la, lo);
  const h = [0, 1, 2].map((i) => L.E[i]! * Math.sin(head) + L.N[i]! * Math.cos(head));
  const r0 = [0, 1, 2].map((i) => L.E[i]! * Math.cos(head) - L.N[i]! * Math.sin(head));
  // (its pitch — its bow up + — about its beam, then its roll — to starboard + — about its length)
  const cp = Math.cos(m.pitch),
    sp = Math.sin(m.pitch);
  const fwd1 = [0, 1, 2].map((i) => h[i]! * cp + L.U[i]! * sp);
  const up1 = [0, 1, 2].map((i) => L.U[i]! * cp - h[i]! * sp);
  const cr = Math.cos(m.roll),
    sr = Math.sin(m.roll);
  const right = [0, 1, 2].map((i) => r0[i]! * cr - up1[i]! * sr);
  const up = [0, 1, 2].map((i) => up1[i]! * cr + r0[i]! * sr);
  return {
    id: q.id,
    mmsi: q.mmsi,
    name: q.name,
    kind: Z.kind,
    dest: q.dest,
    mesh: meshAt(Z.mesh, sog),
    len: Z.len,
    beam: Z.beam,
    p: P,
    v: [0, 1, 2].map((i) => L.E[i]! * ve + L.N[i]! * vn),
    fwd: fwd1,
    up,
    right,
    sog,
    age: q.age,
  };
}

/** the wind's own waves this frame [m]: under what the drawn swell carries */
let chopNow = 0;
let cache: { at: number; list: SeaCraft[]; of: unknown; gen: number; where: string } = { at: -1, list: [], of: null, gen: -1, where: "" };
/** The ships now (the setting's delay behind the real time): each one's place, velocity, axes — the AIS's, and where it sees
 *  none within 40 km the sea's own life (game/seasim.ts). Cached a frame. */
function seaNow(this: CameraController): SeaCraft[] {
  const F = this.traffic;
  const now = this.trafficClock ? this.trafficClock() : (this.trafficT ?? Date.now() / 1000);
  // (kept a frame — the clock still, frozen: kept while the sea's floor and the place, to 0.01°, are the same)
  // (about the traffic's focus — the flown craft, else the view's eye: the free camera with no craft too — traffic/focus.ts;
  // a test's controller, none set: its own place)
  const g0 = this.trafficAt ?? this.geoNow();
  const where = g0 ? `${g0.lat.toFixed(2)},${g0.lon.toFixed(2)}` : "";
  if (cache.at === now && cache.of === F && cache.gen === seaGen() && cache.where === where) return cache.list;
  const td = now - Math.max(0, this.s.trafficDelay ?? 0);
  const hs = this.seaHs ?? 1;
  chopNow = this.seaChop ?? 0;
  fitBudget.start();
  const out: SeaCraft[] = [];
  for (const T of F?.ships.values() ?? []) {
    const s = T.s;
    if (!Number.isFinite(s.lat) || !T.hist.length) continue;
    // (sunk in a fight — controller/fightproxy.ts)
    if (this.seaTaken?.has(String(s.mmsi))) continue;
    const Z = shipSize(s.type, s.len, s.beam);
    const recent = T.hist.slice(-4);
    const still = recent.every((q) => q.sog < STILL);
    let lat: number, lon: number, e: number, n: number, ve: number, vn: number, course: number;
    const W = still ? null : wayOf(T.hist, td);
    const f = W ? flightAt(W.F, td) : null;
    if (W && f) {
      lat = W.lat;
      lon = W.lon;
      e = f.x[0]!;
      n = f.x[1]!;
      const la = lat + n / (D * R_EQ);
      const r = radii(la);
      ve = (f.v[0]! * r.N * Math.cos(la * D)) / (R_EQ * Math.cos(lat * D));
      vn = (f.v[1]! * r.M) / R_EQ;
      course = f.trk;
    } else {
      // (lying still: where its last reports put it; else carried on — or back — from the report nearest)
      const q = still ? recent.at(-1)! : T.hist.reduce((x, y) => (Math.abs(y.t - td) < Math.abs(x.t - td) ? y : x));
      const dt = still ? 0 : Math.max(-GAP_MAX, Math.min(120, td - q.t));
      lat = q.lat;
      lon = q.lon;
      course = q.cog * D;
      const sog = still ? 0 : q.sog;
      ve = sog * Math.sin(course);
      vn = sog * Math.cos(course);
      e = ve * dt;
      n = vn * dt;
    }
    const sog = Math.hypot(ve, vn);
    const head = still ? (s.hdg ?? s.cog) * D : headingAt(T.hist, td, sog > 0.5 ? Math.atan2(ve, vn) : course);
    out.push(
      craftAt({ id: String(s.mmsi), mmsi: s.mmsi, name: s.name, dest: s.dest, age: now - s.t }, Z, lat, lon, e, n, ve, vn, head, hs, td),
    );
  }
  if (F && ways.size > 2 * F.ships.size + 50) for (const k of ways.keys()) if (!F.ships.has(k)) ways.delete(k);
  // (the sea's own life — game/seasim.ts —: where the AIS has no ship within 40 km of the focus, a made-up traffic, the same
  // for all)
  const g = this.s.seaLife !== false ? g0 : null;
  if (g && g.alt < 20_000) {
    // (the distance in the Earth's axes from the focus's place on the WGS84 ellipsoid — once —: before 24 Nov 2026 each
    // ship's latitude was read as its geocentric one, up to 0.19° — 21 km — off the geodetic)
    const o = geodeticToCart(WGS84_A, WGS84_F, g.lat * D, g.lon * D, 0);
    const near = out.some((c) => (c.p[0]! - o[0]) ** 2 + (c.p[1]! - o[1]) ** 2 + (c.p[2]! - o[2]) ** 2 < 40_000 ** 2);
    if (!near)
      for (const q of simShips(g.lat, g.lon, td, 30_000)) {
        if (this.seaTaken?.has(String(q.mmsi))) continue;
        // (none on land: its lanes were checked against the oceans' mask — ~8 km a pixel —, the ground there may stand over the sea
        // — a lagoon's shore, a reclaimed flat: 25 Nov 2026, a fishing boat on the US 101 by Brisbane Lagoon, the camera following
        // it under the hill. The world's ground at its place, over the sea: over SIM_SHIP_LAND_M, not drawn)
        if (simShipOnLand(q.lat, q.lon)) continue;
        const Z = shipSize(q.type, q.len, q.beam);
        const c = q.cog * D;
        out.push(
          craftAt(
            { id: String(q.mmsi), mmsi: q.mmsi, name: q.name, dest: "", age: 0 },
            Z,
            q.lat,
            q.lon,
            0,
            0,
            q.sog * Math.sin(c),
            q.sog * Math.cos(c),
            q.hdg * D,
            hs,
            td,
          ),
        );
      }
  }
  // (the boats at anchor off the beaches and in the coves: none of them tells the AIS where it is, so they are there beside the real ships)
  if (g && g.alt < 3000)
    for (const q of mooredAbout(
      g.lat,
      g.lon,
      td,
      dayOfYear(J2000_MS + daysOf(this.nowTime()) * 86400e3),
      hs,
      (this.seaChopTo ?? 0) + Math.PI,
      this.reliefStamp ?? 0,
    )) {
      if (this.seaTaken?.has(String(q.mmsi))) continue;
      const Z = shipSize(q.type, q.len, q.beam);
      const far = Math.hypot(q.lat - g.lat, (q.lon - g.lon) * Math.cos(g.lat * D)) * 111_195 > MOOR_LEANS;
      out.push(
        craftAt({ id: String(q.mmsi), mmsi: q.mmsi, name: "", dest: "", age: 0 }, Z, q.lat, q.lon, 0, 0, 0, 0, q.hdg * D, hs, td, far),
      );
    }
  cache = { at: now, list: out, of: F, gen: seaGen(), where };
  return out;
}

/** the cells of boats at anchor as they are known; when each was asked last [ms], again later while its water is still coming in */
const moors = new Map<string, { list: Mooring[]; whole: boolean; stamp: number }>();
const asked = new Map<string, number>();
/** so far about the view [°, cells each way], so many at most */
const MOOR_REACH = 2;
const MOOR_MOST = 40;
/** within this of the eye a boat leans on each wave [m] */
const MOOR_LEANS = 250;
/** A place's depth as an anchor finds it [m]: the land's height under 0; "sea": water, its chart not in yet; null: its relief neither. */
function depthOf(lat: number, lon: number): number | "sea" | null {
  if (!reliefKnown("earth")) return null;
  const h = groundRelief("earth", bodyFixedOf("earth", lat, lon, 0)) - geoidDeg(lat, lon) - seaTide();
  if (h > 0.4) return -h;
  const d = seaDepthAt(lat * D, lon * D);
  return d === null ? "sea" : d <= 0 ? -0.1 : d + seaTide();
}
/** the day of the scene's year: the season is the player's date, not the traffic's clock */
const dayOfYear = (ms: number) => (((ms / 86400e3) % 365.25) + 365.25) % 365.25;
/** The boats at anchor about a place [°] at a time [s], that day of the year, in such a sea, the wind coming from `from` [rad]. */
function mooredAbout(lat: number, lon: number, t: number, day: number, hs: number, from: number, stamp: number) {
  const share = moorShare(lat, day, hs);
  if (share <= 0) return [];
  const iy = Math.floor(lat / MOOR_CELL),
    ix = Math.floor(lon / MOOR_CELL);
  const now = frameNow();
  let made = false;
  const list: Mooring[] = [];
  for (let j = -MOOR_REACH; j <= MOOR_REACH; j++)
    for (let i = -MOOR_REACH; i <= MOOR_REACH; i++) {
      const key = `${iy + j}:${ix + i}`;
      let c = moors.get(key);
      // (one a frame; one whose water is still coming in, asked again a second later)
      // (read on a coarse relief, a cove is land: again once the ground has changed)
      if (!(c?.whole && c.stamp === stamp) && !made && now - (asked.get(key) ?? -1e9) > 1500) {
        made = true;
        asked.set(key, now);
        moors.set(key, (c = { ...moorCell(iy + j, ix + i, depthOf), stamp }));
      }
      if (c) list.push(...c.list.filter((q) => q.rank < share));
    }
  if (moors.size > 600) moors.clear();
  if (asked.size > 600) asked.clear();
  const far = (q: Mooring) => (q.lat - lat) ** 2 + ((q.lon - lon) * Math.cos(lat * D)) ** 2;
  return list
    .sort((a, b) => far(a) - far(b))
    .slice(0, MOOR_MOST)
    .map((q) => moored(q, from, t));
}

/** a made-up ship's ground over the sea above which it is on land, not drawn [m] */
export const SIM_SHIP_LAND_M = 2;
/** Whether the world's ground at a geodetic place [°] stands over the sea there by more than SIM_SHIP_LAND_M (its relief — the
 *  contact ground near, the map's far —, over the WGS84 figure, less the geoid); never without the relief set. */
export function simShipOnLand(lat: number, lon: number): boolean {
  if (!reliefKnown("earth")) return false;
  const h = groundRelief("earth", bodyFixedOf("earth", lat, lon, 0));
  return h - geoidDeg(lat, lon) - seaTide() > SIM_SHIP_LAND_M;
}

/** A frame of the sea's traffic: its radar source (surface contacts, neutral, their AIS answering). */
function seaStep(this: CameraController) {
  if (!this.traffic?.ships.size && !this.seaNow().length) {
    this.radarSources.delete("ais");
    return;
  }
  if (this.radarSources.has("ais")) return;
  const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  // (the boats at anchor left out: small, they say nothing to the AIS, and forty of them in a bay would hide the ships)
  this.radarSources.set("ais", (fix) =>
    this.seaNow()
      .filter((c) => !isMoored(c.mmsi))
      .map(
        (c): RadarObject => ({
          id: `ais:${c.id}`,
          r: fix.toLocal(c.p as [number, number, number]),
          v: [dot(c.v, fix.E), dot(c.v, fix.N), dot(c.v, fix.U)],
          rcs: shipRcs(c.len),
          kind: "sea",
          iff: "neutral",
          name: c.name || c.id,
          squawk: true,
        }),
      ),
  );
}

/** The ships for the renderer: the nearest twelve within 20 km of the view (`view`: its controller — a spectator's, else
 *  this one; the free camera with no craft too) — their place and axes on the view's camera's, from its place, the axes
 *  scaled to their length and beam; hidden under the sea's surface and behind what the image holds nearer. */
function seaShips(
  this: CameraController,
  view: CameraController = this,
): { id: ShipTypeId; rel: Vec3; axes: [Vec3, Vec3, Vec3]; hidden: boolean; far: boolean; mirror: boolean; cast: boolean }[] {
  const list = this.seaNow();
  if (!list.length) return [];
  const E = earthView(view);
  if (!E) return [];
  const cam = (b: readonly number[]) => E.toCam(E.toHome(b as Vec3));
  const n = (v: Vec3, k: number): Vec3 => {
    const l = Math.hypot(...v) || 1;
    return [(v[0] / l) * k, (v[1] / l) * k, (v[2] / l) * k];
  };
  // (the nearest twelve — the craft's pass draws forty: the fight's, the traffic's, the carriers' with them —, and ten of the boats at anchor)
  const shown = [
    ...nearest(
      list.filter((c) => !isMoored(c.mmsi)),
      E.p0,
      20_000,
      12,
    ),
    ...nearest(
      list.filter((c) => isMoored(c.mmsi)),
      E.p0,
      2500,
      10,
    ),
  ];
  return shown.map((c) => {
    const M = SHIP_MESH[c.mesh];
    const kz = c.len / M.len,
      kx = c.beam / M.beam;
    return {
      id: c.mesh,
      rel: cam([c.p[0]! - E.p0[0], c.p[1]! - E.p0[1], c.p[2]! - E.p0[2]]),
      axes: [n(cam([-c.right[0]!, -c.right[1]!, -c.right[2]!]), kx), n(cam(c.up), Math.sqrt(kx * kz)), n(cam(c.fwd), kz)] as [
        Vec3,
        Vec3,
        Vec3,
      ],
      hidden: false,
      far: true,
      mirror: true,
      // (its shadow on the sea when the view looks at it — ship-casters.ts: within 4 km)
      cast: true,
    };
  });
}

/** The ships' wakes for the sea's shader (renderer.seaWakes): the nearest eight under way within 15 km of the view
 *  (`view`: as seaShips') — their place fixed to the Earth [m], their heading, speed [m/s], length and beam [m]. */
function seaWakes(this: CameraController, view: CameraController = this): { p: Vec3; fwd: Vec3; U: number; len: number; beam: number }[] {
  const list = this.seaNow();
  if (!list.length) return [];
  const E = earthView(view);
  if (!E) return [];
  return nearest(
    list.filter((c) => c.sog > 0.8),
    E.p0,
    15_000,
    8,
  ).map((c) => {
    // (its heading on the sea: its bow's way, level)
    const up = unit(c.p);
    const f = c.fwd.map((x, i) => x - up[i]! * (c.fwd[0]! * up[0]! + c.fwd[1]! * up[1]! + c.fwd[2]! * up[2]!));
    return { p: c.p as Vec3, fwd: unit(f) as Vec3, U: c.sog, len: c.len, beam: c.beam };
  });
}
/** Does a craft low over the sea press on it: a rotor or lift jets by the share of its weight they hold, a wing once it flies [m/s]. */
export const marksSea = (c: { drone: boolean; rotor: boolean; share: number; gs: number }) =>
  !c.drone && (c.share >= 0.02 || (!c.rotor && c.gs >= 20));
/**
 * The flown craft's own mark on the sea (renderer.seaWakes' first; trace.wgsl seaWake: its downwash, its trail, its spray):
 * its place fixed to the Earth [m] (the eye's — the shader takes the craft's own where it is drawn), its course and speed over the ground (geoNow's track and ground speed), its span as the
 * beam, and — a negative length, the marker of a craft — how much of its weight its jets hold up straight down (−1 − share:
 * an F-35B converted to STOVL, its lift fan and nozzle turned down on the water — controller/stovl.ts: the conversion times
 * the nozzle's swivel —; a helicopter's rotor all of it, 2 more to say it is one (−3 − share); any other craft none: its engines push aft). None when it is not low
 * over the Earth, nor when nothing of it presses on the water: a rotor unloaded (its floats carry it), a wing slower than it flies
 * (parked on a deck), a drone's few hundred grams.
 */
export function ourWake(c: CameraController): { p: Vec3; fwd: Vec3; U: number; len: number; beam: number }[] {
  const g = c.geoNow();
  if (!g || g.alt > 150) return [];
  const E = earthView(c);
  if (!E) return [];
  const p = E.p0 as number[];
  const up = unit(p);
  const east = unit([-up[1]!, up[0]!, 0]);
  const north = [up[1]! * east[2]! - up[2]! * east[1]!, up[2]! * east[0]! - up[0]! * east[2]!, up[0]! * east[1]! - up[1]! * east[0]!];
  const fwd = [0, 1, 2].map((k) => east[k]! * Math.sin(g.track) + north[k]! * Math.cos(g.track)) as Vec3;
  const S = fleet.active === "f35" ? c.stovl : null;
  const F = c.flownHeli();
  const hover = F
    ? Math.min((F.out?.thrust ?? 0) / (F.mass * 9.81), 1)
    : S?.on
      ? Math.min(Math.max(S.conv * Math.max(S.swivel, S.clutch), 0), 1)
      : 0;
  if (!marksSea({ drone: isDroneCraft(fleet.active), rotor: !!F, share: hover, gs: g.gs })) return [];
  // (its span: the downwash's and the trail's width — the A320's 35.8 m, the F-35's 10.7, the H145's rotor)
  return [{ p: [...p] as Vec3, fwd, U: g.gs, len: (F ? -3 : -1) - hover, beam: fleet.active === "a320" ? 35.8 : F ? 10.8 : 10.7 }];
}
const unit = (a: readonly number[]) => {
  const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};

/**
 * The ships' labels within 30 km of the view (the nearest 16: name · kind · speed in the units chosen) and, the Sun down
 * where the view is, their navigation lights. `view`: the view's controller (a spectator's, else this one — the free
 * camera with no craft too).
 */
function seaOverlay(this: CameraController, fmtSpd: (ms: number) => string, view: CameraController = this): TrafficMark[] {
  const list = this.seaNow();
  if (!list.length) return [];
  const E = earthView(view);
  if (!E) return [];
  const cam = (b: readonly number[]) => E.toCam(E.toHome(b as Vec3));
  // (night: the Sun under the horizon where the view is)
  const g = view.geoNow();
  const ms = J2000_MS + daysOf(this.nowTime()) * 86400e3;
  const night = g ? azAltAt("sun", g.lat * D, g.lon * D, 0, ms).alt < -1 : false;
  const colours = { white: "rgba(255, 250, 235, 1)", red: "rgba(255, 50, 40, 1)", green: "rgba(60, 255, 120, 1)" };
  const out: TrafficMark[] = [];
  // (the boats at anchor: no label, their one white light at night)
  const marked = [
    ...nearest(
      list.filter((c) => !isMoored(c.mmsi)),
      E.p0,
      30_000,
      16,
    ),
    ...(night
      ? nearest(
          list.filter((c) => isMoored(c.mmsi)),
          E.p0,
          2500,
          10,
        )
      : []),
  ];
  for (const c of marked) {
    const rel = cam([c.p[0]! - E.p0[0], c.p[1]! - E.p0[1], c.p[2]! - E.p0[2]]);
    const dist = Math.hypot(...rel);
    const at = (x: number, y: number, z: number): Vec3 =>
      cam([0, 1, 2].map((k) => c.p[k]! - E.p0[k]! - c.right[k]! * x + c.up[k]! * y + c.fwd[k]! * z));
    const lights = night
      ? (isMoored(c.mmsi) ? shipLights(c.mesh, c.len, c.beam).slice(-1) : shipLights(c.mesh, c.len, c.beam)).map((l) => ({
          at: at(l.at[0], l.at[1], l.at[2]),
          colour: colours[l.colour],
          on: true,
          size: l.size,
        }))
      : [];
    const label = isMoored(c.mmsi)
      ? ""
      : [c.name || `MMSI ${c.mmsi}`, (KIND_WORDS[c.kind] ?? (() => c.kind))(), c.sog > 0.3 ? fmtSpd(c.sog) : null]
          .filter(Boolean)
          .join(" · ");
    out.push({ id: `ais:${c.id}`, at: rel, dist, label, lights, r: c.len / 2 });
  }
  return out;
}

export function installSeaTraffic(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { seaNow, seaShips, seaOverlay, seaWakes, seaStep });
}
