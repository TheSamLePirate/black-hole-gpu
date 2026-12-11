// The flown drone's airframe presets (PLAN-DRONE-SIM-AAA §6, DS0; the other families in DS7 and DS8). Every number comes from
// docs/analyse-drone-sim/CONSTANTES-5POUCES-2026-12-10.md (its row named in `sources`); a number the research did not find is
// said so (« à établir »/estimated), never invented (§6). No brand names (§11.2 Q5). Pure data, and the arithmetic that derives
// the model's coefficients from the sourced ones. tests/dronesim-presets.test.ts re-derives the annex's consistency checks
// (hover, thrust-to-weight, the bench's full-throttle point, the spool-up) from the model itself.

import { type Airframe, quadX } from "./airframe";
import { CLEAN_5IN_IMU, type ImuSpec } from "./sensors";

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

/** A LiPo cell's open-circuit voltage by state of charge (CONSTANTES-5POUCES B13, an estimated table): the 5″'s, the
 *  cinewhoop's, and under the whoop's LiHV (DS8). */
const LIPO_OCV: readonly (readonly [number, number])[] = [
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
];

/** CT0 or CP0 from a measured constant: k [N/(rad/s)² or N·m/(rad/s)²] at ρ 1.225, a prop of diameter d [m] (CT = kT·(2π)²/(ρD⁴),
 *  CP = kQ·(2π)³/(ρD⁵) — the coefficients per revolution per second). */
const ct0Of = (kT: number, d: number) => (kT * TWO_PI * TWO_PI) / (RHO0 * d ** 4);
const cp0Of = (kQ: number, d: number) => (kQ * TWO_PI ** 3) / (RHO0 * d ** 5);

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
    ocv: resampleOcv(LIPO_OCV, 21),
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

// --- the photo drones (DS7): docs/analyse-drone-sim/CONSTANTES-PHOTO-2026-12-11.md §6 (D1 the 720 g, D0 the 250 g) ---

/** a photo drone's gyro: the 5″'s chip noise (its chip not published: the same class of MEMS — ESTIMATED), its frame's
 *  vibration a third of a 5″'s (a damped IMU mount, slower two-blade props — ESTIMATED, « à établir »: a photo drone's log),
 *  at its own hover speed */
function photoImu(hoverOmega: number): ImuSpec {
  return { ...CLEAN_5IN_IMU, vibRollPitch: CLEAN_5IN_IMU.vibRollPitch / 3, vibYaw: CLEAN_5IN_IMU.vibYaw / 3, vibRefOmega: hoverOmega };
}

/** The per-cell open-circuit table of both photo drones (§6.1: J12 at rest 25–100 %, J13 below, 0 % ESTIMATED) */
const PHOTO_OCV = resampleOcv(
  [
    [0, 3.1],
    [7.5, 3.19],
    [12.5, 3.27],
    [17.5, 3.37],
    [25, 3.5],
    [35, 3.61],
    [45, 3.75],
    [55, 3.84],
    [65, 3.91],
    [75, 4.02],
    [85, 4.06],
    [95, 4.11],
    [100, 4.21],
  ],
  21,
);

const CT0_720 = 0.1195; // U1 (substitute APC SF 9×4.7, P/D as the 8747F's)
const CP0_720 = 0.0483;
const D_720 = 0.221; // C1-4
const KT_720 = (CT0_720 * RHO0 * D_720 ** 4) / TWO_PI ** 2; // 8.845e-6
const MASS_720 = 0.724; // C1-1
const HOVER_OMEGA_720 = Math.sqrt((MASS_720 * 9.80665) / 4 / KT_720); // 448 rad/s

