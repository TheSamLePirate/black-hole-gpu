// The flown drone's airframe presets (PLAN-DRONE-SIM-AAA §6, DS0; the other families in DS7 and DS8). Every number comes from
// docs/analyse-drone-sim/CONSTANTES-5POUCES-2026-12-10.md (its row named in `sources`); a number the research did not find is
// said so (« à établir »/estimated), never invented (§6). No brand names (§11.2 Q5). Pure data, and the arithmetic that derives
// the model's coefficients from the sourced ones. tests/dronesim-presets.test.ts re-derives the annex's consistency checks
// (hover, thrust-to-weight, the bench's full-throttle point, the spool-up) from the model itself.

import { type Airframe, quadX } from "./airframe";
import { CLEAN_5IN_IMU } from "./sensors";

/** A per-cell open-circuit voltage table resampled at evenly spaced states of charge from (soc %, volts) pairs. */
export function resampleOcv(pairs: readonly (readonly [number, number])[], n: number): number[] {
  const sorted = [...pairs].sort((a, b) => a[0] - b[0]);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const s = (100 * i) / (n - 1);
    let k = 0;
    while (k < sorted.length - 2 && sorted[k + 1]![0] < s) k++;
    const [s0, v0] = sorted[k]!;
    const [s1, v1] = sorted[k + 1]!;
    out.push(v0 + ((v1 - v0) * (s - s0)) / (s1 - s0));
  }
  return out;
}

const RHO0 = 1.225;
const TWO_PI = 2 * Math.PI;

// --- the 5″ freestyle (annex §7) ---
const KT_5 = 1.324e-6; // P3, measured static thrust constant [N/(rad/s)²]
const KQ_5 = 1.42e-8; // P11, derived [N·m/(rad/s)²]
const D_5 = 0.127; // P1, 5×4.3×3
const CT0_5 = (KT_5 * TWO_PI * TWO_PI) / (RHO0 * D_5 ** 4); // 0.1640
const CP0_5 = (KQ_5 * TWO_PI ** 3) / (RHO0 * D_5 ** 5); // 0.0870
// CT(J)/CT0 and CP(J)/CP0 fitted (least squares, quadratic) on UIUC DA4052 5×3.75 triblade (P21–P23), J stretched by 0.82/0.732
// so thrust vanishes at J ≈ 0.82 (a 5×4.3's P/D 0.86 lies between P23's 0.73 and P24's 0.91: an interpolation, not a measure).
// Fit within ±0.025 of the data. Low-Reynolds data: to replace when full-scale FPV data exists (annex « Lacunes »).
const CT_FIT = [1, -0.30265, -1.14478] as const;
const CP_FIT = [1, 0.28101, -1.50238] as const;
const HOVER_OMEGA_5 = Math.sqrt((0.65 * 9.80665) / 4 / KT_5); // 1097 rad/s, annex §7 check 2
const MASS_5 = 0.65;

