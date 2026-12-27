// What SOHO's launch does to the air about pad 36B (docs/PLAN-SOHO-AAA.md SO9d): the Atlas's flames, the smoke and the steam out of its bucket, the
// Castors' trail, the ice off its tank — src/launch/fx.ts's, a pure function of the date here: the visit pauses, goes back, jumps; the effects are
// then flown again from twenty seconds before the lift-off, in tenths of a second (a few milliseconds for a minute's climb).
import type { LaunchSound } from "../controller/launchcine";
import { type Flame, LaunchFx, type PadFlow } from "../launch/fx";
import type { V3 } from "../launch/layout";
import { dirToPad, type PadFrame, toPad } from "../launch/sites";
import { type LaunchBang, LaunchEar, loudAt } from "../launch/sound";
import { toBodyFixed } from "../system/our-surface";
import { bodyAxes, M_METRES, solarBody } from "../system/solar";
import { engineLevels, launchEvents, LAUNCH_MS, rocketState, sohoAscentLoaded } from "../system/soho-launch";
import { sceneOf } from "../system/soho";
import { air, RADIUS, SEQUENCE, srbAngle, STATION, stationX } from "./atlas";
import { GROUND_36 } from "./pad36";

/** The bucket throws the flames out to the north-north-east; what it cannot take comes back up round the launcher. */
export const FLOW_36: PadFlow = {
  srb: [
    { id: "bucket", at: [0, 16, GROUND_36 + 2.6], half: [4.4, 3, 2], dir: [0, 1, 0.2], fan: [42, 18], speed: 66 },
    { id: "front", at: [0, 5, -0.5], half: [3.4, 0.8, 0.5], dir: [0, 0.9, 0.12], fan: [60, 10], speed: 16, hole: true },
    { id: "back", at: [0, -3.8, 0.2], half: [3.4, 0.8, 0.3], dir: [0, -0.9, 0.08], fan: [50, 8], speed: 13, hole: true },
  ],
  ssme: [
    { id: "bucket", at: [0, 17, GROUND_36 + 2.2], half: [4.4, 3, 1.8], dir: [0, 1, 0.16], fan: [40, 14], speed: 52 },
    { id: "round", at: [0, 0.6, 0.2], half: [4.2, 3.6, 0.3], dir: [0, 0.9, 0.06], fan: [175, 8], speed: 9, hole: true },
  ],
  deck: { u: 0, e: 7.3, n: 4 },
  // (its deluge: along the bucket's lips)
  water: [
    { at: [-5.2, 6.8, 0.2], to: [-1.5, 3, -4] },
    { at: [5.2, 6.8, 0.2], to: [1.5, 3, -4] },
    { at: [-5.2, 2.8, 0.4], to: [-1, 0.5, -3.4] },
    { at: [5.2, 2.8, 0.4], to: [1, 0.5, -3.4] },
  ],
  sparks: [],
  drain: { at: [0, 18, GROUND_36 + 1], half: 4.5, way: 1, round: 7 },
  full: { srb: 2, ssme: 2.3 },
  size: 0.55,
  // (on the photographs, tungsten to a daylight film: cream near the flames, tan far off)
  fire: [1, 0.74, 0.47],
  trail: { wide: 0.42, behind: 15 },
  ice: [RADIUS.tank + 0.05, 0, STATION.thrust, STATION.isa - STATION.thrust],
};
export const ground36 = (e: number, n: number) => (Math.abs(e) < 7.3 && n < 3.8 && n > -46 ? 0 : GROUND_36);

/** the nozzles' exits in the probe's frame [m], their radius */
const NOZZLES: { p: V3; r: number; kind: "kero" | "castor"; size?: number }[] = [
  { p: [stationX(0), 1.78, 0], r: 0.6, kind: "kero", size: 1 },
  { p: [stationX(0), -1.78, 0], r: 0.6, kind: "kero", size: 1 },
  { p: [stationX(0.3), 0, 0], r: 0.6, kind: "kero", size: 0.29 },
  ...[0, 1, 2, 3].map((k) => ({
    p: [stationX(STATION.srb), RADIUS.srbAt * Math.cos(srbAngle(k)), RADIUS.srbAt * Math.sin(srbAngle(k))] as V3,
    r: 0.46,
    kind: "castor" as const,
  })),
];