/** « Drone photo 720 g » (EASA C1 class), from a 720 g folding camera drone's sheets and its owner's 104 flights (§6.1, D1). */
export const PHOTO_720: Airframe = {
  id: "photo-720",
  family: "photo",
  mass: MASS_720,
  inertia: [4.2e-3, 4.8e-3, 8.2e-3],
  // a stretched X: hubs ±0.125 m fore-aft, ±0.153 m sideways (ESTIMATED from the unfolded size; « à mesurer à la règle »)
  rotors: quadX(0.4328, 0, 0.817),
  motor: { kv: 666, rm: 0.2, i0: 1.36, jRotor: 2.0e-5, iMax: 0, accelMax: 0, decelMax: 0 },
  prop: {
    diameter: D_720,
    ct: [CT0_720, CT0_720 * -0.9398, CT0_720 * -1.0338],
    cp: [CP0_720, CP0_720 * -0.237, CP0_720 * -1.005],
    // a photo drone's ESCs do not reverse: no turtle — the crash flip's thrust kept as the 5″'s estimate, never used
    reverse: 0.5,
  },
  battery: { cells: 4, capacityAh: 4.285, r0: 0.0288, r1: 0.027, c1: 10 / 0.027, ocv: PHOTO_OCV, mass: 0.247 },
  // (top: J6 is the whole horizontal drag at the tilts flown, the top's share in it — the envelope's 0.020 m² counted it twice:
  // 0.004 holds the game's drag to J6 over 6–19 m/s, within +24 %, and leaves a fall its drag)
  dragAreas: [0.0081, 0.0081, 0.004],
  rotorDrag: 0.1149 / (4 * HOVER_OMEGA_720),
  auxCurrent: 0.5,
  // the gimbal's camera: level at rest (its tilt the pilot's, DS7), 71.5° across (C1-19, 4:3)
  camera: { tiltDeg: 0, fovDeg: 71.5 },
  radius: 0.4328 / 2 + D_720 / 2,
  frameBelow: 0.05,
  imu: photoImu(HOVER_OMEGA_720),
  sources: {
    mass: "C1-1",
    inertia: "ESTIMATED (§6.1: a box body and four corner masses; ±30 %, à mesurer R2)",
    rotors: "ESTIMATED (§6.1 from C1-2, C1-22; height and spins à établir)",
    "motor.kv": "ESTIMATED (§6.1: hover power J1 and 8 600 rpm C1-5 with R_m 0.2 Ω)",
    "motor.rm": "ESTIMATED (§6.1)",
    "motor.i0": "ESTIMATED (§6.1: an effective loss closing the hover's efficiency)",
    "motor.jRotor": "ESTIMATED (§6.1: the prop as a rod, an upper bound)",
    "motor.accel": "à établir (no ESC measure): unbounded",
    "prop.ct0": "U1 (substitute prop of the same P/D; the installed CT may be 25–30 % lower, U9)",
    "prop.cp0": "U2",
    "prop.J": "U1, U2 fits",
    battery: "C1-8 (4S Li-ion, 247 g); capacity J14; r0 J10; r1/τ ESTIMATED on J11; OCV J12–J13",
    dragAreas: "J6 (forward, side); top fitted to J6 in the game's model (ESTIMATED; the envelope's 0.020 counted twice)",
    rotorDrag: "J6 (the linear term)",
    auxCurrent: "ESTIMATED, bounded by J16",
    camera: "C1-18, C1-19 (the gimbal)",
    radius: "derived (§6.1)",
    frameBelow: "ESTIMATED (folded height)",
    imu: "ESTIMATED (the 5″'s chip, a third of its vibration)",
  },
};

const CT0_250 = 0.1123; // U5 (substitute GWS DD 5×3)
const CP0_250 = 0.0456;
const D_250 = 0.1524; // C0-4 (6030F)
const KT_250 = (CT0_250 * RHO0 * D_250 ** 4) / TWO_PI ** 2; // 1.880e-6
const MASS_250 = 0.249; // C0-1
const HOVER_OMEGA_250 = Math.sqrt((MASS_250 * 9.80665) / 4 / KT_250); // 570 rad/s

