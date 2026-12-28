// The CameraController — what makes a helicopter easy (docs/PLAN-NAVETTE-HELICOPTERES.md, H9): brought back to a still hover from anywhere, home,
// to the nearest airfield, round a place, each in one order; the relief and what stands on it cleared by itself while its pilot flies; its
// autorotation flown when nothing turns the rotor (heli/afcs.ts `fall`). One entry for the keys, the wheel, `__bh.heli` and TARS.
// (Its methods, out of controls.ts: installed on its prototype — `this` the controller.)
import type { CameraController } from "../controls";
import { AFCS_MODES, type AfcsMode } from "../heli/afcs";
import { clearStrip, keepClear, KEEP, STRIP, type Tour, tourSpeed, tourStep } from "../heli/nav";
import { CLEAR, topNear } from "../heli/world";
import type { Collider } from "../drone/colliders";
import { t, tf } from "../i18n";
import { unitsFor } from "../ui/unitsys";
import { runwaySitesNear } from "../world/fieldsite";
import type { HeliRun } from "./heliflight";

const DEG = 180 / Math.PI;
const R_EARTH = 6_371_000;

/** Round a place [rad]: its name, the circle (heli/nav.ts). */
export interface HeliTour {
  lat: number;
  lon: number;
  name: string;
  at: Tour;
}
/** what is asked of it: the place [°] — none: beside it, or before its nose when `facing` —, how far [m], which way, how high over the ground [m] */
export interface TourAsk {
  lat?: number;
  lon?: number;
  name?: string;
  r?: number;
  dir?: 1 | -1;
  facing?: boolean;
  over?: number;
}
/** the circles it flies [m]: the least, the most; the one of the wheel; close, its nose to the place */
export const TOUR = { least: 30, most: 5000, wide: 400, close: 60, over: 25 } as const;
/** a recovery stops no lower than this over the ground [m]; how hard it slows [m/s²] */
const STEADY = { over: 30, slow: 1.8 } as const;

