// The flown drone's settings (PLAN-DRONE-SIM-AAA §4.6, DS6; decision DS-S8): one table, the single authority for every number a
// player or an expert may set on the drone — its rates and throttle curve, its controller's gains, its loop, its airframe, its
// camera —, each with its game key, its Betaflight CLI name (null: not Betaflight's), its range and its default. Everything else
// derives from it: the game's settings (settings.ts spreads `TUNING_DEFAULTS`), their controls (ui/schema.ts `droneSchema()`:
// Paramètres, Labo, TARS's set_settings, the search, settings-parity), the controller's configuration (`fcConfigOf`), the airframe
// (`airframeOf`), the Betaflight `diff` read and written (bf-diff.ts) and what changes when (`tuningChanges`).
//
// When a change is taken (DSIM-6):
//  · rates — the rates and the throttle curve: at the controller's next radio packet (rc.setRates: Betaflight's rate profile
//    change, taken in flight);
//  · gains — the PIDs, feedforward, D max, the level's strengths and limits, TPA, anti-gravity: at the next loop (pid.setGains:
//    Betaflight's pidInitConfig, its path for a value changed in flight — OSD menus, MSP, adjustments —, the filters kept);
//  · craft — the loop's rate, the filters' cutoffs, the airframe (mass, battery, motors): at the drone's next relaunch or take, its
//    controller and its physics made anew (Betaflight's « save and reboot »; a frame cannot change in flight);
//  · view — the FPV camera's tilt and field: at once.
//
// The ranges are Betaflight's (src/main/cli/settings.c, rc_controls.h, pid.h at e1187fde5 — read, not copied: only numbers here);
// a rates value past its kind's own limit is clamped by `fcConfigOf` as Betaflight's validation does (rates.ts clampRatesProfile),
// so the curve shown is the one flown. The airframe's numbers derive from its preset by scaling laws said for each, ESTIMATED where
// no source measured them (plan §6: « à établir », never invented). Pure.

import type { Airframe } from "./airframe";
import { type FcConfig, gameFcConfig } from "./fc/controller";
import { clampRatesProfile, RATES_TYPES, type RatesType } from "./fc/rates";
import { photoFcConfig } from "./photo";
import { AIRFRAME_PRESETS, CINEWHOOP_3, FPV5_FREESTYLE, LONGRANGE_7, PHOTO_250, PHOTO_720, WHOOP_65 } from "./presets";

/** When a setting is taken (see the header). */
export type TuningPart = "rates" | "gains" | "craft" | "view";

/** The settings' groups (Paramètres' and the Labo's). */
export type TuningGroup = "Drone rates" | "Drone controller" | "Drone airframe";

/** One numeric setting. */
export interface TuningNumber {
  key: TuningNumberKey;
  /** its Betaflight CLI name (`set <bf> = <value>`), null if it is not one of Betaflight's */
  bf: string | null;
  part: TuningPart;
  group: TuningGroup;
  min: number;
  max: number;
  step: number;
  unit?: string;
  label: string;
  help: string;
  /** Labo only (expert): out of Paramètres */
  expert: boolean;
}

/** The numeric settings' keys — literal, as the settings' checks read them (SET-4). */
export const TUNING_NUMBER_KEYS = [
  "droneRollRcRate",
  "dronePitchRcRate",
  "droneYawRcRate",
  "droneRollRate",
  "dronePitchRate",
  "droneYawRate",
  "droneRollExpo",
  "dronePitchExpo",
  "droneYawExpo",
  "droneThrMid",
  "droneThrExpo",
  "droneRollP",
  "droneRollI",
  "droneRollD",
  "droneRollF",
  "dronePitchP",
  "dronePitchI",
  "dronePitchD",
  "dronePitchF",
  "droneYawP",
  "droneYawI",
  "droneYawD",
  "droneYawF",
  "droneRollDMax",
  "dronePitchDMax",
  "droneAngleStrength",
  "droneHorizonStrength",
  "droneAngleLimit",
  "droneTrainerLimit",
  "droneTpaRate",
  "droneTpaBreakpoint",
  "droneAntiGravity",
  "droneItermRelaxCutoff",
  "droneGyroLpfHz",
  "droneDtermLpfHz",
  "droneDryMassG",
  "droneCells",
  "droneCapacityMah",
  "droneMotorKv",
  "droneCamTilt",
  "droneFov",
] as const;
export type TuningNumberKey = (typeof TUNING_NUMBER_KEYS)[number];

