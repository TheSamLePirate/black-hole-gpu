// Built only into the simulator: the crew receives small display snapshots, never a physics engine.
import { jsysState } from "../controller/jsys-acts";
import { fcuState } from "../controller/fcu-acts";
import type { CameraController } from "../controls";
import type { InstrumentDrone, InstrumentSnapshot } from "../net/instruments";
import type { DroneOsdState } from "./drone-osd";
import type { RangerStatus } from "../game/status";
import type { Info } from "./flighthud";
import { crewSpace } from "./crew-space";
import { crewAlerts } from "./crew-alerts";
import { guideOf } from "./crew-guide";
import { heliInstrument } from "./crew-heli";
import { droneExtra, footSnapshot } from "./crew-local";
import { exerciseNow } from "./crew-school";
import { a320Pedestal } from "./crew-a320";
import { shuttleInstrument } from "./crew-shuttle";
import { shownSpeed } from "./hud/model";
import { C_MPS, M_METRES, M_SECONDS } from "../units";
import { cartToGeodetic, flatteningOf } from "../system/ellipsoid";
import { toBodyFixed } from "../system/our-surface";
import { solarBody, solarState } from "../system/solar";
import { fuelPlan } from "../game/flightplan";
import type { Family } from "../net/crewcmd";
import { fleet } from "../fleet";
import { sayResolved } from "../controller/approach";
import { unitsFor } from "./unitsys";
import { isAircraft, isDroneCraft, isHeli, isLocalFlyer, isSpacecraft, VESSELS, type VesselId } from "../vessels";
import { cruiseBurn } from "../f35/cruise";
import { CARRIER } from "../game/carrier";
import { enuAt } from "../controller/traffic";
import { TANKER } from "../controller/jetmodes";
import { isGround, MISSILES } from "../game/combat";
import { WGS84_A, WGS84_F, wgs84Direct, wgs84Inverse, wgs84Offset } from "../system/ellipsoid";
import { type PicBlock, PicEncoder } from "../net/picture";
import { obc } from "../obc/runtime";
import { scopeRange } from "./hud/symbology";

/** The tactical picture's encoder for the crew (PLAN-RADAR-AAA RD5): its numbers and its turns kept across the blocks. */
const picEncoder = new PicEncoder();
/** A crew came: the dictionary and every track's history sent again over the next blocks. */
export function picCatchUp(c: CameraController) {
  picEncoder.catchUp((c.picture?.tracks ?? []).map((T) => T.id));
}
/** The pilot's picture as the crew's block (RD5): Earth's air only (the picture's own reach). */
function picOf(c: CameraController, g: { lat: number; lon: number } | null): PicBlock | null {
  const P = c.picture;
  if (!P || !g) return null;
  return picEncoder.encode(P.tracks, {
    lat: g.lat,
    lon: g.lon,
    mode: P.mode,
    beam: P.beam,
    range: scopeRange.m,
    t: c.radarT,
    trailT: c.trailT,
  });
}

const D = Math.PI / 180;

/**
 * The crew's families open now (net/crewcmd.ts): the flight plan over the Earth; the configuration on a craft that
 * flies; an aircraft's autopilot, a spacecraft's computer, a helicopter's, a drone's; the weapons in the F-35.
 */
/** the point under the Sun on the body's own axes [°] (a direction: the globe's light, not a place on its figure) */
function sunOver(body: string, t: number): InstrumentSnapshot["sun"] {
  if (!solarBody(body) || body === "sun") return null;
  const tm = t / M_SECONDS;
  const q = toBodyFixed(body, solarState("sun", tm).pos, tm);
  const r = Math.hypot(q[0], q[1], q[2]);
  if (!(r > 0)) return null;
  return { lat: Math.asin(q[2] / r) / D, lon: Math.atan2(q[1], q[0]) / D };
}

/** the F-35's weapons for the crew's backseater: a fight running, the weapon chosen, the stores, the radar */
function armsOf(c: CameraController): NonNullable<InstrumentSnapshot["arms"]> {
  const C = c.combat;
  const R = c.radar;
  const lk = R.lock ? R.tracks.get(R.lock) : null;
  return {
    live: C?.status === "run",
    sel: C?.weapon ?? "",
    stores: C ? { ...(C.world.stores as unknown as Record<string, number>) } : {},
    mode: R.mode,
    lock: lk?.name ?? "",
  };
}

