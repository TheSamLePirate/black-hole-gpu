// The air fleet's orders (docs/PLAN-GUERRE-AAA.md, W2 — Sam, 1 Dec 2026: « plusieurs avions, en pilote automatique interne à l'avion ou en
// ailier, leur donner des plans de vol, des instructions, et choisir lequel on pilote en temps réel »). A member of the fleet is a wingman
// (its place in the leader's formation) or on its own, flying an order:
//   - hold: a racetrack over a fix (the wingmen's, game/racetrack.ts);
//   - orbit: a circle about a fix, a radius, a height, a speed, a side;
//   - goto: to a point at a height and speed, then an orbit there;
//   - route: a flight plan (game/flightplan.ts — the player's own: its waypoints, their heights and speeds; the lateral guidance its Lnav),
//     looped or ended in an orbit over its last point;
//   - follow: behind another craft of the fleet (the pilot's, a member's) at a distance;
//   - land: at an airfield's runway — its approach's entry 12 km out on its axis, then the final (the wingmen's own, controller/wingmen.ts);
//   - rtb: home to the nearest field (the wingmen's).
// Pure: a member's place and state in, the commands its AI flies out (game/aijet.ts AiCmd), the order's progress.

import type { AiCmd, AiProfile } from "./aijet";
import { type FlightPlan, gcCourse, gcDest, gcDist, type LL, Lnav } from "./flightplan";
import { altHoldGamma, hdgHoldBank, wrapPi } from "./jet";

const D = Math.PI / 180;

export type FleetOrder =
  | { kind: "form" }
  | { kind: "hold"; fix: LL; alt: number; spd: number }
  | { kind: "orbit"; fix: LL; radius: number; alt: number; spd: number; dir: 1 | -1 }
  | { kind: "goto"; to: LL; alt: number; spd: number }
  | { kind: "route"; plan: FlightPlan; loop?: boolean }
  | { kind: "follow"; target: number; dist: number }
  | { kind: "land"; field: { name: string; lat: number; lon: number; elev: number; hdg: number } }
  | { kind: "rtb" }
  /** an interception (W3 — ICAO's procedure): run to the target, alongside on its left a little ahead, the wings rocked (« follow me »),
   *  then the outcome — an escort; a diversion to the nearest field (the target led there, landed); an engine destroyed, then diverted */
  | { kind: "intercept"; target: number; outcome: InterceptOutcome };

export type InterceptOutcome = "escort" | "divert" | "engine";

/** The interceptor's places about its target (right, back, up [m] in the target's frame): alongside on its left (abeam — the intercept law
 *  joins a place beside or behind; one ahead read as overshot, it turned away for good, 1 Dec 2026) and
 *  above (ICAO's: in the target pilot's view); behind it for a gun pass at an engine. */
export const ICPT_SLOT = { right: -120, back: 20, up: 15 } as const;
export const GUN_SLOT = { right: -8, back: 450, up: -5 } as const;
/** the signal: the wings rocked ±20° for this long [s]; the warnings to a target not following, then its engine [s] */
export const ROCK = { amp: (20 * Math.PI) / 180, period: 2, time: 6 } as const;
export const HIJACK = { warn: 90, engine: 150 } as const;

export type OrderKind = FleetOrder["kind"];

/** An order's progress: its route's guidance, its phase (goto: "fly" then "orbit"; land: "entry" then "final"), done. */
export interface OrderState {
  lnav?: Lnav;
  phase: string;
  /** the time in this phase [s] (an interception's: close, the signal, the gun pass) */
  t?: number;
  /** the waypoint now (a route's), its count */
  active?: number;
  done?: boolean;
}

/** What the order reads of the member now. */
export interface MemberNow {
  /** its geodetic place [°], its height over the sea [m] (the WGS84 ellipsoid — CLAUDE.md), over the ground [m] */
  lat: number;
  lon: number;
  alt: number;
  agl: number;
  /** its track [rad from north], its speed [m/s] */
  trk: number;
  V: number;
  prof: AiProfile;
}

/** The entry of an approach: on the runway's axis `dist` metres before its threshold, on its 3° glide (`over` metres above it — at 900 m
 *  12 km out, 4.3°: the airliner came in high, dived at the law's −6° and could not flare, 1 Dec 2026). */
export function approachEntry(
  f: { lat: number; lon: number; elev: number; hdg: number },
  dist = 12_000,
  over = dist * Math.tan((3 * Math.PI) / 180) + 30,
) {
  const p = gcDest({ lat: f.lat, lon: f.lon }, f.hdg * D + Math.PI, dist);
  return { lat: p.lat, lon: p.lon, alt: f.elev + over };
}

/** The commands to a point (its heading and height held; the speed asked). */
function toward(m: MemberNow, to: LL, alt: number, spd: number): AiCmd {
  return { bank: hdgHoldBank(m.trk, gcCourse(m, to), m.prof.bankMax), gamma: altHoldGamma(m.alt, alt, m.V), spd };
}

