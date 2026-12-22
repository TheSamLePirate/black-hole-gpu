// The flown drone's OSD (PLAN-DRONE-SIM-AAA DS2e): what an FPV pilot reads over his camera's picture, in the place and the
// short words of Betaflight's on-screen display — the spacecraft's HUD is not drawn while the drone is flown:
//  - top left the pack (its voltage, a cell's, the charge drawn), top right the throttle;
//  - top middle the flight mode (ACRO, ANGL, HOR, TURTLE — airmode written AIR in acro, as Betaflight does);
//  - the middle: in the FPV view, the crosshair and the artificial horizon (its roll, its pitch at the lens's scale);
//  - under the mode: DISARMED, or why it will not arm (Betaflight's flag names, the lowest first), or LOW BATTERY;
//  - bottom left the time armed, bottom right the height over its take-off and the speed across the ground.
// The pure part (`osdModel`) is the words; `DroneOsd` writes them into its DOM ten times a second at most, its horizon each frame.

import { ARMING_DISABLED_NAMES } from "../drone/fc/arming";
import type { PhotoMode } from "../drone/photo";
import { t } from "../i18n";
import { gapSign, raceTime } from "../drone/race";
import { el as h } from "./kit";
import { DroneMap } from "./drone-map";
import type { Units } from "./unitsys";

/** What the OSD reads of the drone (controller/droneflight.ts droneOsdState). */
export interface DroneOsdState {
  armed: boolean;
  /** the modes the controller flies in */
  angle: boolean;
  horizon: boolean;
  /** (DS13) ALT HOLD flying the throttle (ALTH on Betaflight's OSD); its switch on, waiting to engage (in the air) */
  altHold?: boolean;
  altHoldArmed?: boolean;
  airmode: boolean;
  crashFlip: boolean;
  /** why it will not arm: the arming-disabled flags set, lowest bit first (drone/fc/arming.ts reasons()) */
  reasons: readonly string[];
  /** the pack: its voltage [V], its cells, the charge drawn [mAh] */
  voltage: number;
  cells: number;
  usedMah: number;
  /** the throttle stick [0, 1] */
  throttle: number;
  /** (21 Dec 2026) its controller in Betaflight's 3D: the throttle signed about the stick's middle (calculateThrottlePercent) */
  throttle3d?: boolean;
  /** its height over where it took off [m], its speed across the ground [m/s] */
  heightM: number;
  groundMs: number;
  /** the time armed [s] */
  armedS: number;
  /** its roll and pitch [°] (right wing down, nose up: positive) */
  rollDeg: number;
  pitchDeg: number;
  /** each prop's health (DS4: 1 whole, under 1 chipped, 0 broken off) — none given: all whole */
  props?: ArrayLike<number>;
  /** (DS7) a photo drone's: its mode, its climb [m/s], its gimbal's tilt [°], its distance from its take-off [m], its pack [%]
   *  (its camera on its gimbal: the horizon held level) — absent: an FPV's */
  photo?: { mode: PhotoMode; climbMs: number; gimbalDeg: number; homeM: number; batteryPct: number };
  /** (DS8) the way home of a drone with a GPS (drone/airframe.ts hasGps): its distance across the ground [m], and where it lies
   *  from the nose [°, clockwise: 90 on the right] — Betaflight's home direction and distance; absent without a GPS */
  home?: { distM: number; relDeg: number };
  /** (DS10) the race flown (controller/dronerace.ts): waiting for its line, running, done; the lap (1…) of its laps, the lap's clock
   *  [s], the best lap and the last [s], the last against the best before it [s], the gate to pass (0 the line) of its gates, the
   *  demonstration flying — absent: no race */
  race?: {
    status: "wait" | "run" | "done";
    lap: number;
    laps: number;
    clock: number;
    best: number | null;
    last: number | null;
    delta: number | null;
    gate: number;
    gates: number;
    demo: boolean;
  };
  /** (DS10b) the lesson flown (controller/dronelesson.ts): its step (1…) of its steps, what it asks now, done and its marks out of
   *  100 — absent: none */
  lesson?: { step: number; steps: number; say: string; done: boolean; marks: number | null };
}