export function crewFamilies(c: CameraController): Family[] {
  const A = c.airInfo();
  const id = fleet.active as VesselId;
  const out: Family[] = [];
  // (the flight plan: over the Earth, those that fly one — a drone has none)
  if (c.geoNow() && !isDroneCraft(id)) out.push("nav");
  if (VESSELS[id].flies) out.push("config");
  // (an aeroplane's autopilot, on the ground too: its selectors are set there, and what it cannot do yet it says itself — before
  // 28 Dec 2026 a parked F-35 opened a spacecraft's computer)
  if (isAircraft(id)) out.push("jet");
  if (isSpacecraft(id)) {
    out.push("space");
    // (the Ranger flying on its wings: its holds as an aeroplane's beside its computer — the Shuttle glides under its own)
    if (id === "ranger" && A.inAir && A.mode === "plane") out.push("jet");
  }
  if (isHeli(id)) out.push("heli");
  if (isDroneCraft(id)) out.push("drone");
  if (id === "shuttle") out.push("shuttle");
  if (id === "a320") out.push("a320");
  if (id === "f35") out.push("weapons");
  // (the game's own actions — W10, « tout sauf le manche » —: open always, each tool saying itself what it cannot do now)
  out.push("game");
  return out;
}
const fin = (x: number | null | undefined) => (typeof x === "number" && Number.isFinite(x) ? x : null);

/** The alerts lit for the crew's annunciator, in their order of urgency. */
function warnings(i: Info, status: RangerStatus | null, fuelKg: number | null, bingo: number | null): string[] {
  const w: string[] = [];
  const A = i.air;
  // (a helicopter, a drone: their own alerts alone — ui/crew-alerts.ts —; before 28 Dec 2026 one standing on its skids was told
  // « PULL UP »)
  if (isLocalFlyer(i.vessel)) return w;
  const down = !!(i.landed || i.surface?.landed);
  if (i.gcas?.flyUp) w.push("FLY UP");
  // (the Shuttle's final is flown at the ground, 20° down: no such call in it)
  if (!down && i.vessel !== "shuttle" && Number.isFinite(i.terrainAhead) && i.terrainAhead < 12) w.push("PULL UP");
  else if (i.gcas?.near) w.push("TERRAIN");
  if (i.body.gloc) w.push("G-LOC");
  if (i.combat?.radar.missiles.some((m) => m.red)) w.push("MISSILE");
  if (A?.inAir && A.stalled) w.push("STALL");
  if (A?.aoaWarn) w.push("AOA");
  if (A?.inAir && A.gMax > 0 && Math.abs(A.g) > A.gMax) w.push("OVER G");
  if (A?.gearWarn) w.push("GEAR");
  if (A?.failure) w.push("FAILURE");
  if (fuelKg !== null && bingo !== null && fuelKg < bingo) w.push("BINGO");
  if (i.engine.fuel && i.engine.fuel.fraction < 0.1) w.push("FUEL LOW");
  if (i.aar?.phase === "BREAKAWAY") w.push("BREAKAWAY");
  // (the free-fall path's impact: a rocket's, a glider's out of the air — an aircraft flying always "hits" on it)
  if (status?.next?.kind === "impact" && status.next.inS < 120 && !(A?.inAir && A.mode !== "rocket")) w.push("IMPACT");
  return w;
}

const r5 = (x: number) => Math.round(x * 1e5) / 1e5;
const r1 = (x: number) => Math.round(x * 10) / 10;

/**
 * Everything about over the Earth (the crew's map and radar): the real traffic (the nearest), a mission's units and
 * its zones, the carriers at sea, a fight's targets (their offsets from us, flat over a few tens of km).
 */
