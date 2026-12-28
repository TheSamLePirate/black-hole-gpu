// The CameraController — the Space Shuttle's star trackers and its inertial units in flight (docs/PLAN-NAVETTE-HELICOPTERES.md, N34; the laws:
// src/shuttle/alignment.ts): the sky they look at — the game's hundred brightest stars, its Sun, its Moon, its Earth —, the items typed on
// SPEC 21 and SPEC 22, « align the platforms » in one order for the wheel, __bh and TARS, and the flight engineer who does it by itself.
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { t, tf } from "../i18n";
import type { PilotInput } from "../pilot";
import {
  ALIGN,
  type AlignIn,
  beginAlign,
  coarse,
  freshAlign,
  pairOf,
  setTracker,
  type Star,
  sizeOf,
  towardsStars,
  type TrackerMode,
  turnLeft,
  type V3,
  worstOf,
} from "../shuttle/alignment";
import { DAP_RATES } from "../shuttle/propulsion";
import { imusAt, move, type OrbiterState } from "../shuttle/systems";
import { NAMED_STARS } from "../skychart";
import { ourState } from "../system/our-side";
import { M_METRES } from "../units";
import type { Orbiter } from "./orbiter";

/** the computers' catalogue on orbit: the hundred brightest, by their rank */
export const CATALOGUE: readonly Star[] = [...NAMED_STARS]
  .sort((a, b) => a.mag - b.mag)
  .slice(0, 100)
  .map((s, k) => ({ id: k + 1, u: s.v.map((x) => x / Math.hypot(...s.v)) as V3 }));
/** the star's name by its number there; "": none */
const NAMES = [...NAMED_STARS].sort((a, b) => a.mag - b.mag).map((s) => s.name);
export const starName = (id: number) => NAMES[id - 1] ?? "";

/** no nearer than this to the Sun, the Moon, the Earth's edge [°] */
const KEEP = { sun: 30, moon: 12, earth: 12 } as const;

/** What the trackers have before them; null: no attitude to look along. */
export function skyFor(c: CameraController): Pick<AlignIn, "axes" | "stars" | "bright"> | undefined {
  const P = c.activePoseNow();
  if (!P) return undefined;
  const to = (id: "sun" | "moon" | "earth", keep: number, radius = 0) => {
    const d = ourState(id, P.t).pos.map((x, k) => x - P.X[k]!) as V3;
    const r = Math.hypot(...d);
    const u = d.map((x) => x / r) as V3;
    return { u, keep: keep + (radius ? (Math.asin(Math.min(radius / (r * M_METRES), 1)) * 180) / Math.PI : 0) };
  };
  return {
    axes: P.ax as V3[],
    stars: CATALOGUE,
    bright: [to("sun", KEEP.sun), to("moon", KEEP.moon), to("earth", KEEP.earth, 6.371e6)],
  };
}

const TRACK: TrackerMode[] = ["test", "star", "target", "break", "idle"];
/** An item of the units' page (SPEC 21) or the trackers' (SPEC 22): whether the game does it. */
export function alignItem(S: OrbiterState, page: "imu" | "trk", n: number, v?: number): boolean {
  const A = (S.align ??= freshAlign());
  if (page === "imu") {
    if (v !== undefined) return false;
    if (n >= 10 && n <= 12) A.units[n - 10] = !A.units[n - 10];
    else if (n === 16) return beginAlign(A, CATALOGUE) === null;
    else if (n === 17) A.turning = 0;
    else return false;
    return true;
  }
  if (n >= 1 && n <= 10 && v === undefined) setTracker(A, ((n - 1) % 2) as 0 | 1, TRACK[Math.floor((n - 1) / 2)]!);
  else if (n === 11 || n === 12) {
    if (v === undefined || v < 0 || v > CATALOGUE.length) return false;
    A.trackers[n - 11]!.want = Math.round(v);
  } else if ((n === 15 || n === 16) && v === undefined) A.trackers[n - 15]!.open = !A.trackers[n - 15]!.open;
  else if (n === 20 && v === undefined) A.table = [];
  else return false;
  return true;
}

/** Whether the ship cannot turn to the stars by itself: docked, an autopilot or a hold flying it, its arm at work, its orbital autopilot in
 *  free drift or by pulses. */
const heldBy = (c: CameraController): boolean =>
  !c.pilot.sas ||
  c.shuttleProp.dap.rot.includes("pulse") ||
  !!c.docked ||
  c.pilot.auto !== "none" ||
  c.pilot.hold !== "none" ||
  c.arm.approach ||
  c.arm.state.load === "arm" ||
  !!c.arm.state.task;
/** The order let go; whether it was under way. */
export function alignRelease(c: CameraController): boolean {
  const was = c.orbiter.aligning;
  c.orbiter.aligning = false;
  c.orbiter.toStars = null;
  return was;
}
/** Each frame, before the autopilot's step: the ship turned to the two stars asked and held there, through its stick; a hand on it takes it
 *  back. */