/** The loop's rate: 8 kHz by default (DS-S19), 4 kHz the lighter. */
export type DroneLoopKhz = "8" | "4";
export const DRONE_LOOP_KHZ: readonly DroneLoopKhz[] = ["8", "4"];

/** (DS7) The drone flown: its preset (presets.ts) — the FPV 5″ (its airframe the settings' scaling of it), or a photo drone (its
 *  own airframe and controller: the FPV's rates, gains and airframe numbers are not its own). Taken at the next relaunch. */
export type DronePresetId = "fpv5-freestyle" | "whoop-65" | "cinewhoop-3" | "longrange-7" | "photo-250" | "photo-720";
export const DRONE_PRESET_IDS: readonly DronePresetId[] = [
  "fpv5-freestyle",
  "whoop-65",
  "cinewhoop-3",
  "longrange-7",
  "photo-250",
  "photo-720",
];
const PRESETS: Readonly<Record<DronePresetId, Airframe>> = {
  "fpv5-freestyle": FPV5_FREESTYLE,
  "whoop-65": WHOOP_65,
  "cinewhoop-3": CINEWHOOP_3,
  "longrange-7": LONGRANGE_7,
  "photo-250": PHOTO_250,
  "photo-720": PHOTO_720,
};
/** A preset by its id (an unknown one: the FPV 5″). */
export function presetOf(id: string): Airframe {
  return PRESETS[id as DronePresetId] ?? FPV5_FREESTYLE;
}
/** The settings fly a photo drone. */
export const isPhotoTuning = (t: Pick<DroneTuning, "dronePreset">) => presetOf(t.dronePreset).family === "photo";

/** Every drone setting, as the game's settings hold them. */
export type DroneTuning = { droneRatesType: RatesType; droneLoopKhz: DroneLoopKhz; dronePreset: DronePresetId } & Record<
  TuningNumberKey,
  number
>;

const AXES = ["Roll", "Pitch", "Yaw"] as const;
const bfAxis = (a: number) => (["roll", "pitch", "yaw"] as const)[a]!;

function rateRows(): TuningNumber[] {
  const out: TuningNumber[] = [];
  const kinds = [
    {
      k: "RcRate",
      bf: "rc_rate",
      min: 1,
      max: 255,
      label: "RC rate / centre",
      help: "Betaflight's rc_rate. Actual: the centre sensitivity, ×10 °/s; Betaflight, KISS, Quick: ×0.01; RaceFlight: ×10 °/s. The curve shows what it gives.",
    },
    {
      k: "Rate",
      bf: "srate",
      min: 0,
      max: 255,
      label: "Rate / max",
      help: "Betaflight's srate. Actual, Quick: the maximum rate, ×10 °/s; Betaflight, KISS: the super rate, ×0.01; RaceFlight: acro+ %. Each kind clamps it to its own limit, as Betaflight does.",
    },
    {
      k: "Expo",
      bf: "expo",
      min: 0,
      max: 100,
      label: "Expo",
      help: "Betaflight's expo [%]: a softer centre, the same maximum.",
    },
  ] as const;
  for (const kind of kinds)
    AXES.forEach((ax, a) =>
      out.push({
        key: `drone${ax}${kind.k}` as TuningNumberKey,
        bf: `${bfAxis(a)}_${kind.bf}`,
        part: "rates",
        group: "Drone rates",
        min: kind.min,
        max: kind.max,
        step: 1,
        label: `${ax}: ${kind.label}`,
        help: kind.help,
        expert: false,
      }),
    );
  out.push(
    {
      key: "droneThrMid",
      bf: "thr_mid",
      part: "rates",
      group: "Drone rates",
      min: 0,
      max: 100,
      step: 1,
      unit: "%",
      label: "Throttle mid",
      help: "Betaflight's thr_mid: where the throttle curve's expo bends it.",
      expert: false,
    },
    {
      key: "droneThrExpo",
      bf: "thr_expo",
      part: "rates",
      group: "Drone rates",
      min: 0,
      max: 100,
      step: 1,
      unit: "%",
      label: "Throttle expo",
      help: "Betaflight's thr_expo: a flatter throttle around its mid, for a finer hover.",
      expert: false,
    },
  );
  return out;
}