function surroundings(c: CameraController, i: Info, here: { lat: number; lon: number; alt: number } | null) {
  const traffic: NonNullable<InstrumentSnapshot["traffic"]> = [];
  const zones: NonNullable<InstrumentSnapshot["zones"]> = [];
  if (!here) return { traffic, zones };
  const marks = c.missionMarks();
  // (a mission's units flying in the fight: sent four times a second with their speed — tracksOf —, not here)
  const flying = new Set((c.combat?.world.targets ?? []).filter((q) => q.alive).map((q) => q.name));
  for (const m of marks) {
    if (m.kind !== "zone" && m.kind !== "threat" && m.kind !== "dead" && m.kind !== "carrier" && flying.has(m.label)) continue;
    if (m.kind === "zone" || m.kind === "threat") {
      if (m.r)
        zones.push({ lat: r5(m.lat), lon: r5(m.lon), r: Math.round(m.r), name: m.label, kind: m.kind, waiting: m.state === "waiting" });
      continue;
    }
    traffic.push({
      id: `m:${m.unit ?? m.label}`,
      name: m.label,
      kind: m.kind === "carrier" ? "sea" : m.air ? "air" : "ground",
      side: m.kind,
      lat: r5(m.lat),
      lon: r5(m.lon),
      alt: null,
      hdg: m.hdg !== undefined ? r1(m.hdg) * D : null,
      spd: null,
      type: "",
    });
  }
  for (const k of c.carrierNow())
    if (!marks.some((m) => m.kind === "carrier" && Math.abs(m.lat - k.P.lat) < 1e-3))
      traffic.push({
        id: `cv:${k.sp.kind}`,
        name: CARRIER[k.sp.kind].name,
        kind: "sea",
        side: "carrier",
        lat: r5(k.P.lat),
        lon: r5(k.P.lon),
        alt: 0,
        hdg: k.sp.heading,
        spd: k.sp.speed,
        type: k.sp.kind,
      });
  if (c.s.traffic) {
    const near = c
      .trafficNow()
      .map((a) => {
        const g = cartToGeodetic(WGS84_A, WGS84_F, a.p as [number, number, number]);
        const lat = g.lat / D,
          lon = g.lon / D;
        const d = wgs84Inverse(here.lat, here.lon, lat, lon).d;
        return { a, lat, lon, h: g.h, d };
      })
      .sort((x, y) => x.d - y.d)
      .slice(0, 64);
    for (const { a, lat, lon, h } of near) {
      const f = enuAt(lat, lon);
      const ve = a.v[0]! * f.E[0]! + a.v[1]! * f.E[1]! + a.v[2]! * f.E[2]!;
      const vn = a.v[0]! * f.N[0]! + a.v[1]! * f.N[1]! + a.v[2]! * f.N[2]!;
      traffic.push({
        id: `t:${a.id}`,
        name: a.cs.trim() || a.reg || a.id,
        kind: "air",
        side: "traffic",
        lat: r5(lat),
        lon: r5(lon),
        alt: Math.round(h),
        hdg: Math.round(Math.atan2(ve, vn) * 1000) / 1000,
        spd: Math.round(Math.hypot(ve, vn)),
        type: a.gnd ? `${a.type} SOL` : a.type,
        ...advOf(c, `trf:${a.id}`),
      });
    }
  }
  return { traffic, zones };
}

/** The pilot's TCAS's grading of a picture's track (PLAN-RADAR-AAA RD4): sent when it matters. */
function advOf(c: CameraController, id: string): { adv?: "proximate" | "TA" | "RA" } {
  const a = c.picture?.byId.get(id)?.tcas;
  return a && a !== "other" ? { adv: a } : {};
}

/**
 * The fight about us, four times a second (PLAN-RADAR-AAA RD1 · AUDIT-CREW priority 5): its targets — a mission's units
 * among them —, the missiles flying, the decoys alive; each with its speed and heading (the console carries them on in
 * the room's time), its id stable (the fight's own), its side the fight's. Their places from ours in the fight's flat
 * frame (east, north, up), over the WGS84 ellipsoid (radii of curvature: flat over a few tens of km).
 */
