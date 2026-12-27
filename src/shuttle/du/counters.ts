// The Shuttle's counters (docs/PLAN-NAVETTE-HELICOPTERES.md, N21): the lit figures behind twelve small windows of its flight deck — the
// event timers (F7, A4), the mission's clocks (O3, A4), the radar's range and range rate (A2), the arm's position, attitude and joints (A8),
// the quantity left in its orbital and thrusters' tanks (O3) —, seven segments a figure, drawn as strips of one cell of the displays' atlas
// (scripts/build-shuttle-cockpit.py COUNTERS).

import type { DuDisplay } from "../../a320/du/set";
import { ARM } from "../arm";
import { figureLevels } from "../decklights";
import { type ArmState, endOf } from "../armdrive";

import { radarHolds } from "../radios";
import { radioWorld } from "../systems";
import { eventText, missionText } from "../timers";
import type { MedsData } from "./data";

const S = "fdm/jsbsim/systems/";
const D = 180 / Math.PI;
const INCH = 39.3701;
export type Strips = Record<string, readonly [number, number, number, number]>;

/** a figure's lit segments: a top, b and c right, d bottom, e and f left, g middle */
const LIT: Record<string, string> = {
  ...{ "0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc", "5": "afgcd", "6": "afgedc", "7": "abc" },
  ...{ "8": "abcdefg", "9": "abcdfg", "-": "g", " ": "" },
};
/** How wide a text is in figures: a colon, a point take less. */
const wide = (c: string) => (c === ":" ? 0.45 : c === "." ? 0.25 : 1);
export const textWidth = (s: string) => [...s].reduce((w, c) => w + wide(c), 0);

type Pen = Pick<
  CanvasRenderingContext2D,
  "beginPath" | "moveTo" | "lineTo" | "closePath" | "fill" | "fillStyle" | "fillRect" | "globalAlpha"
>;
/** The text in seven segments, to the right of the box: the unlit ones a shadow, as behind a real window. */
export function sevenSegments(x: Pen, s: string, X: number, Y: number, W: number, H: number, figures: number, level = 1) {
  const h = H * 0.74;
  const w = Math.min((0.96 * W) / Math.max(textWidth(s), figures), h * 0.72);
  const t = Math.min(h * 0.13, w * 0.2);
  let px = X + W - w * textWidth(s) - 0.02 * W;
  const y0 = Y + (H - h) / 2;
  const bar = (x0: number, y: number, x1: number, y1: number) => {
    // (a bar with its ends cut at 45°, along x or y)
    const k = t / 2;
    x.beginPath();
    if (y === y1) {
      x.moveTo(x0, y);
      x.lineTo(x0 + k, y - k);
      x.lineTo(x1 - k, y - k);
      x.lineTo(x1, y);
      x.lineTo(x1 - k, y + k);
      x.lineTo(x0 + k, y + k);
    } else {
      x.moveTo(x0, y);
      x.lineTo(x0 + k, y + k);
      x.lineTo(x0 + k, y1 - k);
      x.lineTo(x0, y1);
      x.lineTo(x0 - k, y1 - k);
      x.lineTo(x0 - k, y + k);
    }
    x.closePath();
    x.fill();
  };
  x.fillStyle = `rgb(${[255, 150, 40].map((c) => Math.round(c * level)).join(", ")})`;
  for (const c of s) {
    const cw = w * wide(c);
    if (c === ":" || c === ".") {
      x.globalAlpha = 1;
      const q = t * 1.1;
      if (c === ":") for (const k of [0.3, 0.7]) x.fillRect(px + cw / 2 - q / 2, y0 + h * k - q / 2, q, q);
      else x.fillRect(px + cw / 2 - q / 2, y0 + h - q, q, q);
    } else {
      const lit = LIT[c] ?? "";
      const [l, r, a, m, b] = [px + w * 0.17, px + w * 0.83, y0 + t / 2, y0 + h / 2, y0 + h - t / 2];
      const g = t * 0.12;
      for (const [k, x0, y, x1, y1] of [
        ["a", l + g, a, r - g, a],
        ["b", r, a + g, r, m - g],
        ["c", r, m + g, r, b - g],
        ["d", l + g, b, r - g, b],
        ["e", l, m + g, l, b - g],
        ["f", l, a + g, l, m - g],
        ["g", l + g, m, r - g, m],
      ] as const) {
        x.globalAlpha = lit.includes(k) ? 1 : 0.07;
        bar(x0, y, x1, y1);
      }
    }
    px += cw;
  }
  x.globalAlpha = 1;
}

const fixed = (v: number, d: number, n: number) => {
  const s = v.toFixed(d);
  return s.length > n + (d ? 1 : 0) ? v.toFixed(0) : s;
};

/** The radar's range in thousands of feet, its rate [ft/s] (closing negative), its antenna out on a target: panel A2's two windows. */
export function radarTexts(range: number | null, rdot: number): [string, string] {
  if (range === null) return ["", ""];
  const kft = range / 1000;
  return [fixed(kft, kft < 10 ? 3 : 2, 4), fixed(rdot, Math.abs(rdot) < 100 ? 1 : 0, 4)];
}

/** its shoulder on the orbiter's drawings [in] (Xo to the tail, Zo up), where ARM.out is here */
const SHOULDER = { x: 679.5, z: 444.77 } as const;
/** The arm's three windows by panel A8's PARAMETER and JOINT: its hand's place [in] as the crew reads it — X back from ahead of the nose,
 *  and Z up, both negative, Y to starboard: −1 256, −108, −444 over its cradles —, its attitude, a joint, its speed [ft/s], its turn [°/s],
 *  its joints' temperatures — kept warm: one. */
