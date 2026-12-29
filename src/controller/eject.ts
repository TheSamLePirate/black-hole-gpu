// The CameraController — the F-35's ejection (docs/PLAN-GUERRE-AAA.md, W5; game/eject.ts its sequence and its physics). The handle
// pulled (the wheel's « Éjection », twice; ⇧⌫ twice; `__bh.camera.eject()`): the pilot out on his seat, the craft he leaves a wreck
// falling to its crash (game/wreckfall.ts — placed as the flown craft each frame: `puppet`), its controls cut; the eye first behind the
// craft — the seat's rocket leaving it, its flame —, then on the pilot (the free camera's subject view about « ejc:me ») down under his
// canopy to the ground or the sea. Landed: Sam's decision (1 Dec 2026) — « parachute, puis la roue » —: the wheel offers a craft of the
// fleet still flying to take over (`possess`); none: the debrief (the craft's loss, ejected). Drawn: the seat, the canopy, the pilot on
// the ground or in his raft (scripts/build-eject.ts), from the view's eye; the rocket's flame and smoke; the wreck's crash, its smoke
// rising; sent to the room with the fleet (the `wng` event, type « ejc »). (Methods installed on the controller's prototype.)

import { EJECT, type EjectMeshId, type Ejection, type EjectPhase, ejectStep, startEject } from "../game/eject";
import { fallStep, startFall, type WreckFall } from "../game/wreckfall";
import { airAt } from "../aero";
import { frameNow } from "../frameclock";
import { fleet } from "../fleet";
import { t, tr } from "../i18n";
import { cartToGeodetic, geodeticNormal, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { geoidN } from "../system/geoid-grid";
import { BAILOUT, onShip } from "../shuttle/bailout";
import { heightOverGround } from "../system/our-surface";
import { daysOf, solarBody } from "../system/solar";
import { M_METRES } from "../units";
import type { CameraController } from "../controls";
import type { Vec3 } from "../math/vec3";
import { weatherHere, type WeatherState } from "../weather";
import { steadyWind } from "../wind";
import { isOpenSea } from "./aborts";
import { bailFrame, type Bailing, bailOut } from "./bailout";
import { earthView } from "./netcraft";

/** The ejection under way: the pilot's, the wreck's, the moments of its story. */
export interface EjectRun {
  E: Ejection;
  wreck: WreckFall | null;
  /** the wreck's crash: where, when [s of the run] */
  crash: { p: Vec3; t: number } | null;
  /** the run's clock [s] (the craft's time) */
  t: number;
  /** the eye moved onto the pilot; the landing's outcome offered (the wheel, the debrief) */
  onPilot: boolean;
  offered: boolean;
  /** landed at [s of the run] */
  landedRun?: number;
  /** the handle pulled at: the height over the sea [m], the speed [m/s] — the debrief's */
  start: { alt: number; speed: number };
  /** the Space Shuttle's crew on its way out instead (controller/bailout.ts): `E` its commander, the last to go */
  bail?: Bailing;
  /** the commander's descent sped up */
  fast?: boolean;
}

declare module "../controls" {
  interface CameraController {
    /** the ejection under way (null: none) */
    ejection?: EjectRun | null;
    /** the handle's first pull [ms] (a second within 2 s fires it) */
    ejectArmed?: number;
    /** the landing's outcome, the page's (main.ts: the wheel of the fleet, or the debrief) */
    onEjectLanded?: ((water: boolean) => void) | null;
    eject: typeof eject;
    ejectArm: typeof ejectArm;
    ejectFrame: typeof ejectFrame;
    ejectEnd: typeof ejectEnd;
    ejectInfo: typeof ejectInfo;
    ejectShips: typeof ejectShips;
    ejectGlares: typeof ejectGlares;
  }
}

/** The handle pulled once (the wheel, ⇧⌫): armed for 2 s — a second pull fires it. Said; whether it fired. */
function ejectArm(this: CameraController): string | null {
  const now = frameNow();
  if (this.ejectArmed && now - this.ejectArmed < 2000) {
    this.ejectArmed = 0;
    return this.eject();
  }
  this.ejectArmed = now;
  return fleet.active === "shuttle" ? t("Bailout armed — once more to leave the orbiter") : t("Ejection armed — pull again to eject");
}

/** The handle pulled: why not (an A320 has no ejection seat; not near the Earth; ejected already), or null — the sequence under way. */
function eject(this: CameraController): string | null {
  if (fleet.active === "shuttle") return bailOut(this);
  if (this.ejection) return t("Already ejected");
  if (fleet.active !== "f35") return t("No ejection seat in this craft");
  const own = this.netOwn();
  if (!own) return t("Near the Earth only");
  const s = { p: own.p as Vec3, v: own.v as Vec3, fwd: own.fwd as Vec3, up: own.up as Vec3 };
  const onGround = !!this.rolling || !!this.ourLanded;
  const g0 = cartToGeodetic(WGS84_A, WGS84_F, s.p);
  this.ejection = {
    start: { alt: g0.h - geoidN(g0.lat, g0.lon), speed: Math.hypot(...s.v) },
    E: startEject(s),
    // (the craft left: falling to its crash — on the ground, it stays where it is)
    wreck: onGround ? null : startFall(s),
    crash: null,
    t: 0,
    onPilot: false,
    offered: false,
  };
  // (its controls cut: nothing flies it now — Lot S4 clears warAuto/aar/deckRun/trapRun/form/icpt too)
  this.clearAircraftModes();
  if (this.pilot.auto !== "none") this.pilot.setAuto(this.pilot.auto);
  this.pilot.auto = "none";
  this.pilot.throttle = this.pilot.engineNow = 0;
  const R = this.ejection;
  this.puppet = () => leftPose(this, R);
  // (the fleet's craft no longer led — their leader a wreck —: each wingman circling over the pilot at its height, 2.5 km out, as a
  // flight covers a downed pilot; said on the radio — and still flying when he lands, to be taken over from the wheel)
  const g = cartToGeodetic(WGS84_A, WGS84_F, s.p);
  const fix = { lat: (g.lat * 180) / Math.PI, lon: (g.lon * 180) / Math.PI };
  const covering = (this.wing?.list ?? []).filter((w) => w.alive && !w.jet.gnd && w.role !== "auto");
  for (const w of covering) {
    const a = cartToGeodetic(WGS84_A, WGS84_F, w.jet.p as Vec3);
    this.fleetOrder(w.k, {
      kind: "orbit",
      fix,
      radius: 2500,
      alt: Math.max(1000, Math.round(a.h - geoidN(a.lat, a.lon))),
      spd: w.jet.prof.id === "a320" ? 140 : 150,
      dir: 1,
    });
  }
  if (covering.length)
    this.onRadio?.(
      tr({ fr: "Éjection vue, on vous couvre, en orbite au-dessus", en: "Ejection seen — covering you, orbiting overhead" }),
      "wingman",
    );
  // (the eye behind the craft first: the seat leaving it, its rocket's flame)
  this.s.shipMount = "chase";
  this.onPilotMessage?.(t("EJECT — EJECT — EJECT"));
  return null;
}

/** Where the craft left is, for the controller that shows it: falling, or crashed — buried under its crater, or gone under the sea, nothing of it
 *  left to draw; its smoke tells it. Null: it stands where it was left. */
export function leftPose(c: CameraController, R: EjectRun) {
  const W = R.bail?.G ?? R.wreck;
  if (!W) return null;
  if (!W.end) return c.netPlaceEarth(W.p, W.v, W.fwd, W.up);
  // (the orbiter comes to rest where it is, the wreck where it ended)
  const at = R.bail ? W.p : W.end;
  const n = geodeticNormal(WGS84_A, WGS84_F, W.end);
  return c.netPlaceEarth([at[0] - n[0] * 60, at[1] - n[1] * 60, at[2] - n[2] * 60], [0, 0, 0], W.fwd, W.up);
}

/** The game's mean wind where someone falls, on the Earth's own axes [m/s]: under a canopy he drifts with it — the turbulence, the gusts are
 *  a craft's flown through the air, not his. The weather read once for the frame, where the first is. */
function fallWind(c: CameraController, height: (p: Vec3) => number): ((p: Vec3) => Vec3) | undefined {
  const s = c.s;
  if (!(s.wind > 0 || s.weather !== "fair")) return undefined;
  const days = daysOf(c.nowTime());
  let wx: WeatherState | null = null;
  return (p) => {
    const g = cartToGeodetic(WGS84_A, WGS84_F, p);
    const [lat, lon] = [(g.lat * 180) / Math.PI, (g.lon * 180) / Math.PI];
    wx ??= weatherHere(s, { body: "earth", lat, lon }, days, c.weatherReal, frameNow() / 1000);
    const [e, n] = steadyWind(wx.wind, Math.max(height(p), 0), lat, lon, days);
    const [sa, ca, so, co] = [Math.sin(g.lat), Math.cos(g.lat), Math.sin(g.lon), Math.cos(g.lon)];
    return [-so * e - sa * co * n, co * e - sa * so * n, ca * n];
  };
}

/** The environment the pilot falls through: the vertical (WGS84), the ground's and the sea's heights, the air — its wind, the game's. */
export function fallAir(c?: CameraController) {
  const atm = solarBody("earth")!.atmosphere;
  const geo = (p: Vec3) => cartToGeodetic(WGS84_A, WGS84_F, p);
  const height = (p: Vec3) => heightOverGround("earth", [p[0] / M_METRES, p[1] / M_METRES, p[2] / M_METRES] as Vec3);
  return {
    normal: (p: Vec3) => geodeticNormal(WGS84_A, WGS84_F, p),
    height,
    // (the barostat's: over the sea — the geoid's, CLAUDE.md)
    alt: (p: Vec3) => {
      const g = geo(p);
      return g.h - geoidN(g.lat, g.lon);
    },
    rho: (alt: number) => airAt(atm, Math.max(alt, 0)).rho,
    wind: c && fallWind(c, height),
    // (the sea under it: the ground there no higher than the sea's surface)
    water: (p: Vec3) => {
      const g = geo(p);
      return g.h - height(p) - geoidN(g.lat, g.lon) < 0.6;
    },
  };
}

/** A frame [s of the craft's time]: the pilot's fall, the wreck's; the eye onto the pilot once clear; landed, the outcome offered. */
function ejectFrame(this: CameraController, dt: number) {
  const R = this.ejection;
  if (!R || !(dt > 0)) return;
  if (R.bail) bailFrame(this, R, dt);
  else ejectFall(this, R, dt);
  // (the eye on the pilot: once clear of the craft — a second and a half —, the free camera's subject view behind him)
  if (!R.onPilot && (R.bail ? R.E.phase !== "aboard" && R.E.t > 2.5 : R.t > 1.6)) {
    R.onPilot = true;
    this.onEjectView?.();
  }
  // (landed: the outcome after three seconds — the wheel of the fleet, or the debrief)
  // (the pilot's clock stops with him: the wait counted on the run's)
  if (R.E.landedAt !== null) R.landedRun ??= R.t;
  if (R.landedRun !== undefined && !R.offered && R.t - R.landedRun > 3) {
    R.offered = true;
    this.onEjectLanded?.(R.E.water);
  }
}
/** The F-35's: its pilot's sequence, the wreck. */
function ejectFall(c: CameraController, R: EjectRun, dt: number) {
  R.t += dt;
  const env = fallAir(c);
  const entered: EjectPhase[] = ejectStep(R.E, dt, env);
  // (its controls still cut)
  c.pilot.throttle = c.pilot.engineNow = 0;
  if (R.wreck && !R.wreck.end && fallStep(R.wreck, dt, env.normal, env.height)) {
    R.crash = { p: [...(R.wreck.end ?? R.wreck.p)] as Vec3, t: R.t };
    c.onPilotMessage?.(R.wreck.broke ? t("The aircraft broke up in the air") : t("The aircraft crashed"));
  }
  for (const ph of entered) {
    if (ph === "main") {
      c.onPilotMessage?.(t("Canopy out"));
      // (a wingman watching: « good chute »)
      if (c.wing?.list.some((w) => w.alive))
        c.onRadio?.(tr({ fr: "Parachute ouvert, bon parachute !", en: "Good chute, good chute!" }), "wingman");
    }
    if (ph === "landed") c.onPilotMessage?.(R.E.water ? t("In the water — the raft out") : t("On the ground"));
  }
}

declare module "../controls" {
  interface CameraController {
    /** the eye moved onto the pilot (main.ts: the free camera's subject view on « ejc:me ») */
    onEjectView?: (() => void) | null;
  }
}

/** The ejection over (a craft of the fleet taken, a new flight): the wreck's placing let go, the eye back with the craft. */
function ejectEnd(this: CameraController) {
  // (the stretch of sea a glide with no runway was aimed at: no destination of the next flight)
  if (isOpenSea(this.entrySite)) this.entrySite = null;
  if (!this.ejection) return;
  this.ejection = null;
  this.puppet = null;
}

/** The ejection as the API and the tests read it: its phase, its times, where the pilot is (over the sea [m], over the ground), how
 *  fast he falls, the wreck's; null: none. */
function ejectInfo(this: CameraController) {
  const R = this.ejection;
  if (!R) return null;
  const E = R.E;
  const env = fallAir();
  const n = env.normal(E.p);
  const g = cartToGeodetic(WGS84_A, WGS84_F, E.p);
  return {
    phase: E.phase,
    t: Math.round(E.t * 100) / 100,
    alt: Math.round(env.alt(E.p) * 10) / 10,
    agl: Math.round(env.height(E.p) * 10) / 10,
    lat: (g.lat * 180) / Math.PI,
    lon: (g.lon * 180) / Math.PI,
    vz: Math.round((E.v[0] * n[0] + E.v[1] * n[1] + E.v[2] * n[2]) * 100) / 100,
    speed: Math.round(Math.hypot(...E.v) * 10) / 10,
    mainAt: E.mainAt,
    landedAt: E.landedAt,
    water: E.water,
    gPeak: Math.round(E.gPeak * 10) / 10,
    seatDown: E.seat?.down ?? null,
    wreck: R.wreck ? { falling: !R.wreck.end, broke: R.wreck.broke, t: Math.round(R.wreck.t * 10) / 10 } : null,
    crash: R.crash
      ? { t: Math.round(R.crash.t * 10) / 10, km: Math.round(Math.hypot(...R.crash.p.map((v, k) => v - E.p[k]!)) / 100) / 10 }
      : null,
    start: { alt: Math.round(R.start.alt), speed: Math.round(R.start.speed) },
    offered: R.offered,
    // (the Shuttle's crew: how many are out, down; the orbiter's glide)
    crew: R.bail
      ? {
          of: BAILOUT.crew,
          out: R.bail.gone,
          canopies: R.bail.crew.filter((q) => q.mainAt !== null).length,
          down: R.bail.crew.filter((q) => q.landedAt !== null).length,
          orbiter: Math.round(env.height(R.bail.G.p)),
        }
      : null,
  };
}

/** What a phase draws of the pilot: in his seat, under his canopy (filling from 0.8 s after it is out), landed or in his raft. */
export function ejectMesh(phase: EjectPhase, sinceMain: number | null, water: boolean, bail = false): EjectMeshId {
  if (bail) return phase === "landed" ? (water ? "bo-water" : "bo-ground") : sinceMain !== null && sinceMain > 0.8 ? "bo-chute" : "bo-fall";
  if (phase === "landed") return water ? "ej-water" : "ej-ground";
  if (sinceMain !== null && sinceMain > 0.8) return "ej-chute";
  return "ej-seat";
}

type EjectInstance = { id: EjectMeshId; rel: Vec3; axes: [Vec3, Vec3, Vec3]; hidden: boolean; far: boolean };

/** The ejection for the renderer, from the eye of `view` (the pilot's, a spectator's): the pilot (his seat, his canopy — swaying under
 *  it —, landed), the seat let go; and the room's others' (`remote`: their place, axes, phase, water). */
function ejectShips(this: CameraController, view: CameraController = this): EjectInstance[] {
  const R = this.ejection;
  const remote = [...this.remoteWings.values()].flatMap((W) => W.list.filter((w) => w.t === "ejc"));
  if (!R && !remote.length) return [];
  const E0 = earthView(view);
  if (!E0) return [];
  const toCam = (p: readonly number[]) => E0.toCam(E0.toHome([p[0]! - E0.p0[0]!, p[1]! - E0.p0[1]!, p[2]! - E0.p0[2]!] as Vec3));
  const dirCam = (d: readonly number[]) => {
    const v = E0.toCam(E0.toHome([d[0]!, d[1]!, d[2]!] as Vec3));
    const l = Math.hypot(...v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l] as Vec3;
  };
  const inst = (id: EjectMeshId, p: readonly number[], fwd: readonly number[], up: readonly number[], sway = 0): EjectInstance | null => {
    const rel = toCam(p);
    if (Math.hypot(...rel) > 15_000) return null;
    // (swaying under the canopy: the up tilted about the nose a few degrees)
    let u = [...up];
    if (sway) {
      const l = [up[1]! * fwd[2]! - up[2]! * fwd[1]!, up[2]! * fwd[0]! - up[0]! * fwd[2]!, up[0]! * fwd[1]! - up[1]! * fwd[0]!];
      u = up.map((x, k) => x * Math.cos(sway) + l[k]! * Math.sin(sway));
    }
    const left = [u[1]! * fwd[2]! - u[2]! * fwd[1]!, u[2]! * fwd[0]! - u[0]! * fwd[2]!, u[0]! * fwd[1]! - u[1]! * fwd[0]!];
    return { id, rel, axes: [dirCam(left), dirCam(u), dirCam(fwd)], hidden: false, far: true };
  };
  const out: EjectInstance[] = [];
  for (const E of R ? (R.bail?.crew ?? [R.E]) : []) {
    if (E.phase === "aboard") continue;
    const since = E.mainAt !== null ? E.t - E.mainAt : null;
    const sway = E.phase === "chute" ? 0.09 * Math.sin(1.25 * E.t) : 0;
    const a = inst(ejectMesh(E.phase, since, E.water, E.bail), E.p, E.fwd, E.up, sway);
    if (a) out.push(a);
    if (E.seat) {
      const b = inst("ej-seat0", E.seat.p, E.seat.fwd, E.seat.up);
      if (b) out.push(b);
    }
  }
  // (the orbiter's: its hatch gone, the pole out through it)
  const B = R?.bail;
  if (B?.hatch) {
    const h = inst("bo-hatch", B.hatch.p, B.hatch.fwd, B.hatch.up);
    if (h) out.push(h);
    const q = B.G.end || R!.t < BAILOUT.pole ? null : inst("bo-pole", onShip(B.G, [0, 0, 0]), B.G.fwd, B.G.up);
    if (q) out.push(q);
  }
  for (const w of remote) {
    const ph = (w.s?.[0] ?? 0) as number;
    const id: EjectMeshId = ph >= 3 ? ((w.s?.[1] ?? 0) > 0.5 ? "ej-water" : "ej-ground") : ph >= 2 ? "ej-chute" : "ej-seat";
    const a = inst(id, w.p, w.f, w.u);
    if (a) out.push(a);
  }
  return out;
}

/** The seat's rocket burning (its first 0.6 s): its flame under the seat — a white-orange glare, from the view's eye. */
function ejectGlares(this: CameraController, view: CameraController = this): { rel: Vec3; r: number; rgb: Vec3 }[] {
  const R = this.ejection;
  if (!R || R.E.t > EJECT.canopy + EJECT.rocket + 0.15 || R.E.t < EJECT.canopy) return [];
  const E0 = earthView(view);
  if (!E0) return [];
  const below = R.E.p.map((x, k) => x - R.E.up[k]! * 0.4);
  const rel = E0.toCam(E0.toHome([below[0]! - E0.p0[0]!, below[1]! - E0.p0[1]!, below[2]! - E0.p0[2]!] as Vec3));
  const k = 0.8 + 0.2 * Math.sin(R.E.t * 90);
  return [{ rel, r: 1.6, rgb: [30 * k, 22 * k, 10 * k] }];
}

export function installEject(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { eject, ejectArm, ejectFrame, ejectEnd, ejectInfo, ejectShips, ejectGlares });
}