function tracksOf(c: CameraController, here: { lat: number; lon: number; alt: number } | null): NonNullable<InstrumentSnapshot["tracks"]> {
  const out: NonNullable<InstrumentSnapshot["tracks"]> = [];
  const C = c.combat;
  const P = C ? c.combatPlayer() : null;
  if (!C || !P || !here) return out;
  const W = C.world;
  // (the tactical picture's place first — PLAN-RADAR-AAA RD2: exact over the ellipsoid, the same the pilot's screens
  // and the radar hold —, else from ours)
  const Pic = c.picture;
  const pic = (id: string, v: readonly number[]) => {
    const T = Pic?.byId.get(id);
    if (!T) return null;
    const sp = Math.hypot(v[0]!, v[1]!);
    return {
      lat: r5(T.lat),
      lon: r5(T.lon),
      alt: Math.round(T.h),
      hdg: sp > 1 ? Math.round(Math.atan2(v[0]!, v[1]!) * 1000) / 1000 : null,
      spd: Math.round(sp),
    };
  };
  const at = (p: readonly number[], v: readonly number[]) => {
    // (our tangent plane's east and north to the ellipsoid by the geodesic's direct problem — its azimuth and its length:
    // a flat offset in latitude and longitude turns by half the meridians' convergence, 89 m at 37 km over the Alps)
    const e = p[0]! - P.p[0],
      n = p[1]! - P.p[1];
    const g = wgs84Direct(here.lat, here.lon, Math.atan2(e, n), Math.hypot(e, n));
    const sp = Math.hypot(v[0]!, v[1]!);
    return {
      lat: r5(g.lat),
      lon: r5(g.lon),
      alt: Math.round(here.alt + p[2]! - P.p[2]),
      hdg: sp > 1 ? Math.round(Math.atan2(v[0]!, v[1]!) * 1000) / 1000 : null,
      spd: Math.round(sp),
    };
  };
  for (const q of W.targets) {
    if (!q.alive && W.t - q.diedAt > 3) continue;
    out.push({
      id: `f:${q.id}`,
      name: q.name.slice(0, 32),
      kind: isGround(q) ? (q.kind === "ship" ? "sea" : "ground") : "air",
      side: !q.alive ? "dead" : q.friendly ? "friend" : q.neutral ? "neutral" : "hostile",
      // (an A320 of the fleet carrying the MRTT's pods — PLAN-GUERRE-AAA W8)
      type: q.name === TANKER ? "A320 TANKER" : String(q.kind ?? "").slice(0, 16),
      ...(pic(`cmb:${q.id}`, q.v) ?? at(q.p, q.v)),
    });
  }
  for (const m of W.missiles) {
    // (an ended one three seconds — RD8 —: SPLASH or MISS where it did)
    const ended = !m.alive && m.end && m.diedAt !== undefined && W.t - m.diedAt < 3;
    if (!m.alive && !ended) continue;
    const id = m.remote ? `msl:${m.remote}` : `msl:${m.id}`;
    // (its cue: at us, decoyed, its time to go — the picture's)
    const tti = Pic?.byId.get(id)?.msl?.tti ?? null;
    const cue = [
      m.target === -1 ? "→ US" : "",
      m.target !== null && m.target <= -2 ? "DECOYED" : "",
      tti !== null && tti < 600 ? `${Math.round(tti)}s` : "",
    ]
      .filter(Boolean)
      .join(" ");
    out.push({
      id: id.slice(0, 32),
      name: MISSILES[m.kind]?.name ?? m.kind,
      kind: "missile",
      side: m.owner === "blue" && m.target !== -1 && !(m.remote && C.free) ? "friend" : "hostile",
      type: ended ? (m.end === "splash" ? "SPLASH" : "MISS") : cue,
      ...(pic(id, m.v) ?? at(m.p, m.v)),
    });
  }
  for (const d of W.decoys ?? [])
    out.push({
      id: `cm:${d.id}`,
      name: d.kind === "flare" ? "FLARE" : "CHAFF",
      kind: "decoy",
      side: "friend",
      type: d.kind,
      ...(pic(`cm:${d.id}`, d.v) ?? at(d.p, d.v)),
    });
  // (the most telling first — missiles, the hostiles, the nearest — within the bound)
  const rank = (t: (typeof out)[number]) => (t.kind === "missile" ? 0 : t.side === "hostile" ? 1 : t.kind === "decoy" ? 3 : 2);
  return out.sort((a, b) => rank(a) - rank(b)).slice(0, 48);
}

/** (DS11) The flown drone for the crew: its OSD's state (ui/drone-osd.ts — what its pilot reads), its airframe. Pure (tests). */
export function droneInstrument(o: DroneOsdState, airframe: string): InstrumentDrone {
  const r = o.race;
  return {
    airframe,
    armed: o.armed,
    // (Betaflight's words, as its OSD's: the turtle first; a photo drone's own mode)
    mode: o.crashFlip
      ? "TURTLE"
      : o.photo
        ? o.photo.mode.toUpperCase()
        : o.altHold
          ? "ALTH"
          : o.angle
            ? "ANGL"
            : o.horizon
              ? "HOR"
              : "ACRO",
    why: o.armed ? [] : o.reasons.slice(0, 4),
    voltage: o.voltage,
    cells: o.cells,
    usedMah: o.usedMah,
    pct: o.photo ? o.photo.batteryPct : null,
    throttle: o.throttle,
    heightM: o.heightM,
    groundMs: o.groundMs,
    armedS: o.armedS,
    props: o.props ? Array.from(o.props) : [1, 1, 1, 1],
    homeM: o.home?.distM ?? o.photo?.homeM ?? null,
    race: r ? { status: r.status, lap: r.lap, laps: r.laps, clock: r.clock, gate: r.gate, gates: r.gates } : null,
  };
}

/**
 * A snapshot brought under the room's limit on an event (RD1: the server drops a longer one silently): its heaviest
 * optional parts lightened, then let go one after the other — the real traffic halved, the bodies, the paths, the other
 * craft, the plan's route and path — until it fits. What was cut is said (`cut`).
 */