/** « Drone photo 250 g » (EASA C0 class), from a 249 g folding camera drone's sheets (§6.2, D0). */
export const PHOTO_250: Airframe = {
  id: "photo-250",
  family: "photo",
  mass: MASS_250,
  inertia: [8.7e-4, 7.3e-4, 14.6e-4],
  rotors: quadX(0.331, 0, 0.667),
  motor: { kv: 1720, rm: 0.2, i0: 1.32, jRotor: 1.5e-6, iMax: 0, accelMax: 0, decelMax: 0 },
  prop: {
    diameter: D_250,
    ct: [CT0_250, CT0_250 * -1.1218, CT0_250 * -1.0068],
    cp: [CP0_250, CP0_250 * -0.253, CP0_250 * -1.5272],
    reverse: 0.5,
  },
  battery: { cells: 2, capacityAh: 2.59, r0: 0.024, r1: 0.022, c1: 450, ocv: PHOTO_OCV, mass: 0.0779 },
  dragAreas: [0.004, 0.004, 0.002],
  rotorDrag: ((0.1149 / 0.724) * MASS_250) / (4 * HOVER_OMEGA_250),
  auxCurrent: 0.4,
  camera: { tiltDeg: 0, fovDeg: 69.7 },
  radius: 0.331 / 2 + D_250 / 2,
  frameBelow: 0.03,
  imu: photoImu(HOVER_OMEGA_250),
  sources: {
    mass: "C0-1",
    inertia: "ESTIMATED (§6.2)",
    rotors: "ESTIMATED (§6.2 from C0-2, C0-21)",
    "motor.kv": "ESTIMATED (§6.2: hover power C0-7/C0-10 and 10 700 rpm C0-5)",
    "motor.rm": "ESTIMATED",
    "motor.i0": "ESTIMATED",
    "motor.jRotor": "ESTIMATED",
    "motor.accel": "à établir: unbounded",
    "prop.ct0": "U5 (substitute)",
    "prop.cp0": "U6",
    "prop.J": "U5, U6 fits",
    battery: "C0-7, C0-8; r0, r1 ESTIMATED (§6.2); OCV the 720 g's (ESTIMATED)",
    dragAreas: "ESTIMATED (the 720 g's scaled by m^(2/3))",
    rotorDrag: "ESTIMATED (J6's c1/m)",
    auxCurrent: "ESTIMATED",
    camera: "C0-19, C0-20",
    radius: "derived",
    frameBelow: "ESTIMATED",
    imu: "ESTIMATED",
  },
};

// --- the whoops and the long range (DS8): docs/analyse-drone-sim/CONSTANTES-DS8-2026-12-11.md §8 ---
// Each flies as built: the player's rates, gains, loop and camera settings are its own, as they are a Betaflight pilot's; the
// airframe's numbers in Paramètres (dry mass, pack, KV) are the 5″'s. The duct: no thrust gain (κ 1.0, §6: at a whoop's tip speed
// the measured duct gains vanish) — drawn, not modelled. The ESCs' spool limits: not measured (« à établir »): unbounded.

/** an FPV gyro (the 5″'s ICM-42688-P class and its frame's vibration) at another hover speed — ESTIMATED (§8: no log read) */
function fpvImu(hoverOmega: number): ImuSpec {
  return { ...CLEAN_5IN_IMU, vibRefOmega: hoverOmega };
}

const KT_W = 8.51e-9; // H1
const KQ_W = 3.95e-11; // H1
const D_W = 0.031;
const MASS_W = 0.02525; // W1 + B1
const HOVER_OMEGA_W = Math.sqrt((MASS_W * 9.80665) / 4 / KT_W); // 2 697 rad/s, §8.1

/** Tiny whoop 65 mm, 1S LiHV, ducted 31 mm triblades (§8.1). */
export const WHOOP_65: Airframe = {
  id: "whoop-65",
  family: "whoop",
  mass: MASS_W,
  inertia: [8.8e-6, 8.8e-6, 13.6e-6],
  rotors: quadX(0.065, 0),
  // (I0 the effective 1.21 A that closes the W5 bench's hover current — the ideal model draws half — §9 point 1, as the photo
  // drones' §6.1)
  motor: { kv: 25000, rm: 0.438, i0: 1.21, jRotor: 3.4e-8, iMax: 0, accelMax: 0, decelMax: 0 },
  prop: {
    diameter: D_W,
    ct: [ct0Of(KT_W, D_W), ct0Of(KT_W, D_W) * -0.83, ct0Of(KT_W, D_W) * -1.0377],
    cp: [cp0Of(KQ_W, D_W), cp0Of(KQ_W, D_W) * -0.3057, cp0Of(KQ_W, D_W) * -1.0934],
    reverse: 0.5,
  },
  battery: {
    cells: 1,
    capacityAh: 0.306,
    r0: 0.0527,
    r1: (0.00104846 * 3.8) / 0.306,
    c1: 3.3 / ((0.00104846 * 3.8) / 0.306),
    // (a LiHV: the LiPo table raised by 0.15 V × the charge — 4.35 V full —, ESTIMATED: B10 not found)
    ocv: resampleOcv(
      LIPO_OCV.map(([s, v]) => [s, v + 0.0015 * s] as const),
      21,
    ),
    mass: 0.008,
  },
  dragAreas: [0.0023, 0.0023, 0.0023],
  rotorDrag: (0.4 * MASS_W) / (4 * HOVER_OMEGA_W),
  auxCurrent: 0.3,
  camera: { tiltDeg: 15, fovDeg: 110 },
  radius: 0.065 / 2 + D_W / 2 + 0.002,
  frameBelow: 0.01,
  imu: fpvImu(HOVER_OMEGA_W),
  sources: {
    mass: "W1 + B1",
    inertia: "ESTIMATED (W9 scaled; ±30 %)",
    rotors: "W1 (65 mm diagonal)",
    "motor.kv": "W5 (the bench's 25 000 KV; the reference whoop's 23 000)",
    "motor.rm": "H5 (R_eff, ESC included)",
    "motor.i0": "§9 point 1 (effective, closes W5)",
    "motor.jRotor": "ESTIMATED (W8)",
    "motor.accel": "à établir: unbounded",
    "prop.ct0": "H1",
    "prop.cp0": "H1",
    "prop.J": "H6 (UIUC GWS 3×2, substitute)",
    "prop.reverse": "estimated (the 5″'s)",
    battery: "B1; r1, c1 ESTIMATED (Bauersfeld out of its range); OCV ESTIMATED (B13 + LiHV)",
    dragAreas: "ESTIMATED (the 5″'s × (m/0.65)^(2/3))",
    rotorDrag: "A3 (the 5″'s d); à établir",
    auxCurrent: "ESTIMATED",
    camera: "W4 (10–15°); field: the game's setting",
    radius: "derived (duct 2 mm ESTIMATED)",
    frameBelow: "ESTIMATED",
    imu: "ESTIMATED (the 5″'s, at its hover speed)",
    duct: "§6: κ 1.0 (no gain), bounds 0.9–1.25 — not modelled",
  },
};