/** Brought back to a still hover where it can stop, from any attitude: every hold let go, the full help on. What to say. */
function heliRecover(this: CameraController): string {
  const F = this.flownHeli();
  if (!F) return t("No helicopter flown");
  if (F.lost) return t("⇧X sets it down again where it took off.");
  const S = F.sensed();
  if (S.onGround) return t("Already on the ground");
  if (!S.power) return F.afcs.fall ? t("No engine: the autorotation flies itself, the stick turns it") : t("Its engines are off");
  const g = F.geodetic();
  const v = Math.hypot(S.ahead, S.right);
  const stop = (v * v) / (2 * STEADY.slow) / R_EARTH;
  const way = Math.atan2(F.state.v[0]!, F.state.v[1]!);
  const said = this.heliGo([
    {
      lat: g.lat + stop * Math.cos(way),
      lon: g.lon + (stop * Math.sin(way)) / Math.cos(g.lat),
      name: t("here"),
      hover: Math.max(Math.min(S.radar, 300), STEADY.over),
    },
  ]);
  return this.heliRun!.go ? t("Steadied: it slows to a still hover") : said;
}
/** Back where it took off — on its ship, wherever that now is. What to say. */
function heliHome(this: CameraController): string {
  const R = this.heliRun;
  // (left, not flown: its flight to a place says so)
  if (!R) return t("No helicopter flown");
  if (R.ship) return this.heliShip(R.ship);
  return this.heliGo([{ lat: R.home.lat, lon: R.home.lon, name: t("where it took off"), land: true }]);
}
/** To the nearest airfield, down on its runway. What to say. */
function heliField(this: CameraController): string {
  const F = this.flownHeli();
  if (!F) return t("No helicopter flown");
  const g = F.geodetic();
  const far = (f: { lat: number; lon: number }) => Math.hypot(...F.offsetTo(f.lat / DEG, f.lon / DEG));
  const list = runwaySitesNear(g.lat * DEG, g.lon * DEG, 300_000, 0).filter((f) => Number.isFinite(f.lat));
  const f = list.sort((a, b) => far(a) - far(b))[0];
  if (!f) return t("No airfield within 300 km");
  return this.heliGo([{ lat: f.lat / DEG, lon: f.lon / DEG, name: f.icao ?? f.name, land: true }]);
}
/** Round a place, on and on, until something else is asked; asked again with nothing said: let go. What to say. */
function heliTour(this: CameraController, ask?: TourAsk): string {
  const R = this.heliRun;
  const F = this.flownHeli();
  if (!R || !F) return t("No helicopter flown");
  if (R.tour && !ask) {
    this.heliGoOff();
    return t("The turn round the place let go");
  }
  if (F.lost) return t("⇧X sets it down again where it took off.");
  const S = F.sensed();
  if (S.onGround) return t("The autopilot holds it in flight only");
  if (!S.power) return t("Its engines are off");
  if (R.sys.failed.autopilot) return t("Its autopilot computers have failed: damped at the best");
  const o = ask ?? {};
  if ([o.lat, o.lon, o.r, o.over].some((x) => x !== undefined && !Number.isFinite(x)) || Math.abs(o.lat ?? 0) > 90)
    return t("The autopilot: a number is needed");
  const facing = !!o.facing;
  const r = Math.min(Math.max(o.r ?? (facing ? TOUR.close : TOUR.wide), TOUR.least), TOUR.most);
  const dir = o.dir === -1 ? -1 : 1;
  // (none told: beside it, the way it turns; its nose to it, before it)
  const to = S.heading + (facing ? 0 : (dir * Math.PI) / 2);
  const g = F.geodeticAt([r * Math.sin(to), r * Math.cos(to), 0]);
  const told = o.lat !== undefined && o.lon !== undefined;
  const at = told ? { lat: o.lat! / DEG, lon: o.lon! / DEG } : { lat: g.lat, lon: g.lon };
  const [e, n] = F.offsetTo(at.lat, at.lon);
  if (Math.hypot(e, n) > 100_000) return t("The autopilot: too far, a place within 100 km");
  this.heliGoOff();
  if (F.afcs.mode !== "gtc") this.heliMode("gtc");
  F.afcs.up = { hdg: null, ias: null, alt: null, vs: null, crht: null };
  const under = F.floorAt(e, n, Number.POSITIVE_INFINITY, []);
  const height =
    o.over !== undefined && under !== null ? under + Math.max(o.over, TOUR.over) : Math.max(heightNow(R), (under ?? 0) + TOUR.over);
  R.tour = { ...at, name: o.name ?? (told ? `${o.lat!.toFixed(3)}, ${o.lon!.toFixed(3)}` : ""), at: { r, dir, height, facing } };
  return this.heliApSay();
}
/** its skids' height over its flight's reference, as nav.ts tells heights [m] */
const heightNow = (R: HeliRun) => R.flight.sensed().height + R.flight.K.skids[0]![2];

/** Its turn round a place, a step: what its control system is asked. */
export function tourOn(R: HeliRun) {
  const T = R.tour;
  if (!T) return;
  const F = R.flight;
  const [east, north] = F.offsetTo(T.lat, T.lon);
  // (the relief under it and along its way for a dozen seconds: the circle followed, not the straight line)
  const v = tourSpeed(T.at);
  const from = Math.atan2(-north, -east);
  let floor = F.floorAt(0, 0, Number.POSITIVE_INFINITY, []);
  for (let k = 1; k <= 6; k++) {
    const a = from - (T.at.dir * k * 2 * v) / T.at.r;
    const h = F.floorAt(east + T.at.r * Math.cos(a), north + T.at.r * Math.sin(a), Number.POSITIVE_INFINITY, []);
    if (h !== null) floor = Math.max(floor ?? h, h);
  }
  // (relative to where the height of the turn is told: the flight's reference moves with it, the height does not — flight.ts reanchor)
  const [ve, vn] = [F.state.v[0]! - F.ref[0]!, F.state.v[1]! - F.ref[1]!];
  const off = F.sensed().heading - Math.atan2(ve, vn);
  const crab = Math.hypot(ve, vn) > 8 ? Math.atan2(Math.sin(off), Math.cos(off)) : 0;
  F.afcs.guide = tourStep(T.at, { east, north, height: heightNow(R), floor, crab });
}

