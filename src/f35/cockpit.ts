// The F-35's cockpit from the flight (docs/PLAN-F35.md, F5): what its panoramic display shows (src/f35/pcd.ts),
// read off the controller each time the display is drawn — where it is, how it flies, its engine, its fuel,
// its surfaces, its STOVL mode, the airfields near it.

import { fieldsNearCached } from "../world/runways";
import { cameraFrame } from "../camera";
import { azAltAt } from "../eclipse/earth-moon";
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { SITES } from "../game/sites";
import type { Settings } from "../settings";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { geoidN } from "../system/geoid-grid";
import { toBodyFixed } from "../system/our-surface";
import { C_MPS, M_METRES } from "../units";
import { VESSELS } from "../vessels";
import { dryThrust, fuelFlow } from "./engine";
import type { F35Pose } from "./model";
import type { PcdData, PcdField } from "./pcd";
import { STOVL } from "./stovl";
import { GUN } from "../game/combat";
import { gcDist } from "../game/flightplan";
import { rwrScan } from "../game/rwr";
import { ground } from "../controller/gcas";
import { SENSOR } from "../radar/picture";
import { attackData } from "./attack-data";

type V3 = [number, number, number];

const FIELDS: PcdField[] = SITES.filter((s) => s.body === "earth" && s.runway).map((s) => ({
  name: s.name,
  icao: s.icao,
  lat: s.lat,
  lon: s.lon,
  rwy: s.rwy,
}));

/** The Sun's height there [°] (the display's automatic brightness): the ephemeris asked again every 5 s of the clock
 *  or 20 km away — it moves slowly. */
let sunKept: { lat: number; lon: number; t: number; alt: number } | null = null;
function sunAltAt(lat: number, lon: number, date: Date) {
  const t = date.getTime();
  const K = sunKept;
  if (K && Math.abs(t - K.t) < 5000 && Math.abs(lat - K.lat) < 0.2 && Math.abs(lon - K.lon) < 0.2) return K.alt;
  sunKept = { lat, lon, t, alt: azAltAt("sun", lat, lon, 0, t).alt };
  return sunKept.alt;
}