/** (DS7) a photo mode's OSD letters (a camera drone's own: C, N, S, ATTI) */
const PHOTO_OSD: Record<PhotoMode, string> = { slow: "C", normal: "N", sport: "S", atti: "ATTI" };

/** Betaflight's names of the arming-disabled flags the sim raises (armingDisableFlagNames, the OSD's warning). */
export const ARMING_NAMES: Readonly<Record<string, string>> = ARMING_DISABLED_NAMES;

/** A cell's voltage under which the OSD warns (Betaflight's vbat_warning_cell_voltage: 3.5 V). */
export const LOW_CELL_V = 3.5;

export interface OsdModel {
  mode: string;
  battery: string;
  cell: string;
  mah: string;
  throttle: string;
  /** the middle's line: null nothing to say */
  warning: string | null;
  /** the warning's weight: an alarm (blinking) or a plain status */
  alarm: boolean;
  time: string;
  height: string;
  speed: string;
  /** (DS8) the way home: its distance ("" without a GPS) and its arrow's turn from straight up [°] (null: none drawn) */
  homeDist: string;
  homeTurn: number | null;
  /** (DS10) the race's timing: its lap and clock ("" without a race), its line under (the best, the gate, the last lap's gap) */
  race: string;
  raceSub: string;
}

/** (DS10) The race's timing on the OSD: the lap and its clock to the hundredth, the best, the gate to pass, the last lap against the
 *  best. Pure. */
export function raceOsd(r: NonNullable<DroneOsdState["race"]>): { race: string; raceSub: string } {
  const best = r.best === null ? "" : `${t("BEST")} ${raceTime(r.best)}`;
  const gap = r.delta === null ? "" : `${gapSign(r.delta)}${raceTime(Math.abs(r.delta))}`;
  const demo = r.demo ? t("DEMO") : "";
  if (r.status === "wait") return { race: t("TO THE START GATE"), raceSub: [best, demo].filter(Boolean).join(" · ") };
  if (r.status === "done")
    return {
      race: `${t("FINISH")} ${raceTime(r.last ?? 0)}`,
      raceSub: [best, gap, demo].filter(Boolean).join(" · "),
    };
  // (the gate to pass shown 1…N, the line the N + 1st: its last)
  const g = r.gate === 0 ? r.gates : r.gate;
  return {
    race: `${t("LAP")} ${r.lap}/${r.laps}  ${raceTime(r.clock)}`,
    raceSub: [`${t("GATE")} ${g + 1 > r.gates ? t("LINE") : `${g + 1}/${r.gates}`}`, best, gap, demo].filter(Boolean).join(" · "),
  };
}

/** (DS10b) A lesson on the OSD, in the race's place: its step of its steps and what it asks (its course's gate to pass after it),
 *  then its marks. Pure. */
export function lessonOsd(l: NonNullable<DroneOsdState["lesson"]>, r?: DroneOsdState["race"]): { race: string; raceSub: string } {
  if (l.done) return { race: `${t("LESSON")} ${l.marks ?? 0}/100`, raceSub: "" };
  const gate = r && r.status === "run" ? `${t("GATE")} ${r.gate === 0 ? r.gates : r.gate}/${r.gates}` : "";
  return { race: `${t("LESSON")} ${l.step}/${l.steps}`, raceSub: [l.say, gate].filter(Boolean).join(" · ") };
}

/** (DS8) A distance on the OSD: metres (or feet) under a kilometre, then kilometres (or nautical miles) with two digits. Pure. */
export function osdDistance(m: number, u: Units): string {
  return m < 1000 ? `${Math.round(u.alt(m))}${u.altName}` : `${u.dist(m).toFixed(2)}${u.distName}`;
}

/** The OSD's words for a state, in the units shown (ui/unitsys.ts: metric unless imperial). Pure (tests/drone-osd.test.ts). */
/** (3D) Betaflight's OSD throttle in 3D (core.c calculateThrottlePercent): the stick [0, 1] past its middle's deadband (50 µs),
 *  in % of either half — negative, the motors reversed; 0 inside the deadband. */
export function throttlePercent3d(stick01: number): number {
  const ch = 2 * Math.max(0, Math.min(1, stick01)) - 1;
  const db = 0.1;
  const fr = ch > db ? (ch - db) / (1 - db) : ch < -db ? (ch + db) / (1 - db) : 0;
  return Math.trunc(fr * 100);
}

