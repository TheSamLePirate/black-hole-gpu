// The Space Shuttle's flight deck lit by its own lamps (docs/PLAN-NAVETTE-HELICOPTERES.md, N32): the thirteen floods where FlightGear's model has
// their lenses — under the glareshield, over the seats, on the side walls, at the aft station —, each on its switch and its knob (panels O6,
// O8, L9, A6, R10, O4, O10); the light through the engraved legends by zone, the counters' figures, each on its own. All under the game's CABIN
// knob, as one hand on them all. Pure: the deck's properties in, the levels ship.wgsl deckLamps and deckLegend read.

import type { Props } from "../a320/rig";

const L = "fdm/jsbsim/systems/light/";
const n = (P: Props, k: string, d = 1) => Math.min(Math.max(Number(P[L + k] ?? d), 0), 1);
/** a glareshield's switch: 0 OFF, 1 VAR — its knob —, 2 BRIGHT */
const glare = (P: Props, k: 1 | 2) =>
  [0, n(P, `cabinlight${k}r-intensity`), 1.3][Math.round(Number(P[`${L}cabinlight${k}-mode`] ?? 1))] ?? 0;
/** an overhead panel's: 0 the centre console, 1 OFF, 2 the seat; its knob */
const over = (P: Props, mode: string, knob: string, place: 0 | 2) => (Math.round(Number(P[L + mode] ?? 0)) === place ? n(P, knob) : 0);
const station = (P: Props, k: 9 | 10 | 11) => (Number(P[`${L}cabinlight${k}-mode`] ?? 1) ? n(P, `cabinlight${k}r-intensity`) : 0);

/** The floods' levels, in ship.wgsl's DECK_LAMPS' order: the glareshield's left two, right two; over the left seat, the right one, the console
 *  from the left, from the right; the left wall's, the right one's; the aft station's middle, left and right. */
export function lampLevels(P: Props): number[] {
  const [left, right] = [glare(P, 1), glare(P, 2)];
  return [
    ...[left, left, right, right],
    over(P, "cabinlight6-mode", "cabinlight36r-intensity", 2),
    over(P, "cabinlight8-mode", "cabinlight47r-intensity", 2),
    over(P, "cabinlight6-mode", "cabinlight36r-intensity", 0),
    over(P, "cabinlight8-mode", "cabinlight47r-intensity", 0),
    n(P, "cabinlight5-intensity"),
    n(P, "cabinlight8-intensity"),
    ...[station(P, 10), station(P, 9), station(P, 11)],
  ];
}
/** The legends' levels by zone, ship.wgsl deckLegend's order: the left consoles, the right; the overhead's left, right, middle; the front's left,
 *  right; the aft station's middle, right. (The left consoles' knob is the game's CABIN: 1.) */
export const legendLevels = (P: Props): number[] => [
  1,
  ...["panel-right", "overhead-left", "overhead-right", "instrument-overhead", "inst-left", "instrument-right"].map((k) =>
    n(P, `console-eff-norm-${k}`),
  ),
  ...["aft-panel-center", "aft-panel-right"].map((k) => n(P, `console-eff-norm-${k}`)),
];
/** the counters' figures: those of the front, of the aft station */
export const figureLevels = (P: Props): { fwd: number; aft: number } => ({
  fwd: n(P, "console-eff-numeric-intensity"),
  aft: n(P, "console-eff-aft-numeric-norm") * n(P, "console-eff-norm-aft-instrument-center"),
});

export const DECK_LIGHTS = 24;
/** ship.wgsl S.deckL: thirteen floods, three empty, nine zones of legends */
export function deckLights(P: Props): Float32Array<ArrayBuffer> {
  const out = new Float32Array(DECK_LIGHTS + 4);
  out.set(lampLevels(P), 0);
  out.set(legendLevels(P), 16);
  return out;
}
/** every one of its switches and knobs, at its place as a flight begins: all lit, the consoles' lamps on */
export const LIGHTS_AT_START: Props = {
  ...Object.fromEntries(
    [
      ...["cabinlight1r", "cabinlight2r", "cabinlight36r", "cabinlight47r", "cabinlight5", "cabinlight8", "cabinlight9r", "cabinlight10r"],
      "cabinlight11r",
    ].map((k) => [`${L}${k}-intensity`, 1]),
  ),
  ...Object.fromEntries(
    [
      ...["panel-right", "overhead-left", "overhead-right", "instrument-overhead", "inst-left", "instrument-right", "aft-panel-center"],
      ...["aft-panel-right", "aft-instrument-center"],
    ].map((k) => [`${L}console-eff-norm-${k}`, 1]),
  ),
  [`${L}console-eff-numeric-intensity`]: 1,
  [`${L}console-eff-aft-numeric-norm`]: 1,
  [`${L}cabinlight1-mode`]: 1,
  [`${L}cabinlight2-mode`]: 1,
  [`${L}cabinlight6-mode`]: 0,
  [`${L}cabinlight8-mode`]: 0,
  [`${L}cabinlight9-mode`]: 1,
  [`${L}cabinlight10-mode`]: 1,
  [`${L}cabinlight11-mode`]: 1,
};
export const DECK_LIGHT = new RegExp(`^${L}(cabinlight\\d+r?-(mode|intensity)|console-eff-[a-z-]+)$`);