/** what stands about it, told on squares so wide [m]: how many to a side of a piece read at once, how many pieces a frame */
const SEEK = { cell: 6, reach: 1300, tile: 20, step: 4 } as const;
const tileKey = (i: number, j: number) => (i + 5000) * 10_000 + j + 5000;
/** What stands about it within `reach`, read a few squares of 120 m a frame, the nearest first (all at once, a wood's 46 000 trees took 21 ms on
 *  the M1 Max, 27 Dec 2026): each square the highest top of its cells, in the flight's own frame. Whether all is read. */
function standsAbout(R: HeliRun, reach: number): boolean {
  const F = R.flight;
  const known = R.stands.at;
  // (its frame moved along with it: the squares read were the old one's)
  if (R.stands.from !== F.anchor) known.clear();
  R.stands.from = F.anchor;
  const s = F.state.p;
  const side = SEEK.cell * SEEK.tile;
  const [ci, cj] = [Math.floor(s[0]! / side), Math.floor(s[1]! / side)];
  const wide = Math.ceil(reach / side);
  let left: number = SEEK.step;
  for (let ring = 0; ring <= wide; ring++)
    for (let j = cj - ring; j <= cj + ring; j++)
      for (let i = ci - ring; i <= ci + ring; i++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== ring || known.has(tileKey(i, j))) continue;
        const mid = [(i + 0.5) * side, (j + 0.5) * side, s[2]!] as const;
        if (Math.hypot(mid[0] - s[0]!, mid[1] - s[1]!) > reach + side) continue;
        if (left-- === 0) return false;
        const g = new Float32Array(SEEK.tile * SEEK.tile).fill(Number.NEGATIVE_INFINITY);
        const at = (x: number, first: number) => Math.min(Math.max(Math.floor(x / SEEK.cell) - first * SEEK.tile, -1), SEEK.tile);
        for (const c of F.world.solids?.(F.anchor, mid, side * Math.SQRT1_2) ?? []) {
          const [x0, y0, , x1, y1, top] = c.box;
          for (let b = Math.max(at(y0, j), 0); b <= Math.min(at(y1, j), SEEK.tile - 1); b++)
            for (let a = Math.max(at(x0, i), 0); a <= Math.min(at(x1, i), SEEK.tile - 1); a++) {
              const k = b * SEEK.tile + a;
              if (top > g[k]!) g[k] = top;
            }
        }
        known.set(tileKey(i, j), g);
      }
  return true;
}

/** Down without engines: the clearest strip it can reach, sought again as it comes down (never over what is not known: its relief alone). */
export function stripOn(R: HeliRun) {
  const F = R.flight;
  const A = F.afcs;
  if (A.fall !== "glide") {
    if (!A.fall) A.strip = null;
    R.stands = { from: null, at: new Map(), plan: null, tried: 0 };
    return;
  }
  const S = F.sensed();
  const s = F.state.p;
  const known = R.stands.at;
  // (looked at once all about it is known — or low, with what is)
  if (!standsAbout(R, Math.min(SEEK.reach, 3 * S.radar + 400)) && !R.stands.plan && S.radar > 90) return;
  const wet = F.world.wet;
  const land = R.sys.sw.floats === 0;
  const { plan } = clearStrip(
    {
      ...{ height: S.radar, heading: S.heading, wind: [F.wind[0]!, F.wind[1]!] as const },
      floor(e, m) {
        const h = F.groundAt(e, m);
        if (h === null || !land || !wet) return h;
        const g = F.geodeticAt([e, m, 0]);
        return wet(g.lat, g.lon) ? null : h;
      },
      top(e, m) {
        const [i, j] = [Math.floor((s[0]! + e) / SEEK.cell), Math.floor((s[1]! + m) / SEEK.cell)];
        const [ti, tj] = [Math.floor(i / SEEK.tile), Math.floor(j / SEEK.tile)];
        return known.get(tileKey(ti, tj))?.[(j - tj * SEEK.tile) * SEEK.tile + i - ti * SEEK.tile] ?? null;
      },
    },
    R.stands.plan,
    R.stands.tried,
  );
  R.stands.tried += STRIP.tries;
  R.stands.plan = plan;
  A.strip = S.radar > plan.turn ? plan.first : plan.then;
}