export function osdModel(st: DroneOsdState, u: Units): OsdModel {
  const cell = st.cells > 0 ? st.voltage / st.cells : 0;
  const mode = st.crashFlip ? "TURTLE" : st.altHold ? "ALTH" : st.angle ? "ANGL" : st.horizon ? "HOR" : st.airmode ? "AIR" : "ACRO";
  let warning: string | null = null;
  let alarm = false;
  if (!st.armed) {
    const why = st.reasons[0];
    warning = why ? `${t("ARM DISABLED")} ${ARMING_NAMES[why] ?? why}` : t("DISARMED");
    alarm = !!why;
  } else if (cell > 0 && cell < LOW_CELL_V) {
    warning = t("LOW BATTERY");
    alarm = true;
  } else if (st.altHoldArmed) {
    // (DS13: its switch on, not engaged yet — Betaflight waits for the throttle raised since arming)
    warning = t("ALT HOLD: THROTTLE UP TO ENGAGE");
  }
  // (DS4: a prop broken off, or chipped — the sim's own word, Betaflight has none: said after the arming's, an alarm when broken)
  const props = st.props ? Array.from(st.props) : [];
  const broken = props.filter((h) => h <= 0).length,
    chipped = props.filter((h) => h > 0 && h < 1).length;
  if (broken || chipped) {
    const said = broken
      ? `${t("PROP BROKEN")}${broken > 1 ? ` ×${broken}` : ""}`
      : `${t("PROP DAMAGED")}${chipped > 1 ? ` ×${chipped}` : ""}`;
    warning = warning ? `${warning} · ${said}` : said;
    alarm ||= broken > 0;
  }
  const s = Math.max(0, Math.floor(st.armedS));
  const P = st.photo;
  return {
    mode: P ? PHOTO_OSD[P.mode] : mode,
    battery: P ? `${P.batteryPct}%` : `${st.voltage.toFixed(1)}V`,
    cell: P ? `${st.voltage.toFixed(1)}V` : `${cell.toFixed(2)}V`,
    // (a photo drone: its distance from its take-off, its climb and its gimbal where an FPV shows its mAh and its throttle)
    mah: P ? `D ${Math.round(u.alt(P.homeM))}${u.altName}` : `${Math.round(st.usedMah)}MAH`,
    throttle: P
      ? `VS ${u.alt(P.climbMs) >= 0 ? "+" : ""}${u.alt(P.climbMs).toFixed(1)} · ${t("GIMBAL")} ${Math.round(P.gimbalDeg)}°`
      : st.throttle3d
        ? `3D THR ${throttlePercent3d(st.throttle)}`
        : `THR ${Math.round(Math.max(0, Math.min(1, st.throttle)) * 100)}`,
    warning,
    alarm,
    time: `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`,
    height: `${u.alt(st.heightM).toFixed(Math.abs(u.alt(st.heightM)) < 100 ? 1 : 0)}${u.altName}`,
    speed: `${Math.round(u.spd(st.groundMs))}${u.spdName}`,
    homeDist: st.home ? osdDistance(st.home.distM, u) : "",
    // (within 2 m of home, no way to point: Betaflight's arrow needs the home some metres off)
    homeTurn: st.home && st.home.distM >= 2 ? st.home.relDeg : null,
    ...(st.lesson ? lessonOsd(st.lesson, st.race) : st.race ? raceOsd(st.race) : { race: "", raceSub: "" }),
  };
}

/** The artificial horizon's line in the FPV view: its turn [°] (against the roll) and its drop [share of the half-height] for the
 *  pitch seen through a lens of vertical field `fovDeg`, its up-tilt `tiltDeg` raising the horizon. Pure. */
export function horizonLine(rollDeg: number, pitchDeg: number, fovDeg: number, tiltDeg: number): { turn: number; drop: number } {
  const d = Math.PI / 180;
  // (the horizon seen from a camera tilted up by `tilt` on a frame pitched by `pitch`: the line at −(pitch + tilt) off the axis)
  const a = -(pitchDeg + tiltDeg) * d;
  const drop = -Math.tan(a) / Math.tan((fovDeg * d) / 2);
  return { turn: -rollDeg, drop };
}