/** The commands about a circle (its tangent, the radius held by a correction of the heading — at most 60° in or out). */
export function orbitCmd(m: MemberNow, fix: LL, radius: number, alt: number, spd: number, dir: 1 | -1): AiCmd {
  const r = gcDist(fix, m);
  // (far: straight to the circle; on it: its tangent, the radius error turned into the heading)
  if (r > radius * 3) return toward(m, fix, alt, spd);
  const out = gcCourse(fix, m);
  const tangent = out + dir * (Math.PI / 2);
  // (the radius's error and its rate — the speed outwards, the damping: no swing about the circle)
  const rdot = m.V * Math.cos(m.trk - out);
  const corr = Math.max(-60 * D, Math.min(60 * D, ((r - radius) / radius) * 250 * D + (rdot / Math.max(m.V, 1)) * 70 * D)) * dir;
  return {
    bank: hdgHoldBank(m.trk, tangent + corr, m.prof.bankMax),
    gamma: altHoldGamma(m.alt, alt, m.V),
    spd,
  };
}

/**
 * A frame of an order flown on its own (form, follow, land and rtb are the wingmen controller's — the formation's law, the approach
 * and the field found —: null for them). The state carried from frame to frame.
 */
export function orderCmd(o: FleetOrder, s: OrderState, m: MemberNow): AiCmd | null {
  switch (o.kind) {
    case "orbit":
      s.phase = "orbit";
      return orbitCmd(m, o.fix, o.radius, o.alt, o.spd, o.dir);
    case "goto": {
      // (there — within a turn's radius and a half —: an orbit about it)
      // (its radius: the turn at seven tenths of the bank its type may hold — the F-35's 2–3 km, the A320's 6–8)
      const R = Math.max(2000, (o.spd * o.spd) / (9.81 * Math.tan(m.prof.bankMax * 0.7)));
      if (s.phase !== "orbit" && gcDist(m, o.to) < R * 1.5) s.phase = "orbit";
      if (s.phase === "orbit") return orbitCmd(m, o.to, R, o.alt, o.spd, 1);
      s.phase = "fly";
      return toward(m, o.to, o.alt, o.spd);
    }
    case "route": {
      const P = o.plan;
      if (P.wps.length < 1) return null;
      if (!s.lnav) {
        s.lnav = new Lnav(P);
        s.lnav.engage(m, m.trk);
      }
      if (s.done) {
        // (ended — the last point flown —: an orbit over it, or the plan again from its start)
        if (o.loop && P.wps.length > 1) {
          s.lnav.directTo(0, m);
          s.done = false;
        } else {
          s.phase = "orbit";
          const last = P.wps.at(-1)!;
          return orbitCmd(m, last, 3000, last.alt ?? P.cruiseAlt, last.spd ?? Math.min(P.cruiseSpd, m.prof.cruise), 1);
        }
      }
      const L = s.lnav.step(m, m.V, m.trk, m.trk);
      if (!L) return null;
      s.active = L.active;
      s.phase = `wp ${L.active + 1}/${P.wps.length}`;
      if (L.done) s.done = true;
      const W = P.wps[L.active]!;
      // (the height and speed of the point flown to — its own, else the plan's cruise —; the speed within the craft's)
      const alt = W.alt ?? P.cruiseAlt;
      const spd = Math.min(W.spd ?? P.cruiseSpd, m.prof.cruise * 1.15);
      return { bank: hdgHoldBank(m.trk, L.hdg, m.prof.bankMax), gamma: altHoldGamma(m.alt, alt, m.V), spd };
    }
    case "hold":
      return null;
    default:
      return null;
  }
}

/** An order said in words (the wheel's, the panel's, TARS's). */
export function orderLabel(o: FleetOrder | null | undefined, fr: boolean): string {
  if (!o) return fr ? "en formation" : "in formation";
  const km = (m: number) => `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`;
  switch (o.kind) {
    case "form":
      return fr ? "en formation" : "in formation";
    case "hold":
      return fr ? `attente à ${Math.round(o.alt)} m` : `holding at ${Math.round(o.alt)} m`;
    case "orbit":
      return fr ? `orbite de ${km(o.radius)} à ${Math.round(o.alt)} m` : `orbit ${km(o.radius)} at ${Math.round(o.alt)} m`;
    case "goto":
      return fr
        ? `vers ${o.to.lat.toFixed(2)}°, ${o.to.lon.toFixed(2)}° à ${Math.round(o.alt)} m`
        : `to ${o.to.lat.toFixed(2)}°, ${o.to.lon.toFixed(2)}° at ${Math.round(o.alt)} m`;
    case "route":
      return fr
        ? `plan de vol, ${o.plan.wps.length} points${o.loop ? " en boucle" : ""}`
        : `flight plan, ${o.plan.wps.length} points${o.loop ? ", looped" : ""}`;
    case "follow":
      return fr
        ? `suit ${o.target === 1 ? "le pilote" : `la place ${o.target}`} à ${km(o.dist)}`
        : `following ${o.target === 1 ? "the pilot" : `place ${o.target}`} at ${km(o.dist)}`;
    case "land":
      return fr ? `atterrissage à ${o.field.name}` : `landing at ${o.field.name}`;
    case "rtb":
      return fr ? "retour au terrain" : "returning to base";
    case "intercept": {
      const who = o.target === 1 ? (fr ? "le pilote" : "the pilot") : fr ? `la place ${o.target}` : `place ${o.target}`;
      const what =
        o.outcome === "escort"
          ? fr
            ? "escorte"
            : "escort"
          : o.outcome === "divert"
            ? fr
              ? "détournement"
              : "diversion"
            : fr
              ? "moteur"
              : "engine";
      return fr ? `interception de ${who} (${what})` : `intercepting ${who} (${what})`;
    }
  }
}

export { wrapPi };