function gainRows(): TuningNumber[] {
  const out: TuningNumber[] = [];
  AXES.forEach((ax, a) => {
    for (const [t, max, what] of [
      ["P", 250, "the push back towards the rate asked"],
      ["I", 250, "the slow correction of a steady error (wind, an uneven frame)"],
      ["D", 250, "the damping of the rate's changes"],
      ["F", 1000, "feedforward: the stick's own movement sent straight to the motors"],
    ] as const)
      out.push({
        key: `drone${ax}${t}` as TuningNumberKey,
        bf: `${t.toLowerCase()}_${bfAxis(a)}`,
        part: "gains",
        group: "Drone controller",
        min: 0,
        max,
        step: 1,
        label: `${ax} ${t}`,
        help: `Betaflight's ${t.toLowerCase()}_${bfAxis(a)}: ${what}.`,
        expert: true,
      });
  });
  const row = (
    key: TuningNumberKey,
    bf: string,
    part: TuningPart,
    min: number,
    max: number,
    label: string,
    help: string,
    unit?: string,
  ): TuningNumber => ({ key, bf, part, group: "Drone controller", min, max, step: 1, unit, label, help, expert: true });
  out.push(
    row(
      "droneRollDMax",
      "d_max_roll",
      "gains",
      0,
      250,
      "Roll D max",
      "Betaflight's d_max_roll: D raised up to it in quick moves (0: off).",
    ),
    row(
      "dronePitchDMax",
      "d_max_pitch",
      "gains",
      0,
      250,
      "Pitch D max",
      "Betaflight's d_max_pitch: D raised up to it in quick moves (0: off).",
    ),
    row(
      "droneAngleStrength",
      "angle_p_gain",
      "gains",
      0,
      200,
      "Angle strength",
      "Betaflight's angle_p_gain: how hard Angle mode levels it.",
    ),
    row(
      "droneHorizonStrength",
      "horizon_level_strength",
      "gains",
      0,
      100,
      "Horizon strength",
      "Betaflight's horizon_level_strength: how hard Horizon mode levels it near the centre.",
    ),
    row(
      "droneAngleLimit",
      "angle_limit",
      "gains",
      10,
      80,
      "Angle limit",
      "Betaflight's angle_limit: the tilt Angle mode allows at full stick.",
      "°",
    ),
    row(
      "droneTrainerLimit",
      "acro_trainer_angle_limit",
      "gains",
      10,
      80,
      "Acro trainer limit",
      "Betaflight's acro_trainer_angle_limit: the tilt the acro trainer holds it under.",
      "°",
    ),
    row("droneTpaRate", "tpa_rate", "gains", 0, 100, "TPA rate", "Betaflight's tpa_rate: how much D is lowered at full throttle.", "%"),
    row(
      "droneTpaBreakpoint",
      "tpa_breakpoint",
      "gains",
      1000,
      2000,
      "TPA breakpoint",
      "Betaflight's tpa_breakpoint: the throttle (µs) from which TPA lowers D.",
      "µs",
    ),
    row(
      "droneAntiGravity",
      "anti_gravity_gain",
      "gains",
      0,
      250,
      "Anti-gravity",
      "Betaflight's anti_gravity_gain: I boosted in quick throttle moves (0: off).",
    ),
    row(
      "droneItermRelaxCutoff",
      "iterm_relax_cutoff",
      "craft",
      1,
      50,
      "I-term relax cutoff",
      "Betaflight's iterm_relax_cutoff: I held back during quick stick moves (a filter: taken at the next relaunch).",
      "Hz",
    ),
    row(
      "droneGyroLpfHz",
      "gyro_lpf1_dyn_min_hz",
      "craft",
      0,
      1000,
      "Gyro filter",
      "Betaflight's gyro_lpf1_dyn_min_hz: the gyro's low-pass at low throttle, rising to twice it (0: off; taken at the next relaunch).",
      "Hz",
    ),
    row(
      "droneDtermLpfHz",
      "dterm_lpf1_dyn_min_hz",
      "craft",
      0,
      1000,
      "D-term filter",
      "Betaflight's dterm_lpf1_dyn_min_hz: D's low-pass at low throttle, rising to twice it (0: off; taken at the next relaunch).",
      "Hz",
    ),
  );
  return out;
}