export class DroneOsd {
  readonly root = h("div", "dosd");
  private cells: Record<keyof OsdModel, HTMLElement> = {} as Record<keyof OsdModel, HTMLElement>;
  private warn = h("div", "dosd-warn");
  private cross = h("div", "dosd-cross");
  private horizon = h("div", "dosd-horizon");
  private home = h("div", "dosd-home");
  private homeArrow = h("span", "dosd-arrow");
  private homeDist = h("span", "dosd-homedist");
  private at = 0;
  shown = false;
  /** (DS13) its tactical map: in its right middle, full screen on M (ui/drone-map.ts) */
  readonly map: DroneMap;

  constructor() {
    this.root.dataset.testid = "drone-osd";
    this.root.hidden = true;
    const corner = (cls: string, keys: (keyof OsdModel)[]) => {
      const c = h("div", `dosd-c ${cls}`);
      for (const k of keys) {
        const e = h("span", `dosd-${k}`);
        this.cells[k] = e;
        c.append(e);
      }
      this.root.append(c);
    };
    corner("dosd-tl", ["battery", "cell", "mah"]);
    corner("dosd-tm", ["mode"]);
    (this.root.lastElementChild as HTMLElement).dataset.testid = "drone-osd-mode";
    corner("dosd-tr", ["throttle"]);
    corner("dosd-bl", ["time"]);
    corner("dosd-br", ["height", "speed"]);
    // (DS10: the race's timing, top middle under the bar)
    corner("dosd-rc", ["race", "raceSub"]);
    (this.root.lastElementChild as HTMLElement).dataset.testid = "drone-osd-race";
    this.warn.dataset.testid = "drone-osd-warn";
    this.cross.textContent = "─┼─";
    this.homeArrow.textContent = "↑";
    this.home.dataset.testid = "drone-osd-home";
    this.home.append(this.homeArrow, this.homeDist);
    this.root.append(this.horizon, this.cross, this.warn, this.home);
    this.map = new DroneMap(this.root);
    document.body.append(this.root);
  }

  show(on: boolean) {
    if (on === this.shown) return;
    this.shown = on;
    this.root.hidden = !on;
  }

  /** Its words (ten times a second at most) and, in the FPV view, its horizon (each call). `fpv`: the lens's vertical field and
   *  up-tilt [°], or null outside the FPV view (no crosshair nor horizon then). */
  update(now: number, st: DroneOsdState, u: Units, fpv: { fovDeg: number; tiltDeg: number } | null) {
    if (!this.shown) return;
    this.horizon.hidden = this.cross.hidden = !fpv;
    if (fpv) {
      // (DS7: a photo drone's camera on its gimbal — the horizon level, only its tilt raising or lowering it)
      const L = st.photo ? horizonLine(0, 0, fpv.fovDeg, fpv.tiltDeg) : horizonLine(st.rollDeg, st.pitchDeg, fpv.fovDeg, fpv.tiltDeg);
      const off = Math.abs(L.drop) > 1.2;
      this.horizon.hidden = off;
      if (!off) this.horizon.style.transform = `translateY(${(L.drop * 50).toFixed(2)}vh) rotate(${L.turn.toFixed(2)}deg)`;
    }
    if (now - this.at < 100) return;
    this.at = now;
    const m = osdModel(st, u);
    for (const k of Object.keys(this.cells) as (keyof OsdModel)[]) {
      const v = String(m[k] ?? "");
      if (this.cells[k].textContent !== v) this.cells[k].textContent = v;
    }
    const w = m.warning ?? "";
    if (this.warn.textContent !== w) this.warn.textContent = w;
    this.warn.classList.toggle("alarm", m.alarm);
    this.warn.hidden = !m.warning;
    // (DS8: the way home — an arrow turned from straight ahead, its distance)
    this.home.hidden = !m.homeDist;
    this.homeArrow.hidden = m.homeTurn === null;
    if (m.homeTurn !== null) this.homeArrow.style.transform = `rotate(${m.homeTurn.toFixed(0)}deg)`;
    if (this.homeDist.textContent !== m.homeDist) this.homeDist.textContent = m.homeDist;
    (this.cells.race.parentElement as HTMLElement).hidden = !m.race;
  }
}