export function fitSnapshot(s: InstrumentSnapshot, max = 16_384 - 600): { data: InstrumentSnapshot; cut: string[] } {
  const size = (x: unknown) => JSON.stringify({ type: "event", ev: { kind: "instruments", data: x } }).length;
  let data = s;
  const cut: string[] = [];
  const steps: [string, (d: InstrumentSnapshot) => InstrumentSnapshot][] = [
    ["traffic/2", (d) => (d.traffic ? { ...d, traffic: d.traffic.slice(0, Math.ceil(d.traffic.length / 2)) } : d)],
    ["guide.graph", (d) => (d.guide?.graph ? { ...d, guide: { ...d.guide, graph: null } } : d)],
    ["exo.goals", (d) => (d.exo ? { ...d, exo: { ...d.exo, goals: d.exo.goals.filter((g) => g.s !== "done").slice(0, 3) } } : d)],
    ["bodies", (d) => ({ ...d, bodies: undefined })],
    ["traj", (d) => ({ ...d, traj: undefined })],
    ["others", (d) => ({ ...d, others: undefined })],
    ["hole.path", (d) => (d.hole ? { ...d, hole: { ...d.hole, path: [] } } : d)],
    ["ahead/2", (d) => ({ ...d, ahead: d.ahead.filter((_, i) => i % 2 === 0) })],
    ["route/2", (d) => ({ ...d, route: d.route.slice(0, 16) })],
    ["traffic", (d) => ({ ...d, traffic: undefined })],
    ["tracks/2", (d) => (d.tracks ? { ...d, tracks: d.tracks.slice(0, 16) } : d)],
    // (the picture: its rows by turns lightened last — the priority's first in the list, kept)
    ["pic/2", (d) => (d.pic ? { ...d, pic: { ...d.pic, r: d.pic.r.slice(0, Math.ceil(d.pic.r.length / 2)), h: undefined } } : d)],
    ["obc", (d) => ({ ...d, obc: undefined })],
  ];
  for (const [name, f] of steps) {
    if (size(data) <= max) break;
    data = f(data);
    cut.push(name);
  }
  return { data, cut };
}

function droneCrew(c: CameraController): InstrumentDrone | null {
  const o = c.droneOsdState();
  const R = c.droneRun;
  return o && R ? droneInstrument(o, R.flight.af.id) : null;
}

/** What the crew's console reads: the craft flown's figures — or, its pilot out of it, his own. */
export function crewSnapshot(...a: Parameters<typeof craftSnapshot>): InstrumentSnapshot {
  const full = craftSnapshot(...a);
  return footSnapshot(a[0], a[3], full) ?? full;
}

