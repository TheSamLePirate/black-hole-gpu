import { HOOK } from "./line";
import { type HeliMachine, tips, type V3 } from "./machine";
import type { RotorSpec } from "./rotor";

// The Airbus H145 (MBB-BK117 D-3) as it flies (docs/PLAN-NAVETTE-HELICOPTERES.md, H0; machine.ts): its bearingless main rotor of five blades, its
// shrouded tail rotor (the Fenestron), its two Arriel 2E, its hull in the wind, its fins. Its figures: EASA's type certificate data sheet R.010,
// section 11 (diameters, blades, torque and rotor speed limits, masses, centre of gravity, speeds) and Airbus's own technical page (667 kW an
// engine at take-off; a hover at 3 800 kg up to 2 729 m out of the ground effect, 3 807 m in it; a cruise of 241 km/h). What neither gives —
// the blade's chord, its twist, its flapping frequency, the inertias, the hull's drag — is taken from the BK117's family and said so on its line.

export const H145_MAIN: RotorSpec = {
  R: 5.4,
  // (0.325 m on the BK117's four blades; the five are narrower at the same lifting area)
  chord: 0.29,
  blades: 5,
  // (383 turns a minute on the 11 m rotor, the same tip speed: 221 m/s)
  omega: 40.9,
  root: 0.18,
  twist: (-10 * Math.PI) / 180,
  // (a blade of some 38 kg)
  flapInertia: 300,
  // (bearingless: stiffer than a hinged blade, the family's 1.1)
  nu: 1.1,
  slope: 5.9,
  clMax: 1.45,
  cd0: 0.0094,
  cdA2: 0.42,
  machDd: 0.78,
  inertia: 1550,
};

/** where it hangs under its rotor's centre [m] */
const HUB: V3 = [0.09, 0, 1.75];

export const H145: HeliMachine = {
  id: "h145",
  main: H145_MAIN,
  turn: 1,
  // (ten blades of 1.15 m of diameter in a duct through the fin; a tip speed of 215 m/s; the most: a hover's anticouple with a third to spare
  // for the turns)
  fan: { R: 0.575, blades: 10, arm: 6.35, up: 0.55, omega: 374, duct: 1.12, idle: 9_000, most: 4_600, least: -2_300 },
  engines: 2,
  // (the transmission's 100 % of torque is one engine's continuous rating with the other out. Two engines' 95 % at take-off is 2 × 528 kW at
  // 100 % of the rotor's speed, their continuous 74 % 2 × 411 kW)
  torque100: 555_800,
  limits: {
    ...{ takeoff: 0.95, continuous: 0.74, transient: 0.95 * 1.095, oei30s: 1.5, oei2min: 1.43, oeiContinuous: 1 },
    // (engines off: heavier than 2 250 kg)
    ...{ nrMin: 0.94, nrMax: 1.075, nrOffMin: 0.85, nrOffMax: 1.09 },
    ...{ vne: 77.17, vneOei: 56.6, vneOff: 46.3, mass: 3800, slung: 3800, ceiling: 6095 },
  },
  // (Safran: 894, 1 072 hp)
  gas: { takeoff: 667_000, oei30s: 800_000 },
  // (the wake's own load on it is a share of the lift)
  hull: { front: 2.1, side: 7, top: 7.5 },
  // (a hover with the hull near level, a fast flight not nose down)
  mast: 0.087,
  hub: HUB,
  plane: { area: 1.15, x: -5.35, z: 0.35, slope: 3.7, set: -0.035, max: 1.1 },
  // (the shroud's own, the two at the plane's ends)
  fin: { area: 1.9, x: -6.1, z: 0.8, slope: 2.9, set: 0.075, max: 1.1 },
  pitch: { low: 0.035, high: 0.32, fore: 0.21, aft: 0.13, side: 0.105 },
  loss: { fixed: 14_000, share: 0.025 },
  hook: HOOK,
  hoist: true,
  floats: [
    [1.62, 1.34, -1.16],
    [1.62, -1.34, -1.16],
    [-0.42, 1.34, -1.16],
    [-0.42, -1.34, -1.16],
  ],
  // (the BK117's family: 1 500, 6 900, 6 200)
  inertia: [2300, 9200, 7900],
  empty: 2090,
  tank: 723,
  fuel: 360,
  // (assets/h145: the skids' tubes 1.37 m under it)
  skids: [
    [2.1, 1.26, -1.37],
    [2.1, -1.26, -1.37],
    [-0.8, 1.26, -1.37],
    [-0.8, -1.26, -1.37],
  ],
  // (its nose, its belly's tail end, the fin's foot, the stabiliser's tips, the rotor's)
  frail: [
    { at: [3.55, 0, -0.55], what: "hull" },
    { at: [-2.3, 0, -0.35], what: "hull" },
    { at: [-7.1, 0, -0.2], what: "tail" },
    { at: [-5.1, 1.3, 0.65], what: "tail" },
    { at: [-5.1, -1.3, 0.65], what: "tail" },
    ...tips(HUB, 5.4),
  ],
};