export function armTexts(A: ArmState, parameter: number, joint: number): [string, string, string] {
  if (!A.power) return ["", "", ""];
  const e = endOf(A);
  const three = (v: readonly number[], d: number): [string, string, string] =>
    v.map((x) => fixed(Object.is(x, -0) ? 0 : x, d, 5)) as [string, string, string];
  switch (parameter) {
    case 0:
      return ["-888", "-888", "-888"];
    case 2: {
      const pitch = Math.asin(Math.max(-1, Math.min(1, e.dir[1]))) * D;
      const yaw = Math.atan2(-e.dir[0], -e.dir[2]) * D;
      const flat = Math.hypot(e.dir[0], e.dir[2]) || 1;
      const side = [-e.dir[2] / flat, 0, e.dir[0] / flat];
      const roll = Math.asin(Math.max(-1, Math.min(1, e.up[0] * side[0]! + e.up[2] * side[2]!))) * D;
      return three([pitch, yaw, roll], 1);
    }
    case 3:
      return ["", fixed(A.q[Math.min(joint, 5) as 0], 1, 5), ""];
    case 4:
      return three([-A.v[2] * 3.28084, -A.v[0] * 3.28084, -A.v[1] * 3.28084], 2);
    case 5:
      return three([A.w[0], A.w[1], A.w[2]], 2);
    case 6:
    case 7:
      return ["", "72", ""];
    default:
      return three([-(SHOULDER.x + (ARM.out[2] - e.at[2]) * INCH), -e.at[0] * INCH, -(SHOULDER.z + (e.at[1] - ARM.out[1]) * INCH)], 0);
  }
}

/** Panel O3's quantities [%]: each tank's, by its selector's place (0 RCS OXID, 1 RCS FUEL, 2 LOWEST, 3 OMS OXID, 4 OMS FUEL). */
export function quantityTexts(tanks: MedsData["tanks"], sel: number): [string, string, string] {
  const p = (k: keyof MedsData["tanks"]) => String(Math.round(100 * tanks[k].share));
  // (its oxidizer and its fuel are drawn together: one figure for both; « LOWEST »: the lower of a side's)
  const low = (a: keyof MedsData["tanks"], b: keyof MedsData["tanks"]) => p(tanks[a].share <= tanks[b].share ? a : b);
  if (sel === 2) return [low("rcsL", "omsL"), p("rcsF"), low("rcsR", "omsR")];
  return sel > 2 ? [p("omsL"), "", p("omsR")] : [p("rcsL"), p("rcsF"), p("rcsR")];
}

/** All the windows' texts, by their strip's name; a window without its power, or its breaker, is dark. */
export function counterTexts(d: MedsData): Record<string, string> {
  const P = d.deck;
  const on = (k: string) => Number(P[`${S}circuit-breakers/${k}`] ?? 1) > 0;
  const T = d.pages.timer;
  const event = eventText(T, d.t);
  const mission = missionText(d.date, Number(P["kerr/mission-timer"] ?? 1) > 0 ? d.met : null);
  // (its dish on its boom out of the bay: the radar's)
  const [range, rate] = radarTexts(
    d.radar && radarHolds(d.systems.ku, radioWorld(d.systems, d.power)) ? d.radar.range : null,
    d.radar?.rdot ?? 0,
  );
  const [arm1, arm2, arm3] = armTexts(d.arm, Number(P[`${S}rms/parameter-selection-mode`] ?? 1), Number(P[`${S}rms/joint-sel-mode`] ?? 0));
  const [qtyLeft, qtyFwd, qtyRight] = on("rms-oms-qty-gauge")
    ? quantityTexts(d.tanks, Number(P[`${S}oms-hardware/gauges/tank-selector-switch`] ?? 0))
    : ["", "", ""];
  return {
    ...{ range, rate, arm1, arm2, arm3, qtyLeft, qtyFwd, qtyRight },
    eventAft: on("event-timer-aft") ? event : "",
    eventFwd: on("event-timer-fwd") ? event : "",
    missionAft: on("mission-timer-aft") ? mission : "",
    missionFwd: on("mission-timer-fwd") ? mission : "",
  };
}

/** the figures each window has room for */
const ROOM: Record<string, number> = {
  ...{ range: 4.25, rate: 4.25, eventAft: 4.45, eventFwd: 4.45, missionAft: 10.35, missionFwd: 10.35 },
  ...{ arm1: 5, arm2: 5, arm3: 5, qtyLeft: 3, qtyFwd: 3, qtyRight: 3 },
};

export class Counters implements DuDisplay<MedsData> {
  hz = 8;
  constructor(private strips: Strips) {}
  ready() {
    return true;
  }
  draw(x: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, d: MedsData) {
    const T = counterTexts(d);
    const lit = figureLevels(d.deck);
    // (the strips in the 4 096-wide atlas's texels: this cell's the last row's first)
    for (const [k, [X, Y, W, H]] of Object.entries(this.strips))
      sevenSegments(x as Pen, T[k] ?? "", X % 1024, Y % 1024, W, H, ROOM[k] ?? 4, /Fwd|^qty/.test(k) ? lit.fwd : lit.aft);
  }
}