function craftRows(): TuningNumber[] {
  const row = (
    key: TuningNumberKey,
    part: TuningPart,
    min: number,
    max: number,
    step: number,
    unit: string,
    label: string,
    help: string,
  ): TuningNumber => ({ key, bf: null, part, group: "Drone airframe", min, max, step, unit, label, help, expert: false });
  return [
    row(
      "droneDryMassG",
      "craft",
      250,
      1500,
      1,
      "g",
      "Mass without its pack",
      "The frame, motors, props and electronics. Its inertia scales with its mass (same geometry). Taken at the next relaunch.",
    ),
    row("droneCells", "craft", 3, 6, 1, "S", "Pack cells", "The pack's cells in series: its voltage. Taken at the next relaunch."),
    row(
      "droneCapacityMah",
      "craft",
      450,
      3000,
      50,
      "mAh",
      "Pack capacity",
      "The pack's nominal capacity: its weight, its flight time and its sag scale with it (estimated). Taken at the next relaunch.",
    ),
    row(
      "droneMotorKv",
      "craft",
      1000,
      3500,
      10,
      "KV",
      "Motor KV",
      "The motors' speed per volt: higher, faster and hungrier on the same props (the winding scaled, estimated). Taken at the next relaunch.",
    ),
    row("droneCamTilt", "view", 0, 60, 1, "°", "FPV camera tilt", "The FPV camera's up-tilt: higher for faster flight. Taken at once."),
    row(
      "droneFov",
      "view",
      70,
      140,
      1,
      "°",
      "FPV camera field",
      "The FPV camera's horizontal field, rectilinear (no fisheye). Taken at once.",
    ),
  ];
}

/** The numeric settings, in their groups' order. */
export const TUNING_NUMBERS: readonly TuningNumber[] = [...rateRows(), ...gainRows(), ...craftRows()];
export const TUNING_BY_KEY: ReadonlyMap<string, TuningNumber> = new Map(TUNING_NUMBERS.map((t) => [t.key, t]));

/** Each preset's pack: its nominal capacity over its measured one (B1: a 6S 1300, 1208 mAh measured) — the share a capacity set
 *  (nominal, as packs are sold) keeps usable. */
const NOMINAL_PER_MEASURED: Record<string, number> = { "fpv5-freestyle": 1300 / 1208 };
/** An airframe's pack's nominal capacity [mAh] (its usable one with its preset's share). */
export function nominalMahOf(af: Airframe): number {
  return Math.round(af.battery.capacityAh * 1000 * (NOMINAL_PER_MEASURED[af.id] ?? 1));
}

const AXIS_OF = { Roll: 0, Pitch: 1, Yaw: 2 } as const;
const PID_COL = { P: 0, I: 1, D: 2, F: 3 } as const;

/** A setting's value read from a controller's configuration and an airframe. */
function readOf(key: TuningNumberKey, c: FcConfig, af: Airframe): number {
  const m = /^drone(Roll|Pitch|Yaw)(RcRate|Rate|Expo|P|I|D|F|DMax)$/.exec(key);
  if (m) {
    const a = AXIS_OF[m[1] as keyof typeof AXIS_OF];
    const ax = c.rates.axes[a];
    switch (m[2]) {
      case "RcRate":
        return ax.rcRate;
      case "Rate":
        return ax.rate;
      case "Expo":
        return ax.expo;
      case "DMax":
        return c.pid.dMax[a]!;
      default:
        return c.pid.pid[a]![PID_COL[m[2] as keyof typeof PID_COL]];
    }
  }
  switch (key) {
    case "droneThrMid":
      return c.rates.thrMid;
    case "droneThrExpo":
      return c.rates.thrExpo;
    case "droneAngleStrength":
      return c.pid.level[0];
    case "droneHorizonStrength":
      return c.pid.level[1];
    case "droneAngleLimit":
      return c.pid.angleLimit;
    case "droneTrainerLimit":
      return c.pid.acroTrainerAngleLimit;
    case "droneTpaRate":
      return c.pid.tpaRate;
    case "droneTpaBreakpoint":
      return c.pid.tpaBreakpoint;
    case "droneAntiGravity":
      return c.pid.antiGravityGain;
    case "droneItermRelaxCutoff":
      return c.pid.itermRelaxCutoff;
    case "droneGyroLpfHz":
      return c.gyro.lpf1DynMinHz;
    case "droneDtermLpfHz":
      return c.pid.dtermLpf1DynMinHz;
    case "droneDryMassG":
      return Math.round((af.mass - af.battery.mass) * 1000);
    case "droneCells":
      return af.battery.cells;
    case "droneCapacityMah":
      return nominalMahOf(af);
    case "droneMotorKv":
      return af.motor.kv;
    case "droneCamTilt":
      return af.camera.tiltDeg;
    case "droneFov":
      return af.camera.fovDeg;
  }
  throw new Error(`tuning: no reader for ${key}`);
}