/** The rocket in the pad's frame, `t` seconds from the lift-off: its probe's origin, its axes (nose, emblem's side, umbilicals'); null: gone. */
export function rocketOnPad(F: PadFrame<string>, t: number): { at: V3; ax: [V3, V3, V3]; h: number } | null {
  const time = sceneOf(LAUNCH_MS + t * 1e3);
  const R = rocketState(time);
  if (!R) return null;
  const A = bodyAxes(solarBody("earth")!, time);
  const own = (v: readonly number[]): V3 => [0, 1, 2].map((k) => v[0]! * A[k]![0]! + v[1]! * A[k]![1]! + v[2]! * A[k]![2]!) as V3;
  return {
    at: toPad(
      F,
      toBodyFixed("earth", R.X, time).map((x) => x * M_METRES),
    ),
    ax: R.axes.map((a) => dirToPad(F, own(a))) as [V3, V3, V3],
    h: R.h,
  };
}

export function flames36(F: PadFrame<string>, t: number): { flames: Flame[]; h: number } {
  const R = rocketOnPad(F, t);
  if (!R) return { flames: [], h: 0 };
  const L = engineLevels(t);
  const level = [L.booster, L.booster, L.sustainer, ...L.castors];
  const dir = R.ax[0].map((x) => -x) as V3;
  return {
    h: R.h + stationX(0),
    flames: NOZZLES.map(({ p, r, kind, size }, i) => ({
      at: [0, 1, 2].map((k) => R.at[k]! + R.ax[0][k]! * p[0] + R.ax[1][k]! * p[1] + R.ax[2][k]! * p[2]) as V3,
      dir,
      r,
      kind,
      size,
      level: Math.min(level[i]!, 1),
    })),
  };
}

/** the effects' first instant and their last [s from the lift-off]; the step they are flown again by */
export const FX_FROM = -20;
export const FX_TO = 420;
const STEP = 0.1;
/** The night's air: no record of it at hand; a light north-westerly, as the photographs' upright cloud allows [m/s, on the Earth's axes] */
const WIND = { from: 330, speed: 2.5 };

export class SohoLaunchFx {
  fx: LaunchFx | null = null;
  private t = 0;
  private wind: V3;
  /** how often the effects were flown again (the tests') */
  replays = 0;
  constructor(readonly F: PadFrame<string>) {
    const a = ((WIND.from + 180) * Math.PI) / 180;
    const la = Math.atan2(F.o[2], Math.hypot(F.o[0], F.o[1])),
      lo = Math.atan2(F.o[1], F.o[0]);
    const N = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)];
    const E = [-Math.sin(lo), Math.cos(lo), 0];
    this.wind = dirToPad(
      F,
      E.map((e, i) => WIND.speed * (e * Math.sin(a) + N[i]! * Math.cos(a))),
    );
  }
  private step(t: number) {
    const { flames, h } = flames36(this.F, t);
    this.fx!.step(
      {
        t,
        standing: t <= 0,
        deluge: t > -8 && t < 24,
        sparks: false,
        flames,
        wind: this.wind,
        air: air(Math.max(h, 0)).p / 101_325,
      },
      t - this.t,
    );
    this.t = t;
  }
  /** The effects at `t` seconds from the lift-off; null: before the engines, long after. */
  at(t: number): LaunchFx | null {
    if (!(t >= FX_FROM && t <= FX_TO) || !sohoAscentLoaded()) {
      this.fx = null;
      return null;
    }
    // (gone back, or jumped: flown again from the start)
    if (!this.fx || t < this.t - 1e-4 || t > this.t + 1.5) {
      this.fx = new LaunchFx(FLOW_36, ground36);
      this.t = FX_FROM;
      this.replays++;
    }
    for (let n = Math.ceil((t - this.t) / STEP); n > 1; n--) this.step(Math.min(this.t + STEP, t));
    if (t > this.t + 1e-6 || !this.fx.input) this.step(t);
    return this.fx;
  }
}