/** The display's data now (null: not over the Earth). */
export function pcdData(
  c: CameraController,
  s: Settings,
  pose: F35Pose | null,
  alerts: { text: string; level: "warning" | "caution" | "advisory" }[],
  date: Date,
): PcdData | null {
  const cam = cameraFrame(s);
  const nav = c.ourNav(cam);
  const fr = c.sfFrame(cam);
  if (!nav || nav.ref !== "earth" || !fr) return null;
  const q = toBodyFixed("earth", nav.X, nav.t);
  const geo = cartToGeodetic(WGS84_A, WGS84_F, [q[0] * M_METRES, q[1] * M_METRES, q[2] * M_METRES]);
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const v = fr.vRel as V3;
  const vs = dot(v, fr.up as V3);
  const ve = dot(v, fr.east as V3),
    vn = dot(v, fr.north as V3);
  const att = c.attitudeNow() as { pitch?: number; bank?: number; heading?: number };
  const L = c.airFlight.last;
  const V = VESSELS.f35;
  const mass = fleet.massProps().mass;
  const toMs2 = C_MPS ** 2 / (1476.625 * s.massSolar);
  const e = c.jetAir();
  const dry = c.pilot.engineNow * c.thrustMax() * toMs2 * mass;
  const thrust = dry * c.jetThrust();
  const fuel = fleet.fuel.f35 ?? V.fuelKg ?? 0;
  const st = c.stovl;
  const m = c.jetModes;
  const RH = c.radarHud();
  return {
    units: s.units,
    time: date,
    lat: (geo.lat * 180) / Math.PI,
    lon: (geo.lon * 180) / Math.PI,
    // (over the sea: the geoid's — system/geoid.ts)
    alt: geo.h - geoidN(geo.lat, geo.lon),
    agl: fr.h,
    heading: att.heading ?? 0,
    pitch: att.pitch ?? 0,
    bank: att.bank ?? 0,
    track: Math.hypot(ve, vn) > 1 ? Math.atan2(ve, vn) : (att.heading ?? 0),
    tas: L?.speed ?? 0,
    gs: Math.hypot(ve, vn),
    vs,
    mach: L ? L.speed / Math.max(L.air.a, 1) : 0,
    g: c.airFlight.g,
    gPeak: c.airFlight.gPeak,
    alpha: L?.out.alpha ?? 0,
    sunAlt: sunAltAt(geo.lat, geo.lon, date),
    wind: c.windNow ?? null,
    throttle: c.pilot.throttle,
    spool: c.pilot.engineNow,
    ab: c.abLevel,
    thrust,
    flow: V.turbofan && fuel > 0 ? fuelFlow(V.turbofan, thrust, dry, Math.max(e.sigma, 0.1), e.mach) : 0,
    fuel,
    fuelFull: V.fuelKg ?? 0,
    mass,
    surfaces: pose ? { stab: pose.stab, flaperon: pose.flaperon, lef: pose.lef, rudder: pose.rudder } : null,
    gear: c.gearExt,
    flaps: c.airFlight.cfg.flaps ?? 0,
    brake: c.airFlight.cfg.brake ?? 0,
    onGround: !!c.rolling || !!c.ourLanded,
    stovl:
      st.on || st.conv > 0
        ? { on: st.on, conv: st.conv, swivel: st.swivel, hover: st.hover, vz: st.vz, heavy: st.heavy, clutch: st.clutch }
        : null,
    liftMax: V.turbofan ? dryThrust(V.turbofan, e.mach, Math.max(e.sigma, 0)) * STOVL.boost : 0,
    ap: { alt: m.alt, hdg: m.hdg, spd: m.spd },
    fields: FIELDS,
    // (the radar's picture — controller/radar.ts —: its tracks on the TSD's map)
    tracks: (RH?.contacts ?? []).map((T) => ({
      e: T.e,
      n: T.n,
      hdg: T.trk === null ? null : T.trk + RH!.heading,
      iff: T.iff ?? "unknown",
      air: T.air,
      locked: T.locked,
      datalink: !!T.datalink,
      name: T.name,
      colour: T.datalink ? T.colour : undefined,
      selected: !!T.selected,
      state: T.state,
      id: T.id,
      hist: T.hist?.map((q) => ({ e: q.e, n: q.n, f: 1 - q.age / q.span })),
      tcas: T.tcas,
      traffic: T.traffic,
    })),
    // (the radar's own page, FCR: its mode, its beam, its contacts heading up, the lock's figures)
    fcr: RH
      ? {
          mode: RH.mode,
          beam: RH.beam,
          // (the radar's own: not the TCAS's traffic it never measured)
          contacts: RH.contacts
            .filter((T) => !T.tcasOnly)
            .map((T) => ({
              x: T.x,
              y: T.y,
              dz: T.dz,
              trk: T.trk,
              iff: T.iff ?? "unknown",
              air: T.air,
              locked: T.locked,
              datalink: !!T.datalink,
              name: T.name,
              selected: !!T.selected,
              id: T.id,
            })),
          lock: RH.lock
            ? {
                name: RH.lock.name,
                iff: RH.lock.iff ?? "unknown",
                range: RH.lock.range,
                closure: RH.lock.closure,
                alt: RH.lock.alt,
                hdg: RH.lock.hdg,
                gs: RH.lock.gs,
              }
            : null,
        }
      : null,
    // (W13d — the radar warning: the fight's radars lighting us; the attack, asked by its page; the datalink's picture)
    rwr: c.combat?.last && !c.followsOther ? rwrScan(c.combat.world.targets, c.combat.world.missiles, c.combat.last, fr.h) : null,
    attack: () => attackData(c),
    link: (c.picture?.tracks ?? [])
      .filter((T) => T.sensors & SENSOR.DATALINK && T.kind !== "missile" && T.kind !== "flare" && T.kind !== "chaff" && T.side !== "dead")
      .slice(0, 60)
      .map((T) => {
        const src = T.id.slice(0, T.id.indexOf(":"));
        return {
          id: T.id,
          name: T.name,
          type: T.type,
          iff: T.iff,
          side: T.side,
          kind: T.kind,
          e: T.r[0],
          n: T.r[1],
          dz: T.r[2],
          hdg: Math.hypot(T.v[0], T.v[1]) > 3 ? Math.atan2(T.v[0], T.v[1]) : null,
          gs: Math.hypot(T.v[0], T.v[1]),
          fused: !!(T.sensors & SENSOR.RADAR),
          own: src === "wng" || src === "rwg" || src === "net",
          colour: T.colour,
        };
      }),
    // (W14d — the damage by zones and what it leaves: the SYS page's)
    sys: (() => {
      const Dm = c.craftDamage;
      if (!Dm) return null;
      const F = c.damageFx();
      return {
        hp: { ...Dm.hp },
        fire: Dm.eng[0].fire !== null,
        out: Dm.eng[0].out,
        bottles: Dm.bottles,
        thrust: F.thrust,
        auth: [...F.auth] as [number, number, number],
        gScale: F.gScale,
        liftL: F.liftLossL,
        liftR: F.liftLossR,
        drag: F.dragCd,
        leak: F.leak,
        gearJammed: F.gearJammed,
        log: Dm.log
          .slice(-6)
          .reverse()
          .map((h) => ({ zone: h.zone, amount: h.amount, by: h.by, ago: Math.max(0, Dm.t - h.t) })),
      };
    })(),
    // (W14b — the fused tracks: every object a sensor of ours holds, its sources and freshness)
    fused: (c.picture?.tracks ?? [])
      .filter((T) => T.sensors !== 0 && T.state !== "truth" && T.kind !== "flare" && T.kind !== "chaff" && T.kind !== "missile")
      .slice(0, 80)
      .map((T) => ({
        id: T.id,
        name: T.name,
        type: T.type,
        kind: T.kind,
        iff: T.iff,
        side: T.side,
        sensors: T.sensors,
        state: T.state,
        age: T.seenAt === null ? null : Math.max(0, c.picture!.t - T.seenAt),
        r: [T.r[0], T.r[1], T.r[2]] as [number, number, number],
        v: [T.v[0], T.v[1], T.v[2]] as [number, number, number],
        selected: T.selected,
        locked: T.locked,
      })),
    // (W13e — the team and the targets given; the one a leader gave us)
    team: c.teamMembers().map((m) => {
      const T = m.r;
      const colour = m.kind === "net" ? c.picture?.byId.get(m.id)?.colour : undefined;
      return {
        id: m.id,
        name: m.name,
        kind: m.kind,
        type: m.type,
        alive: m.alive,
        mode: m.mode,
        e: T ? T[0]! : null,
        n: T ? T[1]! : null,
        ...(colour ? { colour } : {}),
        target: m.target ? { id: m.target.target, name: m.target.name, kind: m.target.kind, lat: m.target.lat, lon: m.target.lon } : null,
        eta: c.memberEta(m),
        slot: m.target?.tot !== undefined && c.combat ? m.target.tot - c.combat.world.t : null,
      };
    }),
    tot: c.tot != null && c.combat ? c.tot - c.combat.world.t : null,
    // (W14f — the SPIs: ours shared, the room's)
    spis: [
      ...(c.spiOut ? [{ name: c.spiOut.name, by: c.spiOut.by, lat: c.spiOut.lat, lon: c.spiOut.lon, own: true }] : []),
      ...[...(c.spiIn?.values() ?? [])].map((s) => ({ name: s.name, by: s.by, lat: s.lat, lon: s.lon, own: false })),
    ],
    tasked: c.assignedToMe ? { name: c.assignedToMe.name, by: c.assignedToMe.by, lat: c.assignedToMe.lat, lon: c.assignedToMe.lon } : null,
    // (the weapons, SMS: a fight running, the weapon chosen, the stores left)
    // (another player's jet followed: our weapons are not his, his are not told)
    arms:
      c.combat && !c.followsOther
        ? { live: c.combat.status === "run", sel: c.combat.weapon, stores: { ...c.combat.world.stores }, gunFull: GUN.rounds }
        : null,
    route: c.nav.route.wps.length
      ? {
          wps: c.nav.route.wps,
          active: c.nav.lnav?.active ?? 1,
          l: c.nav.on.l,
          v: c.nav.on.v,
          // (the plan not followed: the way there all the same)
          dist:
            c.nav.last.l?.dist ??
            gcDist(
              { lat: (geo.lat * 180) / Math.PI, lon: (geo.lon * 180) / Math.PI },
              c.nav.route.wps[Math.min(c.nav.lnav?.active ?? 1, c.nav.route.wps.length - 1)]!,
            ),
          ete: c.nav.last.l?.ete ?? NaN,
          xtk: c.nav.last.l?.xtk ?? 0,
        }
      : null,
    bingo: c.routeBingo(),
    alerts,
    damage: (c.combat?.world.damage ?? 0) / 100,
    ground,
    // (the DAS's — RD4 —: what it holds by their heat, heading up as the radar's contacts — the aircraft about, the
    // missiles' motors, the flares; no longer the fight's truth)
    das: (RH?.das ?? []).filter((k) => k.kind === "air").map((k) => ({ x: k.x, y: k.y, dz: k.dz, iff: k.iff })),
    missiles: (RH?.das ?? []).filter((k) => k.kind === "missile").map((k) => ({ x: k.x, y: k.y, dz: k.dz, atUs: k.atUs, trk: k.trk })),
    // (the world's airfields within 200 km — PLAN-RADAR-AAA RD11 —, the TSD's level of detail its own)
    world: fieldsNearCached("pcd", (geo.lat * 180) / Math.PI, (geo.lon * 180) / Math.PI, 200_000, undefined, 1000).slice(0, 400),
    // (the approach engaged or chosen — PLAN-APPROCHES AP5 —: drawn on the TSD, its parts to touch)
    appr: c.s.approachPathOnMap ? c.approachMapData() : null,
    // (the picture's missiles — RD8 —: the TSD's, their targets and their ends)
    msls: RH?.missiles ?? [],
    // (its trace, the last five minutes, and its path ahead, three minutes — PLAN-RADAR-AAA RD15)
    trail: c.ownTrack.pts.slice(-300),
    pred: c.ownPrediction(180, 10),
    // (its decoys and the others' — PLAN-RADAR-AAA RD8a —: heading up as the missiles, a flare or chaff, its age)
    decoys: (() => {
      const C = c.combat;
      const P = C?.last;
      if (!C || !P || !C.world.decoys.length) return [];
      const psi = Math.atan2(P.fwd[0], P.fwd[1]);
      const cs = Math.cos(psi),
        sn = Math.sin(psi);
      return C.world.decoys.map((q) => {
        const e = q.p[0] - P.p[0],
          n = q.p[1] - P.p[1];
        return { x: e * cs - n * sn, y: e * sn + n * cs, dz: q.p[2] - P.p[2], kind: q.kind, age: q.t };
      });
    })(),
    // (the autopilot's mode beyond its holds — as the crew's instruments read it —, the ILS)
    apMode: {
      order: m.order ?? (c.orbitMode ? "ORBIT" : m.icpt ? "ICPT" : m.form ? "FORM" : m.tf !== undefined ? "TF" : ""),
      ils: !!c.ilsRun,
    },
    // (a mission flown: its objectives shown; a lesson: its steps)
    msn: c.mission
      ? (() => {
          const M = c.mission!;
          const R = M.run;
          const ours = R.spec.roles?.[M.role]?.id;
          return {
            title: R.spec.title,
            t: R.t,
            limit: R.spec.limit ?? null,
            status: R.status,
            why: R.why,
            objectives: R.spec.objectives.map((o) => ({
              text: o.text,
              state: R.state[o.id] ?? "waiting",
              optional: !!o.optional,
              mine: !o.role || o.role === ours,
            })),
            said: R.log.at(-1)?.text ?? "",
          };
        })()
      : null,
    lesson: c.course?.run
      ? {
          id: c.course.id,
          mode: c.course.mode,
          steps: c.course.run.steps.map((S) => ({ name: S.name, who: S.who })),
          i: c.course.run.i,
          said: c.course.said ?? "",
        }
      : null,
    // (a mission's places — controller/mission.ts —: its zones, the SAMs' reach)
    marks: c.mission
      ? c
          .missionMarks()
          .filter((m) => m.kind === "zone" || m.kind === "threat")
          .map((m) => ({
            kind: m.kind as "zone" | "threat",
            lat: m.lat,
            lon: m.lon,
            r: m.r ?? 0,
            label: m.label,
            active: m.state !== "waiting",
          }))
      : undefined,
  };
}