/** FPV 5″ freestyle, 6S: the first preset (DS-S9). */
export const FPV5_FREESTYLE: Airframe = {
  id: "fpv5-freestyle",
  family: "fpv5",
  mass: MASS_5,
  inertia: [2.0e-3, 2.0e-3, 3.7e-3],
  rotors: quadX(0.225, 0),
  motor: {
    kv: 1790,
    rm: 0.101,
    i0: 1.15,
    jRotor: 2.3e-6,
    iMax: 0,
    accelMax: 8.2e4,
    decelMax: 3.6e4,
  },
  prop: {
    diameter: D_5,
    ct: [CT0_5, CT0_5 * CT_FIT[1], CT0_5 * CT_FIT[2]],
    cp: [CP0_5, CP0_5 * CP_FIT[1], CP0_5 * CP_FIT[2]],
    // spun backwards (turtle mode): half its thrust and torque — ESTIMATED, not sourced (« à établir »: a reversed-prop bench)
    reverse: 0.5,
  },
  battery: {
    cells: 6,
    capacityAh: 1.208,
    r0: 6 * 0.0061,
    // Bauersfeld & Scaramuzza's polarisation (B6, B9: τ_RC 3.3 s, k 0.00104846, its units read as B10 does): V_rc = k·P/C at
    // rest-to-load steady state, a resistance k·V_nom/C for the pack at 22.2 V nominal → 17.9 mΩ, its capacitance τ/R1
    r1: (0.00104846 * 22.2) / 1.3,
    c1: 3.3 / ((0.00104846 * 22.2) / 1.3),
    ocv: resampleOcv(
      [
        [100, 4.2],
        [90, 4.1],
        [78, 4.0],
        [65, 3.9],
        [52, 3.8],
        [38, 3.7],
        [22, 3.6],
        [12, 3.5],
        [5, 3.4],
        [2, 3.3],
        [0, 3.0],
      ],
      21,
    ),
    mass: 0.209,
  },
  // c_body 1.0 × A 0.020 m², isotropic (A13, A14: ESTIMATED — to replace by the projected areas of the drone's mesh, A16)
  dragAreas: [0.02, 0.02, 0.02],
  // linear rotor drag d = 0.4 s⁻¹ × m at hover thrust (A2, A3; within A10/A11's 0.18–0.54), shared by the 4 rotors in
  // proportion to their speed: k = d·m / (4·ω_hover)
  rotorDrag: (0.4 * MASS_5) / (4 * HOVER_OMEGA_5),
  // the electronics' own draw: not sourced (« à établir ») — left at 0 rather than invented
  auxCurrent: 0,
  // freestyle camera tilt 20–35° (plan §6, Oscar Liang): 30°; the field is the game's setting (Q8), 110° until DS2 measures it
  camera: { tiltDeg: 30, fovDeg: 110 },
  // the bounding sphere: half the motor-to-motor diagonal plus a prop's radius (A8, P1) — derived
  radius: 0.225 / 2 + D_5 / 2,
  // the frame's underside below the centre of mass: ESTIMATED (« à établir » from the 3D model, DS2) — a 5″ with its pack on top
  // carries its centre of mass some 2–3 cm above the bottom plate
  frameBelow: 0.025,
  // ICM-42688-P (datasheet) and a clean frame's vibration (one public log, estimated scaling): sensors.ts, CAPTEURS-2026-12-10
  imu: CLEAN_5IN_IMU,
  sources: {
    mass: "§7 (A9 range, 482–492 g itemised)",
    inertia: "A1/A2 scaled to 0.65 kg; bounds §4",
    rotors: "A8 225 mm X; rotor height above the CG not sourced: 0",
    "motor.kv": "M1, M22",
    "motor.rm": "M20 (ESC + wires + motor, closes the bench)",
    "motor.i0": "M6",
    "motor.jRotor": "P18 (lower bound, ±50 %)",
    "motor.accel": "M19 (bench, derived)",
    "prop.ct0": "P3 → CT0 at ρ 1.225",
    "prop.cp0": "P11 → CP0 at ρ 1.225",
    "prop.J": "P21–P24 (UIUC low-Re), fitted",
    "prop.reverse": "estimated (à établir)",
    battery: "B1 (6S 1300, 1208 mAh measured, 6.1 mΩ/cell); B6, B9 polarisation; B13 OCV (estimated table)",
    dragAreas: "A13, A14 (estimated)",
    rotorDrag: "A2, A3, A10, A11",
    camera: "plan §6 (tilt); Q8 (field)",
    radius: "A8, P1 (derived)",
    frameBelow: "estimated (à établir: the 3D model)",
    imu: "CAPTEURS-2026-12-10 (noise: TDK datasheet; vibration: one public log, scaling estimated)",
  },
};

export const AIRFRAME_PRESETS: readonly Airframe[] = [FPV5_FREESTYLE];