/** the past the ear is given when it is set down at an instant [s]: the sound of ten kilometres */
const HEARD = 32;
/** SOHO's launch as it is heard (launch/sound.ts): each instant when its sound arrives. Set down anywhere in the flight, as the visit jumps. */
export class SohoEar {
  private ear = new LaunchEar();
  private t = Number.NaN;
  constructor(readonly F: PadFrame<string>) {}

  private put(t: number) {
    const R = rocketOnPad(this.F, t);
    if (!R) return;
    const L = engineLevels(t);
    const a = Math.min(air(Math.max(R.h, 0)).rho / 1.225, 1);
    // (thirteen times less thrust than the Shuttle's, eleven decibels: its solids' crackle, its kerosene's roar)
    this.ear.step({
      t,
      at: R.at,
      srb: 0.24 * L.castors.reduce((x, y) => x + y, 0),
      ssme: 0.5 * L.booster + 0.1 * L.sustainer,
      air: a,
    });
    for (const [at, kind] of BANGS()) if (this.t < at && t >= at) this.ear.bang(kind, { t, at: R.at, air: a });
    this.t = t;
  }
  /** What an eye of the pad's frame hears at `t`; `along`: it flies with the rocket — a game's licence: heard, low, in air too thin to carry it. */
  at(t: number, eye: readonly number[]): LaunchSound | null {
    if (!(t > FX_FROM && t < FX_TO)) return null;
    if (!(t >= this.t && t < this.t + 1)) {
      this.ear.clear();
      this.t = t - HEARD;
      for (let u = t - HEARD; u < t; u += 0.25) this.put(u);
      // (what has banged before: not now)
      this.ear.takeAll(t);
    }
    this.put(t);
    const R = rocketOnPad(this.F, t);
    if (!R) return null;
    const to = (p: readonly number[]): V3 => [p[0]! - eye[0]!, p[1]! - eye[1]!, p[2]! - eye[2]!];
    const pad = Math.hypot(...eye);
    const water = t - pad / 340 > -8 && t - pad / 340 < 24 ? 0.5 * loudAt(pad, 1) : 0;
    const L = engineLevels(t);
    const dist = Math.hypot(...to(R.at));
    if (t > 12 && dist < 1500) {
      const a = Math.min(air(Math.max(R.h, 0)).rho / 1.225, 1);
      const k = Math.max(loudAt(dist, a), 0.2 * loudAt(dist, 1));
      return {
        dir: to(R.at),
        dist,
        srb: 0.24 * k * L.castors.reduce((x, y) => x + y, 0),
        ssme: k * (0.5 * L.booster + 0.1 * L.sustainer),
        dop: 1,
        lag: 0,
        aboard: false,
        water,
        bangs: this.ear.takeAll(t).map((kind) => ({ kind, level: k })),
      };
    }
    const H = this.ear.hear(eye, t);
    if (!H) return water ? { dir: to([0, 0, 0]), dist: pad, srb: 0, ssme: 0, dop: 1, lag: 0, aboard: false, water, bangs: [] } : null;
    return { dir: to(H.at), dist: H.dist, srb: H.srb, ssme: H.ssme, dop: H.dop, lag: H.lag, aboard: false, water, bangs: H.bangs };
  }
}
/** what bangs: the solids lit, let go; the booster package's bolts; the fairing's */
const BANGS = (): [number, LaunchBang][] => {
  const e = launchEvents();
  return [
    [SEQUENCE.castor12, "boosters"],
    [SEQUENCE.drop12, "separation"],
    [SEQUENCE.drop34, "separation"],
    ...(e
      ? ([
          [e.package, "separation"],
          [e.fairing, "separation"],
          [e.part, "separation"],
        ] as [number, LaunchBang][])
      : []),
  ];
};