const KT_CW = 2.21e-7; // H2
const KQ_CW = 1.632e-9; // H2
const D_CW = 0.0762;
const MASS_CW = 0.286; // CW1
const HOVER_OMEGA_CW = Math.sqrt((MASS_CW * 9.80665) / 4 / KT_CW); // 1 781 rad/s, §8.2

/** Cinewhoop 3″, 4S, ducted triblades (§8.2). */
export const CINEWHOOP_3: Airframe = {
  id: "cinewhoop-3",
  family: "whoop",
  mass: MASS_CW,
  inertia: [3.5e-4, 3.5e-4, 5.5e-4],
  rotors: quadX(0.128, 0),
  motor: { kv: 3850, rm: 0.195, i0: 0.5, jRotor: 8e-7, iMax: 0, accelMax: 0, decelMax: 0 },
  prop: {
    diameter: D_CW,
    ct: [ct0Of(KT_CW, D_CW), ct0Of(KT_CW, D_CW) * -0.356, ct0Of(KT_CW, D_CW) * -0.8237],
    cp: [cp0Of(KQ_CW, D_CW), cp0Of(KQ_CW, D_CW) * -0.323, cp0Of(KQ_CW, D_CW) * -0.5612],
    reverse: 0.5,
  },
  battery: {
    cells: 4,
    capacityAh: 0.841,
    r0: 4 * 0.00677,
    r1: (0.00104846 * 14.8) / 0.841,
    c1: 3.3 / ((0.00104846 * 14.8) / 0.841),
    ocv: resampleOcv(LIPO_OCV, 21),
    mass: 0.094,
  },
  dragAreas: [0.01, 0.01, 0.01],
  rotorDrag: (0.4 * MASS_CW) / (4 * HOVER_OMEGA_CW),
  auxCurrent: 0.5,
  camera: { tiltDeg: 15, fovDeg: 110 },
  radius: 0.128 / 2 + D_CW / 2 + 0.003,
  frameBelow: 0.03,
  imu: fpvImu(HOVER_OMEGA_CW),
  sources: {
    mass: "CW1 (weighed, 4S 850)",
    inertia: "ESTIMATED (±40 %)",
    rotors: "CW3 (128 mm)",
    "motor.kv": "CW1",
    "motor.rm": "CW4 (motor alone)",
    "motor.i0": "CW4",
    "motor.jRotor": "ESTIMATED",
    "motor.accel": "à établir: unbounded",
    "prop.ct0": "H2 (open GF3035, the ducted prop's substitute)",
    "prop.cp0": "H2",
    "prop.J": "H7 (UIUC GWS 3×3, substitute)",
    "prop.reverse": "estimated (the 5″'s)",
    battery: "B3, B4; r1, c1 ESTIMATED; OCV B13 (estimated)",
    dragAreas: "ESTIMATED",
    rotorDrag: "A3; à établir",
    auxCurrent: "ESTIMATED",
    camera: "CW10 (10–25°)",
    radius: "derived (duct 3 mm ESTIMATED)",
    frameBelow: "ESTIMATED",
    imu: "ESTIMATED",
    duct: "§6: κ 1.0 — not modelled",
  },
};

