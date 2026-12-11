// The flown drone's battery (PLAN-DRONE-SIM-AAA §4.1, §5, DS0): a lithium pack as a Thévenin circuit — the open-circuit voltage
// by state of charge, a series resistance and one RC pair (the « gray box » of Bauersfeld & Scaramuzza, RA-L 2022, voltage within
// 1.3 %). Its sag is on by default (decision of the plan, §5): the motors weaken as it sags and as it empties, the pilot
// feels it (DS-S10: no forced landing — an empty pack simply cannot hold the drone up).
//
//   V = cells·OCV(soc) − I·R0 − V_rc,  dV_rc/dt = I/C1 − V_rc/(R1·C1),  d(soc)/dt = −I / (3600·capacity)
//
// The RC branch is integrated exactly for a current held over the step; the OCV is read in a per-cell table (soc 0 → 1).
// Pure.

/** A pack's constants. */
export interface BatterySpec {
  /** cells in series */
  cells: number;
  /** capacity [Ah] */
  capacityAh: number;
  /** the pack's series resistance [Ω] */
  r0: number;
  /** the polarisation branch: resistance [Ω] and capacitance [F] */
  r1: number;
  c1: number;
  /** a cell's open-circuit voltage [V] at evenly spaced states of charge, from empty (0) to full (1) */
  ocv: readonly number[];
  /** the pack's mass [kg] (counted in the airframe's) */
  mass: number;
}

/** The pack's state. */
export interface BatteryState {
  /** state of charge [0, 1] */
  soc: number;
  /** the RC branch's voltage [V] */
  vRc: number;
  /** charge drawn [mAh] */
  usedMah: number;
  /** the last terminal voltage [V] and current [A] */
  voltage: number;
  current: number;
}

/** Past « empty » (the table's 0 %, a rested cell at its cut-off), the charge a pack still gives while its voltage collapses to
 *  nothing, as a share of its capacity — ESTIMATED (« à établir »: a deep-discharge curve; LiPo cells fall from 3.0 V to under 2 V
 *  within a few % more): without it an empty pack held its last voltage for ever and still flew the drone up (DS4, 10 Dec 2026). */
export const SOC_DEAD = 0.02;

/** A cell's open-circuit voltage at a state of charge (linear in the table; under 0, falling to 0 V at −SOC_DEAD). */
export function cellOcv(b: BatterySpec, soc: number): number {
  const t = b.ocv;
  if (soc < 0) return Math.max(0, t[0]! * (1 + soc / SOC_DEAD));
  const s = soc > 0 ? (soc < 1 ? soc : 1) : 0;
  const x = s * (t.length - 1);
  const i = Math.min(t.length - 2, Math.floor(x));
  return t[i]! + (x - i) * (t[i + 1]! - t[i]!);
}

/** A full, rested pack. */
export function freshBattery(b: BatterySpec, soc = 1): BatteryState {
  const v = b.cells * cellOcv(b, soc);
  return { soc, vRc: 0, usedMah: 0, voltage: v, current: 0 };
}

/** The terminal voltage [V] the pack would show under a current [A] now (no state change). */
export function terminalVoltage(b: BatterySpec, s: BatteryState, current: number): number {
  return Math.max(0, b.cells * cellOcv(b, s.soc) - current * b.r0 - s.vRc);
}

/** Draws `current` [A] for `dt` [s]: updates the charge, the RC branch and the terminal voltage. */
export function stepBattery(b: BatterySpec, s: BatteryState, current: number, dt: number): BatteryState {
  const i = Number.isFinite(current) ? current : 0;
  const tau = b.r1 * b.c1;
  if (tau > 0) {
    const vInf = i * b.r1;
    s.vRc = vInf + (s.vRc - vInf) * Math.exp(-dt / tau);
  } else s.vRc = i * b.r1;
  const dAh = (i * dt) / 3600;
  s.soc = Math.min(1, Math.max(-SOC_DEAD, s.soc - dAh / b.capacityAh));
  s.usedMah += dAh * 1000;
  s.current = i;
  s.voltage = terminalVoltage(b, s, i);
  return s;
}