/** The settings a controller's configuration and an airframe hold (the defaults: the game's controller, the 5″). */
export function tuningOf(c: FcConfig = gameFcConfig(), af: Airframe = FPV5_FREESTYLE): DroneTuning {
  const out = {
    droneRatesType: c.rates.type,
    droneLoopKhz: c.looptimeUs <= 125 ? "8" : "4",
    dronePreset: "fpv5-freestyle",
  } as DroneTuning;
  for (const k of TUNING_NUMBER_KEYS) out[k] = readOf(k, c, af);
  return out;
}

/** The defaults: Betaflight's (the game's crash flip aside, controller.ts gameFcConfig) and the 5″ preset's. */
export const TUNING_DEFAULTS: Readonly<DroneTuning> = Object.freeze(tuningOf());

/** A value brought inside its setting's range and step (a stored or typed value: never refused, clamped as Betaflight does). */
export function clampTuning(key: TuningNumberKey, v: number): number {
  const t = TUNING_BY_KEY.get(key)!;
  if (!Number.isFinite(v)) return TUNING_DEFAULTS[key];
  const s = Math.round((v - t.min) / t.step) * t.step + t.min;
  return Math.min(t.max, Math.max(t.min, +s.toFixed(6)));
}

/** The controller's configuration these settings fly: the game's, its numbers replaced, the rates clamped by their kind. */
export function fcConfigOf(t: DroneTuning): FcConfig {
  // (DS7: a photo drone's controller is its own — Angle under its pilot, drone/photo.ts)
  if (isPhotoTuning(t)) return photoFcConfig();
  const c = gameFcConfig();
  const v = (k: TuningNumberKey) => clampTuning(k, t[k]);
  c.looptimeUs = t.droneLoopKhz === "4" ? 250 : 125;
  const type: RatesType = RATES_TYPES.includes(t.droneRatesType) ? t.droneRatesType : "actual";
  AXES.forEach((ax, a) => {
    c.rates.axes[a] = { rcRate: v(`drone${ax}RcRate`), rate: v(`drone${ax}Rate`), expo: v(`drone${ax}Expo`) };
    const g = c.pid.pid[a]!;
    g[0] = v(`drone${ax}P`);
    g[1] = v(`drone${ax}I`);
    g[2] = v(`drone${ax}D`);
    g[3] = v(`drone${ax}F`);
  });
  c.rates.type = type;
  c.rates.thrMid = v("droneThrMid");
  c.rates.thrExpo = v("droneThrExpo");
  c.rates = clampRatesProfile(c.rates);
  c.pid.dMax[0] = v("droneRollDMax");
  c.pid.dMax[1] = v("dronePitchDMax");
  c.pid.level[0] = v("droneAngleStrength");
  c.pid.level[1] = v("droneHorizonStrength");
  c.pid.angleLimit = v("droneAngleLimit");
  c.pid.acroTrainerAngleLimit = v("droneTrainerLimit");
  c.pid.tpaRate = v("droneTpaRate");
  c.pid.tpaBreakpoint = v("droneTpaBreakpoint");
  c.pid.antiGravityGain = v("droneAntiGravity");
  c.pid.itermRelaxCutoff = v("droneItermRelaxCutoff");
  // (the dynamic low-passes: min set, max twice it — Betaflight's own defaults' ratio, 250/500 and 75/150; 0 turns both off)
  const gyro = v("droneGyroLpfHz");
  c.gyro.lpf1DynMinHz = gyro;
  c.gyro.lpf1DynMaxHz = 2 * gyro;
  c.gyro.lpf1StaticHz = gyro;
  const dterm = v("droneDtermLpfHz");
  c.pid.dtermLpf1DynMinHz = dterm;
  c.pid.dtermLpf1DynMaxHz = 2 * dterm;
  c.pid.dtermLpf1StaticHz = dterm;
  return c;
}