/** Its protections, a step: what the ground ahead asks while its pilot flies it (its full help on, no place flown to). `list`: what stands about. */
export function shieldOn(c: CameraController, R: HeliRun, list: () => Collider[]) {
  const F = R.flight;
  const A = F.afcs;
  const on = c.s.heliProtect !== false;
  // (its exercise is the autorotation: the pilot's to fly)
  A.saves = on && c.heliTask?.task.id !== "autorotation";
  A.shield = null;
  if (!on || A.mode !== "gtc" || A.guide || A.fall || F.onGround || F.lost || F.wait > 0) return;
  // (no engine: its lever is what keeps its rotor turning, not a climb)
  if (!F.state.engines.some(Boolean)) return;
  const [ve, vn] = [F.state.v[0]! - F.ref[0]!, F.state.v[1]! - F.ref[1]!];
  const v = Math.hypot(ve, vn);
  if (v < KEEP.from) return;
  const [e, n] = [ve / v, vn / v];
  const s = F.state.p;
  const stands = list();
  A.shield = keepClear({
    ...{ v, height: heightNow(R) },
    ahead: (x) => F.floorAt(e * x, n * x, Number.POSITIVE_INFINITY, []),
    tops: (x) => topNear(stands, s[0]! + e * x, s[1]! + n * x, CLEAR.r),
  });
}
/** Whether they act now: a climb of their own, a speed held back. */
export const shielding = (R: HeliRun) => {
  const A = R.flight.afcs;
  return !!A.shield && (A.shield.climb > 0.3 || A.shield.speed < A.ahead + 0.5);
};

/** Its help as its pilot chose it, kept from one flight to the next: the level asked, or the next one (the key, the wheel). What to say. */
function heliHelp(this: CameraController, to?: AfcsMode): string {
  const R = this.heliRun;
  if (!R || !this.flownHeli()) return t("No helicopter flown");
  if (to !== undefined && !AFCS_MODES.includes(to)) return tf("No such mode: {0}", String(to));
  const said = this.heliMode(to);
  this.s.heliAssist = R.assist = R.flight.afcs.mode;
  return said;
}
/** The setting moved elsewhere (its panel, a save's), or its first frame: taken. */
export function helpOn(c: CameraController, R: HeliRun) {
  const want = c.s.heliAssist ?? "gtc";
  if (R.assist === want) return;
  R.assist = want;
  if (AFCS_MODES.includes(want) && R.flight.afcs.mode !== want) c.heliMode(want);
}
/** Its protections on or off: what to say. */
function heliGuard(this: CameraController, on = this.s.heliProtect === false): string {
  this.s.heliProtect = on;
  return on
    ? t("Protections on: it clears the ground ahead and lands itself without engines")
    : t("Protections off: the ground and the engines are yours to watch");
}
/** What it says of a turn. */
export const tourSay = (c: CameraController, T: HeliTour) => {
  const r = unitsFor(c.s).fAlt(T.at.r);
  return T.name ? tf("Round {0}, {1} away", T.name, r) : tf("Round this place, {0} away", r);
};

declare module "../controls" {
  interface CameraController {
    heliRecover: typeof heliRecover;
    heliHome: typeof heliHome;
    heliField: typeof heliField;
    heliTour: typeof heliTour;
    heliHelp: typeof heliHelp;
    heliGuard: typeof heliGuard;
  }
}
export function installHeliAids(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { heliRecover, heliHome, heliField, heliTour, heliHelp, heliGuard });
}
