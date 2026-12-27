import { type HeliMachine, tips, type V3 } from "./machine";

// The Airbus H130 (EC 130 T2) as it flies (docs/PLAN-NAVETTE-HELICOPTERES.md, H8; machine.ts): its Starflex main rotor of three blades, turning
// clockwise seen from above, its Fenestron, its one Arriel 2D, its wide cabin. Its figures: EASA's type certificate data sheet R.008, section 9,
// issue 19 (diameters, blades; 100 % of torque 598 kW at 386 turns a minute, 81.3 % continuous, 104 % for five seconds; 375 to 405 turns with
// the engine, 320 to 430 without; 2 500 kg; 155 kt never exceeded, 125 without the engine; 540 l; the pilot on the left) and Airbus's technical
// page (710 kW at take-off; a hover at 2 500 kg up to 2 957 m out of the ground effect, 3 429 m in it; a fast cruise of 237 km/h; 425 kg of
// fuel). What neither gives — the blade's chord and twist, its flapping, the inertias, the hull's drag — is the AS350's family's, said on its line.
const TURN = (386 * 2 * Math.PI) / 60;
const HUB: V3 = [0.02, 0, 1.72];

export const EC130: HeliMachine = {
  id: "ec130",
  main: {
    ...{ R: 5.345, blades: 3, omega: TURN },
    // (the AS350 B3's wide blade; its twist)
    ...{ chord: 0.35, root: 0.17, twist: (-12 * Math.PI) / 180 },
    // (a blade of some 34 kg; the Starflex's stiff arm: a hinge near 4 % of the radius and its spring)
    ...{ flapInertia: 320, nu: 1.05 },
    ...{ slope: 5.9, clMax: 1.42, cd0: 0.0079, cdA2: 0.36, machDd: 0.78 },
    inertia: 1050,
  },
  turn: -1,
  // (a tip speed of 187 m/s, slower and quieter)
  fan: { R: 0.5, blades: 10, arm: 6.25, up: 0.3, omega: 373.6, duct: 1.15, idle: 5_000, most: 3_600, least: -1_800 },
  engines: 1,
  torque100: 598_000,
  limits: {
    ...{ takeoff: 1, continuous: 0.813, transient: 1.04, oei30s: 1, oei2min: 1, oeiContinuous: 0.813 },
    ...{ nrMin: 375 / 386, nrMax: 405 / 386, nrOffMin: 320 / 386, nrOffMax: 430 / 386 },
    ...{ vne: 79.74, vneOei: 64.3, vneOff: 64.3, mass: 2500, slung: 3050, ceiling: 7010 },
  },
  gas: { takeoff: 710_000, oei30s: 710_000 },
  hull: { front: 1.42, side: 6, top: 6.5 },
  mast: 0.052,
  hub: HUB,
  plane: { area: 0.95, x: -4.6, z: 0.15, slope: 3.6, set: -0.03, max: 1.1 },
  fin: { area: 1.5, x: -6, z: 0.6, slope: 2.8, set: 0.08, max: 1.1 },
  pitch: { low: 0.03, high: 0.33, fore: 0.21, aft: 0.13, side: 0.105 },
  loss: { fixed: 7_000, share: 0.025 },
  // (its hook under the gearbox: 1 500 kg, the maker's — Onboard Systems' TALON for the T2 —; 3 050 kg in all with it, Airbus's technical page; no hoist aboard this one)
  hook: { at: [0.05, 0, -1.2], most: 1500 },
  hoist: false,
  floats: [
    [1.5, 1.34, -1.12],
    [1.5, -1.34, -1.12],
    [-0.6, 1.34, -1.12],
    [-0.6, -1.34, -1.12],
  ],
  // (the AS350's family at 2 000 kg: 1 100, 4 300, 3 700)
  inertia: [1250, 4900, 4200],
  empty: 1530,
  tank: 425,
  fuel: 215,
  skids: [
    [1.75, 1.18, -1.42],
    [1.75, -1.18, -1.42],
    [-0.95, 1.18, -1.42],
    [-0.95, -1.18, -1.42],
  ],
  frail: [
    { at: [3.3, 0, -0.5], what: "hull" },
    { at: [-1.9, 0, -0.3], what: "hull" },
    { at: [-6.9, 0, -0.65], what: "tail" },
    { at: [-4.6, 1.35, 0.15], what: "tail" },
    { at: [-4.6, -1.35, 0.15], what: "tail" },
    ...tips(HUB, 5.345),
  ],
};