/** The helmet's avionics block (the F-35's status, ui/hud/symbology.ts drawAvionics): its engine, its fuel and the
 *  bingo, its configuration, its autopilot's modes, its STOVL, its damage in a fight. */
export function avionicsData(c: CameraController, s: Settings) {
  const V = VESSELS.f35;
  const mass = fleet.massProps().mass;
  const toMs2 = C_MPS ** 2 / (1476.625 * s.massSolar);
  const e = c.jetAir();
  const dry = c.pilot.engineNow * c.thrustMax() * toMs2 * mass;
  const thrust = dry * c.jetThrust();
  const fuel = fleet.fuel.f35 ?? V.fuelKg ?? 0;
  const flow = V.turbofan && fuel > 0 ? fuelFlow(V.turbofan, thrust, dry, Math.max(e.sigma, 0.1), e.mach) : 0;
  const m = c.jetModes;
  return {
    spool: c.pilot.engineNow,
    throttle: c.pilot.throttle,
    thrustKn: thrust / 1000,
    ab: c.abLevel,
    fuel,
    full: V.fuelKg ?? 0,
    flow,
    bingo: c.routeBingo(),
    infiniteFuel: s.f35InfiniteFuel,
    gear: c.gearExt,
    flaps: c.airFlight.cfg.flaps ?? 0,
    brake: c.airBrake,
    ap: { alt: m.alt !== null, hdg: m.hdg !== null, spd: m.spd !== null, lnav: c.nav.on.l, vnav: c.nav.on.v },
    stovl: c.stovl.on ? (c.stovl.hover ? "HOVER" : c.stovl.conv < 1 ? "CONV" : "STOVL") : null,
    damage: c.combat?.world.damage ?? 0,
    gLimit: s.f35GLimit,
  };
}
