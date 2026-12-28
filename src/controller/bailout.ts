// The CameraController — the Space Shuttle left in flight by its crew (docs/PLAN-NAVETTE-HELICOPTERES.md, N24; src/shuttle/bailout.ts its glide
// and its order, src/game/eject.ts each one's fall): no runway within its glide, under 9 km — the hatch blown, the pole out, the seven gone
// one after another, the commander (the player) the last, then their parachutes to the sea or the ground; the orbiter goes on alone. The
// same handle as the F-35's ejection (⇧⌫ twice, the wheel, TARS, `__bh.camera.eject()`), the same run (controller/eject.ts EjectRun), its
// view and its debrief. Heading for no runway on its autopilot, the crew goes by itself; flown by hand, it is told. (Its method, installed.)
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { type Ejection, ejectStep, freeFall, type Tumbling } from "../game/eject";
import { t, tf } from "../i18n";
import { onShip, aboard, BAILOUT, type Glide, glideStep, HATCH, startGlide, startJump } from "../shuttle/bailout";
import { cartToGeodetic, geodeticNormal, WGS84_A, WGS84_F } from "../system/ellipsoid";
import { geoidN } from "../system/geoid-grid";
import { unitsFor } from "../ui/unitsys";
import { isOpenSea } from "./aborts";
import { type EjectRun, fallAir } from "./eject";

type V3 = [number, number, number];

/** The crew's way out: the orbiter's glide, the seven — the commander the last —, how many are gone, the hatch falling. */
export interface Bailing {
  G: Glide;
  crew: Ejection[];
  gone: number;
  hatch: Tumbling | null;
}
/** the commander's descent sped up from so long under the canopy [s], down to this height [m]: ten minutes otherwise */
const FAST = { after: 15, k: 8, above: 120 } as const;

/** Why the crew cannot leave now; null: it can. */
export function bailRefused(c: CameraController): string | null {
  if (fleet.active !== "shuttle") return t("Bail out: the Space Shuttle's crew only");
  if (c.pads.on || c.ascent || fleet.stack) return t("Bail out: once the tank is gone, in the glide");
  if (c.rolling || c.ourLanded) return t("Bail out: on the ground, the crew leaves by its hatch");
  const own = c.netOwn();
  if (!own) return t("Near the Earth only");
  const u = unitsFor(c.s);
  const env = fallAir();
  if (env.alt(own.p as V3) > BAILOUT.top) return tf("Bail out: under {0} only", u.fAlt(BAILOUT.top));
  if ((c.airFlight.last?.speed ?? 0) > BAILOUT.fast) return tf("Bail out: under {0} only", u.fSpd(BAILOUT.fast));
  if (env.height(own.p as V3) < BAILOUT.floor) return tf("Bail out: too low for all seven, over {0} only", u.fAlt(BAILOUT.floor));
  return null;
}

/** The hatch blown: why not, or null — the crew on its way out. */
export function bailOut(c: CameraController): string | null {
  if (c.ejection) return t("The crew is already on its way out");
  const no = bailRefused(c);
  if (no) return no;
  const own = c.netOwn()!;
  const s = { p: own.p as V3, v: own.v as V3, fwd: own.fwd as V3, up: own.up as V3 };
  const G = startGlide(s);
  const crew = Array.from({ length: BAILOUT.crew }, () => aboard(G));
  const R: EjectRun = {
    start: { alt: fallAir().alt(s.p), speed: Math.hypot(...s.v) },
    E: crew[BAILOUT.crew - 1]!,
    wreck: null,
    crash: null,
    t: 0,
    onPilot: false,
    offered: false,
    bail: { G, crew, gone: 0, hatch: null },
  };
  c.ejection = R;
  c.clearAircraftModes();
  c.pilot.auto = "none";
  c.pilot.throttle = c.pilot.engineNow = 0;
  c.entryRun = null;
  // (placed as it glides; at the sea, gone under it)
  c.puppet = () => {
    const n = G.end ? geodeticNormal(WGS84_A, WGS84_F, G.end) : null;
    return n
      ? c.netPlaceEarth([G.p[0] - n[0] * 60, G.p[1] - n[1] * 60, G.p[2] - n[2] * 60], [0, 0, 0], G.fwd, G.up)
      : c.netPlaceEarth(G.p, G.v, G.fwd, G.up);
  };
  // (the eye off its left side, where the hatch is and where they fall)
  c.s.shipMount = "around";
  Object.assign(c.outside, { yaw: 62, pitch: 4, dist: 48 });
  c.onPilotMessage?.(t("BAIL OUT — BAIL OUT — BAIL OUT"));
  c.onRadio?.(`${t("Houston copies the bailout: the rescue aircraft are on their way")}.`, "mission");
  return null;
}