/**
 * The airframe these settings fly, from its preset (`base`). Each derived number scales from the preset's own, the law said:
 *  · the pack: its mass with its energy (cells × capacity), its resistances with its cells over its capacity (cells in series,
 *    their plates in proportion to capacity), its polarisation's time constant kept; its usable capacity in the preset's measured
 *    share of nominal (B1: 1208 of 1300) — ESTIMATED;
 *  · the all-up mass: the dry mass and the pack's; the inertia with the mass (the same geometry); the rotors' linear drag as the
 *    preset derives it, d·m/(4 ω_hover), ω_hover ∝ √m — derived;
 *  · the motors: KV set, the winding's resistance as (KV₀/KV)² (turns ∝ 1/KV on the same stator, their resistance ∝ turns²) and its
 *    no-load current as KV/KV₀ — ESTIMATED (a real motor of another KV is another motor);
 *  · the camera: tilt and field as set.
 */
export function airframeOf(t: DroneTuning, base: Airframe = FPV5_FREESTYLE): Airframe {
  // (DS7: a photo drone flies its own airframe — the FPV's numbers are not its own)
  const p = presetOf(t.dronePreset);
  if (p.family === "photo") return p;
  const v = (k: TuningNumberKey) => clampTuning(k, t[k]);
  // (DS8: a whoop, a cinewhoop, a 7″ fly as built — the dry mass, pack and KV rows are the 5″'s —; the camera is the pilot's)
  if (p !== base && p.id !== base.id) return { ...p, camera: { tiltDeg: v("droneCamTilt"), fovDeg: v("droneFov") } };
  const b = base.battery;
  const nominal0 = nominalMahOf(base);
  const cells = v("droneCells");
  const mah = v("droneCapacityMah");
  const energy = (cells / b.cells) * (mah / nominal0);
  const resist = cells / b.cells / (mah / nominal0);
  const packMass = b.mass * energy;
  const mass = v("droneDryMassG") / 1000 + packMass;
  const m = mass / base.mass;
  const kv = v("droneMotorKv");
  return {
    ...base,
    mass,
    inertia: [base.inertia[0] * m, base.inertia[1] * m, base.inertia[2] * m],
    rotorDrag: base.rotorDrag * Math.sqrt(m),
    motor: { ...base.motor, kv, rm: base.motor.rm * (base.motor.kv / kv) ** 2, i0: base.motor.i0 * (kv / base.motor.kv) },
    battery: {
      ...b,
      cells,
      capacityAh: b.capacityAh * (mah / nominal0),
      r0: b.r0 * resist,
      r1: b.r1 * resist,
      c1: b.c1 / resist,
      mass: packMass,
    },
    camera: { tiltDeg: v("droneCamTilt"), fovDeg: v("droneFov") },
  };
}

/**
 * The FPV camera's tilt once the model `to` is taken [°]: its own while the player has left it alone — it is still the own tilt of a model
 * (`from` null: the drone only just taken, still the setting's default) —, else the player's. Each model had its own and all flew at 30°
 * until 29 Dec 2026. A photo drone's gimbal is not this setting's.
 */
export function camTiltTaken(from: string | null, to: string, tilt: number): number {
  const P = presetOf(to as DroneTuning["dronePreset"]);
  if (P.family === "photo" || from === to) return tilt;
  const alone =
    from === null
      ? tilt === FPV5_FREESTYLE.camera.tiltDeg
      : AIRFRAME_PRESETS.some((a) => a.family !== "photo" && a.camera.tiltDeg === tilt);
  return alone ? P.camera.tiltDeg : tilt;
}

/** What differs between two settings, by when it is taken. */
export function tuningChanges(a: DroneTuning, b: DroneTuning): Set<TuningPart> {
  const out = new Set<TuningPart>();
  if (a.droneRatesType !== b.droneRatesType) out.add("rates");
  if (a.droneLoopKhz !== b.droneLoopKhz || a.dronePreset !== b.dronePreset) out.add("craft");
  for (const t of TUNING_NUMBERS) if (a[t.key] !== b[t.key]) out.add(t.part);
  return out;
}

/** The drone's settings read out of the game's (any object holding them). */
export function tuningFrom(s: DroneTuning): DroneTuning {
  const out = { droneRatesType: s.droneRatesType, droneLoopKhz: s.droneLoopKhz, dronePreset: s.dronePreset } as DroneTuning;
  for (const k of TUNING_NUMBER_KEYS) out[k] = s[k];
  return out;
}