function craftSnapshot(
  c: CameraController,
  i: Info,
  status: RangerStatus | null,
  t: number,
  around = false,
  lightDelay: "real" | "tenth" | "off" = c.s.netLightDelay,
  /** the crew screens accepted aboard (their slots — netsession): live; the pilot holds the others' orders */
  aboard: number[] = [],
): InstrumentSnapshot {
  const g = c.geoNow();
  const body = status?.soi ?? i.ref ?? (i.region === "hole" ? "gargantua" : "unknown");
  const b = solarBody(body);
  const path = i.ourPlan ?? i.ourFree;
  const ahead: InstrumentSnapshot["ahead"] = [];
  // (a helicopter, a drone under way too: its free fall, drawn before 28 Dec 2026, ended in an « IMPACT » 12 s ahead)
  const local = isLocalFlyer(i.vessel);
  const flying = local ? !!g && g.gs > 2 : !!(i.air?.inAir && i.air.mode !== "rocket" && g);
  if (flying && g) {
    // an aircraft's path ahead: its turn now carried on (the rate its bank gives at its speed), its climb, 3 minutes —
    // over the WGS84 ellipsoid a step at a time (the free-fall path is not what a wing flies)
    const bank = (c.attitudeNow() as { velBank?: number; bank?: number }).velBank ?? (c.attitudeNow() as { bank?: number }).bank ?? 0;
    // (slow or hovering, a helicopter's bank is its way sideways, not a turn)
    const turns = !local || (isHeli(i.vessel) && g.gs > 20);
    const rate = turns ? Math.max(-0.2, Math.min(0.2, (9.80665 * Math.tan(bank)) / Math.max(g.gs, 30))) : 0;
    let lat = g.lat,
      lon = g.lon,
      trk = g.track;
    const dt = 6;
    for (let k = 1; k <= 30; k++) {
      trk += rate * dt;
      const q = wgs84Offset(lat, lon, Math.sin(trk) * g.gs * dt, Math.cos(trk) * g.gs * dt);
      lat = q.lat;
      lon = q.lon;
      ahead.push({ lat: r5(lat), lon: r5(lon), t: k * dt, h: g.alt + g.vs * k * dt });
    }
  } else if (path && b && !local) {
    const step = Math.max(1, Math.ceil(path.pts.length / 48));
    for (let j = 0; j < path.pts.length; j += step) {
      if (path.refs[j] !== body) continue;
      const q = toBodyFixed(body, path.pts[j]!, path.times[j]!);
      const ll = cartToGeodetic(b.radius, flatteningOf(body), q);
      ahead.push({ lat: ll.lat / D, lon: ll.lon / D, t: path.times[j]! * M_SECONDS - t, h: ll.h * M_METRES });
    }
  }
  // geoNow is Earth-only. Other solid bodies use their own fixed axes and figure.
  let geo: InstrumentSnapshot["geo"] = g ? { lat: g.lat, lon: g.lon, heading: i.radar?.heading ?? g.track } : null;
  if (!geo && b && i.X) {
    const ll = cartToGeodetic(b.radius, flatteningOf(body), toBodyFixed(body, i.X, t / M_SECONDS));
    geo = { lat: ll.lat / D, lon: ll.lon / D, heading: 0 };
  }
  const A = i.air;
  const att = c.attitudeNow() as { pitch?: number; bank?: number; heading?: number };
  // (a helicopter, a drone: drawn on the maps as its nose points — it flies sideways, and at rest its track is noise)
  if (geo && isLocalFlyer(i.vessel) && att.heading !== undefined) geo.heading = att.heading;
  const av = i.avionics;
  const m = i.jet?.modes ?? null;
  const N = c.nav;
  const L = N.last.l;
  const V = N.last.v;
  const routed = body === "earth" && N.route.wps.length > 0;
  const pics: { pic?: PicBlock } = (() => {
    const pic = picOf(c, g);
    return pic ? { pic } : {};
  })();
  // (with the picture, the surroundings keep a mission's units and its zones — the rest is in it)
  const aroundOf = (a: { traffic: NonNullable<InstrumentSnapshot["traffic"]>; zones: NonNullable<InstrumentSnapshot["zones"]> }) =>
    pics.pic ? { traffic: a.traffic.filter((x) => x.id.startsWith("m:")), zones: a.zones } : a;
  const bingo = av ? fin(av.bingo) : null;
  // (a helicopter: its own figures — its status's speed is the free fall's, 427 m/s inertial for 45 flown, 28 Dec 2026)
  const H = isHeli(i.vessel) ? heliInstrument(c) : null;
  const own = isLocalFlyer(i.vessel);
  const fuelKg = av ? av.fuel : H ? H.fuelKg : (i.engine.jet?.kg ?? null);
  const warn = warnings(i, status, fuelKg, bingo);
  // the plan's rest, from the active point on (the F-35's cruise model; the leg flown at its flow now)
  let fuelToGo: number | null = null,
    timeToGo: number | null = null;
  if (routed && L && av) {
    const rest = fuelPlan(N.route, cruiseBurn, L.active);
    const ete = Number.isFinite(L.ete) ? L.ete : 0;
    timeToGo = ete + rest.time;
    fuelToGo = av.flow * ete + rest.fuel;
  }
  return {
    // (the spacecraft's blocks — PLAN-VAISSEAUX K1: the craft, its state, paths, burns, bodies, target, systems, clocks)
    ...crewSpace(c, i, status, t, around, lightDelay),
    v: 1,
    t,
    body,
    geo,
    ahead,
    metrics: {
      // (over the Earth the height is the altimeter's, over the sea — CLAUDE.md « The Earth is WGS84 »; the status's is over the
      // ellipsoid, 47 m more at Paris: until 28 Dec 2026 the crew's altitude was that far from the one the pilot read and selected)
      ...(status ? { alt: g && status.soi === "earth" ? g.alt : status.altKm * 1000, vz: status.vVert } : {}),
      ...(own && g ? { alt: g.alt, vz: H ? H.climb : g.vs, speed: H ? Math.max(0, H.air) : g.gs } : { speed: shownSpeed(i).v * C_MPS }),
      ...(A && !own ? { g: A.g, q: A.q, mach: A.mach, heat: A.heat } : {}),
      ...(own ? {} : { throttle: i.throttle }),
      ...(H ? { fuel: H.fuelKg / H.fuelFull } : i.engine.fuel && !isDroneCraft(i.vessel) ? { fuel: i.engine.fuel.fraction } : {}),
      tau: c.netClockRate(),
    },
    flight:
      att.pitch !== undefined && att.bank !== undefined && att.heading !== undefined
        ? {
            pitch: att.pitch,
            bank: att.bank,
            hdg: att.heading,
            ...(g ? { track: g.track, gs: g.gs, fpa: Math.atan2(g.vs, Math.max(g.gs, 1)) } : {}),
            ...(A?.inAir
              ? {
                  aoa: A.alpha,
                  beta: A.beta,
                  tas: A.speed,
                  eas: A.speed * Math.sqrt(Math.max(A.rho, 0) / 1.225),
                  nz: A.nz,
                  gMax: av ? av.gLimit : A.gMax,
                  buffet: A.buffet,
                  ...(A.stallA !== null ? { stallAoa: A.stallA } : {}),
                }
              : {}),
            ...(H ? (H.agl === null ? {} : { agl: H.agl }) : i.surface && Number.isFinite(i.surface.alt) ? { agl: i.surface.alt } : {}),
            ...(A?.wind ? { wind: { spd: A.wind.speed, from: A.wind.from * D } } : {}),
            ...(H ? { tas: Math.max(0, H.air) } : {}),
            ...(Number.isFinite(i.terrainAhead) && !own ? { terrain: i.terrainAhead } : {}),
          }
        : null,
    auto: {
      mode: own ? "" : (A?.mode ?? ""),
      assist: av ? c.assistLevel() : i.assist && !own ? "assisted" : "",
      // (a helicopter's own autopilot's: the tapes' and the compass's marks)
      alt: H ? (H.ap?.alt ?? null) : (m?.alt ?? null),
      hdg: H ? (H.ap?.hdg == null ? null : H.ap.hdg * D) : (m?.hdg ?? null),
      spd: H ? (H.ap?.ias ?? null) : (m?.spd ?? null),
      ab: !!m?.ab,
      lnav: N.on.l,
      vnav: N.on.v,
      auto: i.auto,
      hold: i.hold,
      sas: i.sas,
      order: m?.order ?? (c.orbitMode ? "ORBIT" : m?.icpt ? "ICPT" : m?.form ? "FORM" : m?.tf !== undefined ? "TF" : ""),
      hub: i.hub ? { title: i.hub.title, phase: i.hub.phase, next: i.hub.next ?? "", bar: i.hub.bar } : null,
      // (the jet's lamps as its PCD lights them — controller/jet.ts: the holds cleared whenever they do not fly)
      ...(m ? { ap: m.alt !== null || m.hdg !== null, athr: m.spd !== null } : {}),
    },
    nav:
      routed && L
        ? {
            active: L.active,
            dist: L.dist,
            brg: L.brg,
            ete: fin(L.ete),
            xtk: L.xtk,
            dtk: L.dtk,
            phase: V?.phase ?? "",
            tod: fin(V?.tod),
            altT: fin(V?.alt),
            spdT: fin(V?.spd),
            cruiseAlt: N.route.cruiseAlt,
            cruiseSpd: N.route.cruiseSpd,
            bingo,
            fuelToGo,
            timeToGo,
          }
        : null,
    sys: {
      engine: av ? "F135" : H ? "heli" : i.engine.kind,
      spool: av ? av.spool : null,
      thrust: av ? av.thrustKn : null,
      ab: av ? av.ab : null,
      flow: av ? av.flow : null,
      fuelKg: av ? (av.infiniteFuel ? av.full : av.fuel) : fuelKg,
      fuelFull: av ? av.full : H ? H.fuelFull : (i.engine.jet?.full ?? null),
      gear: i.gear.ext,
      gearDown: i.gear.down,
      flaps: i.gear.flaps,
      brake: i.gear.brake,
      stovl: av?.stovl ?? "",
      hull: A && A.hullMax > 0 ? A.hull / A.hullMax : null,
      shield: A && A.shieldMax > 0 ? A.shield / A.shieldMax : null,
      damage: av ? av.damage : null,
      mass: fin(i.mass),
    },
    ils: i.ils ? { id: i.ils.id, loc: i.ils.loc, gs: i.ils.gs, dme: i.ils.dme, phase: i.ils.phase } : null,
    // (the flight director's bars — PLAN-APPROCHES AP7b —: the path's angle and the bank still to take [°], whose guidance)
    fd: i.fd ? { pitch: i.fd.dGamma * (180 / Math.PI), roll: i.fd.dBank * (180 / Math.PI), src: i.fd.src } : null,
    // (the approach drawn — the crew's radar, ND and Approach view — PLAN-APPROCHES AP6)
    apprMap: c.approachMapData(),
    // (the approach chosen and the one flown — PLAN-APPROCHES AP6: the crew's APP box reads it)
    appr: ((S, L) => ({
      sel: { field: S.field, rwy: S.rwy, approach: S.approach, via: S.via },
      gen: c.approachGen,
      flown: L
        ? {
            field: L.field.icao || L.field.ident,
            id: L.approach.id,
            kind: L.approach.kind,
            source: L.approach.source,
            why: sayResolved(L, unitsFor(c.s)),
          }
        : null,
    }))(c.approachSel, c.approachLast),
    orbit:
      status?.orbit && !own
        ? {
            pe: status.orbit.peKm,
            ap: status.orbit.apKm,
            inc: status.orbit.incDeg,
            ecc: status.orbit.ecc,
            period: fin(status.orbit.period),
            tPe: fin(status.orbit.tPe),
            tAp: fin(status.orbit.tAp),
            radius: status.orbit.radiusKm,
            ...(Number.isFinite(status.orbit.aKm) ? { a: status.orbit.aKm } : {}),
          }
        : null,
    next: status?.next && !own ? { kind: status.next.kind, name: status.next.name, in: status.next.inS, body: status.next.body } : null,
    msn: i.msn ? { name: i.msn.name, brg: i.msn.brg * D, dist: i.msn.dist, dz: i.msn.dz } : null,
    warn,
    alerts: crewAlerts(c, i, status, !own),
    // (a helicopter's own — net/instruments-heli.ts)
    ...(H ? { heli: H } : {}),
    // (the Shuttle's own — net/instruments-shuttle.ts —; the autopilot's card, of any craft — net/instruments-guide.ts)
    ...(i.vessel === "shuttle" ? { sts: shuttleInstrument(c) } : {}),
    guide: guideOf(i.hub),
    // (the exercise under way, whichever — net/instruments-school.ts)
    exo: exerciseNow(c),
    ...(obc.status().phase !== "off" ? { obc: obc.crewSnapshot() } : {}),
    caps: { on: c.s.netCrewActions !== false, fam: crewFamilies(c), hold: true, aboard },
    sun: sunOver(body, t),
    arms: fleet.active === "f35" ? armsOf(c) : null,
    // (the refuelling behind TEXACO: its phase, the way it is flown, the fuel given, the gap to the basket)
    aar: fleet.active === "f35" ? c.aarCrew() : null,
    // (DS11: the drone flown — its OSD's, for the crew)
    ...(fleet.active === "drone" ? { drone: droneCrew(c), drx: droneExtra(c) } : {}),
    // (the A320's FCU and FMA — PLAN-CREW-COCKPIT CK2: the crew's FCU, its windows and lamps as the pilot's)
    ...(fleet.active === "a320" ? { fcu: fcuState(c), a32: a320Pedestal(c) } : {}),
    // (an aircraft's systems — CK3: the A320's ECAM, the damage by zones)
    ...(fleet.active === "a320" || fleet.active === "f35" ? { jsys: jsysState(c) } : {}),
    // (the tactical picture — RD5 —: every track, the truth and what the sensors hold, compact; with it, the older
    // blocks it replaces left out — RD14: the fight's tracks, the traffic but a mission's units, the radar's list)
    ...pics,
    ...(around && body === "earth" ? aroundOf(surroundings(c, i, g ? { lat: g.lat, lon: g.lon, alt: g.alt } : null)) : {}),
    // (the fight's targets, missiles and decoys: every snapshot — RD1; without a picture only)
    ...(c.combat && g && !pics.pic ? { tracks: tracksOf(c, { lat: g.lat, lon: g.lon, alt: g.alt }) } : {}),
    radar: i.radar
      ? {
          mode: i.radar.mode,
          // (the pilot's selection — PLAN-RADAR-AAA RD9: shown on the crew's radar too)
          selected: c.pictureSelected,
          // (the lock first, then the nearest: the 24 kept never lose it — none with the picture: it holds them)
          contacts: [...(pics.pic ? [] : i.radar.contacts)]
            .sort((a, b) => Number(b.locked) - Number(a.locked) || Math.hypot(a.e, a.n, a.dz) - Math.hypot(b.e, b.n, b.dz))
            .slice(0, 24)
            .map((p) => ({ id: p.id.slice(0, 64), name: p.name.slice(0, 64), e: p.e, n: p.n, dz: p.dz, iff: p.iff, locked: p.locked })),
        }
      : null,
    route: routed
      ? N.route.wps.slice(0, 32).map((p) => ({
          name: p.name.slice(0, 64),
          lat: p.lat,
          lon: p.lon,
          ...(p.alt !== undefined ? { alt: p.alt } : p.field ? { alt: p.field.elev } : {}),
          ...(p.spd !== undefined ? { spd: p.spd } : {}),
        }))
      : [],
  };
}