export function starSteer(c: CameraController, inp: PilotInput) {
  const O = c.orbiter;
  if (!O.toStars) return;
  if (!O.aligning || O.phase !== "orbit") {
    O.toStars = null;
    return;
  }
  if (inp.pitch || inp.yaw || inp.roll) {
    alignRelease(c);
    c.onPilotMessage?.(t("Star trackers: the ship is yours again; two stars will do as they pass"));
    return;
  }
  const P = c.activePoseNow();
  if (!P || heldBy(c)) {
    O.toStars = null;
    return;
  }
  const e = turnLeft(P.ax as V3[], O.toStars);
  const D = Math.PI / 180;
  const vern = c.shuttleProp.dap.jets === "vern";
  const R = DAP_RATES[c.shuttleProp.dap.set];
  const most = (vern ? R.vern : R.pri) * D;
  const far = sizeOf(e);
  // (the stick's share: a rate that falls as it comes, none within half a degree)
  const k = far < 0.5 * D ? 0 : Math.min(1, (0.12 * far) / most) / far;
  // (a turn about its left lowers the nose, about its top turns it left)
  Object.assign(inp, { pitch: -e[0] * k, yaw: -e[1] * k, roll: e[2] * k });
}

/** The platforms set right by the stars, in one order (the wheel, __bh, TARS): the doors, the trackers, the ship turned to two stars if
 *  nothing else flies it, then the platforms turned once both are in the table. What is said. */
function orbiterAlign(this: CameraController): string {
  if (fleet.active !== "shuttle") return t("Star trackers: the Space Shuttle's");
  const X = this.orbiter.state;
  if (this.orbiter.phase !== "orbit") return t("Star trackers: on orbit only");
  const A = (X.align ??= freshAlign());
  if (A.turning > 0) return t("Inertial units: being set right by the stars");
  if (this.orbiter.aligning) {
    alignRelease(this);
    return t("Star trackers: the order let go");
  }
  if (pairOf(A, CATALOGUE) && beginAlign(A, CATALOGUE) === null) return t("Inertial units: turned onto two stars, a minute");
  const lost = worstOf(A, imusAt(X, this.orbiter.power)) > ALIGN.lost;
  if (lost) coarse(A);
  watchStars(X);
  this.orbiter.aligning = true;
  const S = heldBy(this) ? undefined : skyFor(this);
  this.orbiter.toStars = S ? towardsStars(S.axes, S.stars, S.bright) : null;
  const first = lost ? `${t("Inertial units far off: two stars first taken in the crew's sight")}. ` : "";
  return (
    first +
    (this.orbiter.toStars
      ? t("Star trackers: the ship turns to two stars, then the inertial units onto them")
      : t("Star trackers: looking for two stars as they pass; the inertial units follow by themselves"))
  );
}
/** the doors open, both trackers on the stars */
function watchStars(X: OrbiterState) {
  const A = (X.align ??= freshAlign());
  for (const k of ["y-switch", "z-switch", "sys1-switch"]) move(X, `mechanical/star-tracker-${k}`, 1);
  for (const k of [0, 1] as const) if (A.trackers[k].mode === "idle") setTracker(A, k, "star");
}
/** Each frame on orbit: the order given carried through; the flight engineer's own round, when a unit has drifted enough. */
export function alignWatch(c: CameraController, engineer: boolean) {
  const O = c.orbiter;
  const A = O.state.align;
  if (!A) return;
  if (O.phase !== "orbit") {
    alignRelease(c);
    return;
  }
  const due = engineer && worstOf(A, imusAt(O.state, O.power)) > ALIGN.asks;
  if (engineer) watchStars(O.state);
  if ((due || O.aligning) && A.turning === 0 && pairOf(A, CATALOGUE) && beginAlign(A, CATALOGUE) === null) {
    alignRelease(c);
    const [a, b] = A.table;
    c.onPilotMessage?.(tf("Inertial units: turned onto {0} and {1}", t(starName(a!.id)), t(starName(b!.id))));
  }
}
/** What __bh and TARS read of it. */
export function alignInfo(O: Orbiter) {
  const A = O.state.align ?? freshAlign();
  return {
    misalignment: Math.round(worstOf(A, imusAt(O.state, O.power)) * 1000) / 1000,
    looking: O.aligning,
    turning: Math.round(A.turning),
    since: A.since === null ? null : Math.round(A.since),
    trackers: A.trackers.map((T) => ({ mode: T.mode, star: T.id ? starName(T.id) : null, status: T.status || "ok" })),
    table: A.table.map((s) => starName(s.id)),
  };
}

declare module "../controls" {
  interface CameraController {
    orbiterAlign: typeof orbiterAlign;
  }
}
export function installStarTrack(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { orbiterAlign });
}