const KT_LR = 4.02e-6; // H3
const KQ_LR = 5.691e-8; // H3
const D_LR = 0.1778;
const MASS_LR = 0.895; // LR1 + B9
const HOVER_OMEGA_LR = Math.sqrt((MASS_LR * 9.80665) / 4 / KT_LR); // 739 rad/s, §8.3

/** Long range 7″, 6S1P 21700 Li-ion (§8.3). */
export const LONGRANGE_7: Airframe = {
  id: "longrange-7",
  family: "longrange",
  mass: MASS_LR,
  inertia: [4.4e-3, 4.4e-3, 8.0e-3],
  rotors: quadX(0.295, 0),
  motor: { kv: 1300, rm: 0.138, i0: 1.19, jRotor: 1.5e-5, iMax: 0, accelMax: 0, decelMax: 0 },
  prop: {
    diameter: D_LR,
    ct: [ct0Of(KT_LR, D_LR), ct0Of(KT_LR, D_LR) * -0.7899, ct0Of(KT_LR, D_LR) * -1.1633],
    cp: [cp0Of(KQ_LR, D_LR), cp0Of(KQ_LR, D_LR) * 0.6019, cp0Of(KQ_LR, D_LR) * -2.4885],
    reverse: 0.5,
  },
  battery: {
    cells: 6,
    capacityAh: 3.92,
    r0: 6 * 0.02,
    r1: 0.044,
    c1: 10 / 0.044,
    ocv: resampleOcv(
      [
        [100, 4.16],
        [95, 4.09],
        [90, 4.07],
        [85, 4.06],
        [80, 4.02],
        [75, 3.96],
        [70, 3.91],
        [65, 3.87],
        [60, 3.82],
        [55, 3.77],
        [50, 3.73],
        [45, 3.68],
        [40, 3.65],
        [35, 3.61],
        [30, 3.57],
        [25, 3.51],
        [21, 3.46],
        [16, 3.42],
        [11, 3.32],
        [8, 3.24],
        [6, 3.15],
        [3, 3.05],
        [0, 2.8],
      ],
      21,
    ),
    mass: 0.422,
  },
  // (§9 point 8: the annex's 0.025 m² and the 5″'s rotor drag would cruise 52 km/h at 43° of tilt, where pilots cruise 60–70 km/h
  // at a third of the throttle; the game takes the frontal area's estimate, 0.010 m², and the photo drone's measured c₁/m,
  // 0.159 s⁻¹ (J6): 21° — both ESTIMATED, to fit when a 7″'s log or e2e gives speed against tilt)
  dragAreas: [0.01, 0.01, 0.01],
  rotorDrag: (0.159 * MASS_LR) / (4 * HOVER_OMEGA_LR),
  auxCurrent: 0.4,
  camera: { tiltDeg: 25, fovDeg: 110 },
  radius: 0.295 / 2 + D_LR / 2,
  frameBelow: 0.03,
  imu: fpvImu(HOVER_OMEGA_LR),
  sources: {
    mass: "LR1 + B9 (two builds)",
    inertia: "ESTIMATED (±30 %)",
    rotors: "LR4 (295 mm)",
    "motor.kv": "LR5",
    "motor.rm": "H5 (R_eff)",
    "motor.i0": "LR5 (under 10 V)",
    "motor.jRotor": "ESTIMATED",
    "motor.accel": "à établir: unbounded",
    "prop.ct0": "H3 (at high rpm; CT lower at hover — §9 point 6, à établir)",
    "prop.cp0": "H3",
    "prop.J": "H8 (UIUC MA 7×4, same P/D)",
    "prop.reverse": "estimated (the 5″'s)",
    battery: "B5, B6 (P42A), B9; r1, c1 ESTIMATED (the photo drone's J11 scaled); the cells' 45 A limit not modelled",
    dragAreas: "ESTIMATED (§9 point 8: frontal area)",
    rotorDrag: "ESTIMATED (CONSTANTES-PHOTO J6's c₁/m)",
    auxCurrent: "ESTIMATED",
    camera: "ESTIMATED (freestyle 20–35°)",
    radius: "derived",
    frameBelow: "ESTIMATED",
    imu: "ESTIMATED",
  },
};

export const AIRFRAME_PRESETS: readonly Airframe[] = [FPV5_FREESTYLE, WHOOP_65, CINEWHOOP_3, LONGRANGE_7, PHOTO_250, PHOTO_720];