/** A frame of it [s of the craft's time]. */
export function bailFrame(c: CameraController, R: EjectRun, dt: number) {
  const B = R.bail!;
  const { G } = B;
  const env = fallAir(c);
  const E = R.E;
  const under = E.mainAt !== null && E.landedAt === null && E.t - E.mainAt > FAST.after && env.height(E.p) > FAST.above;
  const step = dt * (under ? FAST.k : 1);
  if (under && !B.crew.some((q) => q.phase === "aboard") && !R.fast) {
    R.fast = true;
    c.onPilotMessage?.(t("Under the canopy: the time sped up, down to the surface"));
  }
  R.t += dt;
  c.pilot.throttle = c.pilot.engineNow = 0;
  if (!G.end && glideStep(G, step, env)) {
    R.crash = { p: [...G.p], t: R.t };
    c.onPilotMessage?.(env.water(G.p) ? t("The orbiter is in the sea") : t("The orbiter crashed"));
  }
  if (!B.hatch && R.t >= BAILOUT.hatch) {
    const l = onShip(G, [HATCH[0] + 1, HATCH[1], HATCH[2]]).map((x, k) => x - onShip(G, HATCH)[k]!);
    B.hatch = { p: onShip(G, HATCH), v: G.v.map((x, k) => x + 14 * l[k]!) as V3, fwd: [...G.fwd], up: [...G.up], down: false };
    c.onPilotMessage?.(t("Side hatch blown"));
  }
  // (one let go this very frame is where the orbiter is at its end: it moves from the next)
  else if (B.hatch) freeFall(B.hatch, step, env);
  const before = B.gone;
  // (the next one gone in his turn; the surface near, at once)
  while (B.gone < BAILOUT.crew && (R.t >= BAILOUT.first + B.gone * BAILOUT.pace || (env.height(G.p) < 400 && R.t > BAILOUT.pole))) {
    B.crew[B.gone] = startJump(G);
    B.gone++;
    if (B.gone === BAILOUT.crew) R.E = B.crew[BAILOUT.crew - 1]!;
    c.onPilotMessage?.(
      B.gone < BAILOUT.crew ? tf("{0} of {1} out", B.gone, BAILOUT.crew) : t("The commander is out: the orbiter is empty"),
    );
  }
  for (const [i, q] of B.crew.entries()) {
    if (q.phase === "aboard") {
      q.p = onShip(G, HATCH);
      q.v = [...G.v];
      continue;
    }
    if (i >= before) continue;
    for (const ph of ejectStep(q, step, env)) {
      if (i !== BAILOUT.crew - 1) continue;
      if (ph === "main") c.onPilotMessage?.(t("Canopy out"));
      if (ph === "landed") c.onPilotMessage?.(q.water ? t("In the water — the raft out") : t("On the ground"));
    }
  }
}

/** Whether a place `d` [m] away is beyond an orbiter's glide from `h` over it [m]: at best some five times as far as high. */
export const beyondGlide = (d: number, h: number) => d > 5.2 * Math.max(h, 0) + 2_000;

/** Its autopilot heading for no runway, or for one its glide no longer reaches, low and slow enough: the crew told — then gone, flown by the
 *  autopilot. Each frame of its flight. */
export function bailWatch(c: CameraController) {
  const site = c.entryRun?.site;
  if (c.ejection || !site || !c.entryRun || c.entryRun.phase !== "glide" || c.rolling) return;
  const own = c.netOwn();
  if (!own) return;
  const g = cartToGeodetic(WGS84_A, WGS84_F, own.p as V3);
  const h = g.h - geoidN(g.lat, g.lon);
  if (h > 11_000) return;
  const D = Math.PI / 180;
  const d = Math.hypot(g.lat - site.lat * D, (g.lon - site.lon * D) * Math.cos(g.lat)) * WGS84_A;
  // (its height over that runway: its approach's own)
  if (!isOpenSea(site) && !beyondGlide(d, c.entryRun.app?.hp ?? h - (site.elev ?? 0))) return;
  if (!c.entryRun.told) {
    c.entryRun.told = true;
    c.onRadio?.(`${t("No runway ahead: bail out under nine kilometres")}.`, "mission");
  }
  if (h < 8_400 && c.pilot.auto === "entry" && !bailRefused(c)) bailOut(c);
}
