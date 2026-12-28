// The Space Shuttle's systems (docs/PLAN-NAVETTE-HELICOPTERES.md, N10), from the Shuttle Crew Operations Manual: three fuel cells on three main
// buses and three alternating ones (2.8), three auxiliary power units each driving its hydraulic system, cooled by its water boiler (2.1),
// two water loops giving the cabin's and the avionics' heat to two Freon loops, cooled by the radiators, the flash evaporator or the ammonia
// boilers (2.9), the cabin's two gases (2.9), the main propulsion's helium (2.16), the heaters, the doors of its belly and its nose (2.17),
// the smoke detectors, the caution and warning lights (2.2).
//
// The switches are the flight deck's (assets/shuttle/shuttle-cockpit.bin), by their property without its prefix: whatever moves one — the
// crew's hand, the checklist's action, the flight engineer who sets them phase by phase (`engineer`) — moves the same. Pure: a state and a
// step in, what it does to the flight out. Units: the manual's (volts, kW, psi, °F, pounds an hour), masses in kg, times in seconds.

import { type AlignIn, type AlignState, checkAlign, freshAlign, stepAlign, worstOf } from "./alignment";
import { FLOOD_SWITCHES } from "./baylights";
import {
  BACKUP,
  breakGpc,
  breakSet,
  checkDps,
  commander,
  type Dps,
  type DpsWorld,
  engage,
  freshDps,
  GPC_SWITCHES,
  gpcLight,
  loadDps,
  secure,
  stepDps,
  stringsAlive,
  works,
} from "./computers";

import {
  attitudeKnown,
  freshNav,
  imuWorks,
  NAV_SWITCHES,
  type NavIn,
  navLoads,
  type NavState,
  type NavWorld,
  probeReads,
  stepNav,
} from "./navigation";

import { freshKu, inTouch, type KuState, kuVoice, RADIO_SWITCHES, type RadioIn, type RadioWorld, sBand, stepKu, uhf } from "./radios";

export type OrbiterPhase = "pad" | "ascent" | "orbit" | "entry" | "ground";
/** what the switches are set for: the phases, and before the entry the deorbit — one auxiliary power unit, the bay shut */
export type OrbiterConfig = OrbiterPhase | "deorbit";
export type OrbiterFaultKind = "bus" | "fuelCell" | "apu" | "freon" | "cabinLeak" | "avFire" | "scrubber" | "gpc" | "gpcSet";
/** a failure under way: which unit (0…2; a Freon loop: 0, 1; a computer: 0…4) */
export interface OrbiterFault {
  kind: OrbiterFaultKind;
  unit: number;
}

type T3<T = number> = [T, T, T];
const three = <T>(f: (i: number) => T): T3<T> => [f(0), f(1), f(2)];
const U = [0, 1, 2] as const;
const n = (base: string, i: number, rest: string) => `${base}${i ? `[${i}]` : ""}/${rest}`;
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
/** towards `to`, in `tau` seconds */
const near = (x: number, to: number, tau: number, dt: number) => to + (x - to) * Math.exp(-dt / tau);

// ------------------------------------------------------------------------------------------------------------------ the figures

export const CELL = { max: 12, open: 33.5, drop: 0.5, line: 0.6, stack: 202, stop: 290 } as const;
/** the reactants of a kilowatt-hour [kg]; what five pairs of tanks hold [kg] */
export const REACTANT = { o2: 0.339, h2: 0.0425 } as const;
export const CRYO = { sets: 5, o2: 354, h2: 41.7, pO2: 850, pH2: 220 } as const;
/** an auxiliary power unit: its hydrazine and its boiler's water [kg], what they use [kg/s]; its speeds [%] */
export const APU = { fuel: 147.4, burn: 0.0243, water: 64.4, boil: 0.011, norm: 103, high: 113, low: 80, over: 129 } as const;
export const HYD = { norm: 3050, low: 800, circ: 310, rest: 64, ok: 2400 } as const;
/** what each cooling takes [kW]: the radiators, the evaporator's topping and high-load nozzles, the ammonia; the supply water, the ammonia's
 *  two tanks [kg]; what a kilowatt evaporates [kg/s] */
export const COOL = { rad: 17.9, top: 8.8, high: 34, nh3: 33, supply: 305, nh3Kg: 44.5, water: 1 / 2350, ammonia: 1 / 1290 } as const;
/** the heights the evaporator works above, the ammonia below [m] */
export const EVAPORATES = 30_500;
export const AMMONIA = 36_500;
const CREW = 7;
/** the cabin [psi]; what a psi of it weighs [kg]: oxygen, nitrogen (65.8 m³ at 21 °C) */
export const CABIN = { total: 14.7, o2: 3.2, kgO2: 5.94, kgN2: 5.2, n2Kg: 61 } as const;
/** the main engines' helium [psi]: full, what a second of their burn takes */
const HELIUM = { full: 4350, burn: 4.2, pneu: 4300, after: 1150, least: 400 } as const;
/** what is left in the engines' pipes at their cut-off [kg]; dumped in [s]; the pressure they rise to undumped, held for the entry [psi] */
export const PIPES = { lo2: 1700, lh2: 650, dump: 120, warm: 42, held: 20 } as const;

// ------------------------------------------------------------------------------------------------------------------ the switches

const HEATED = {
  apuTank: U.map((i) => [n("apu/apu", i, "tank-heater-A-status"), n("apu/apu", i, "tank-heater-B-status")]),
  apuBed: U.map((i) => [n("apu/apu", i, "gg-bed-heater-status")]),
  apuLube: U.map((i) => [n("apu/apu", i, "lube-line-heater-status")]),
  omsLeft: [["oms-hardware/heater-left-A-status", "oms-hardware/heater-left-B-status"]],
  omsRight: [["oms-hardware/heater-right-A-status", "oms-hardware/heater-right-B-status"]],
  omsCross: [["oms-hardware/heater-crossfeed-A-status", "oms-hardware/heater-crossfeed-B-status"]],
  rcsFwd: [["rcs-hardware/heater-fwd-status"]],
  jetsFwd: [1, 2, 3, 4, 5].map((k) => [`rcs-hardware/heater-fwd-${k}-status`]),
  jetsPod: [1, 2, 3, 4, 5].map((k) => [`rcs-hardware/heater-pod-${k}-status`]),
  rudder: [["rudder-spd-brake-heat-a-status", "rudder-spd-brake-heat-b-status"]],
  flap: [["body-flap-heat-a-status", "body-flap-heat-b-status"]],
  elevon: [["elevon-heat-a-status", "elevon-heat-b-status"]],
  aft: [["aft-fuselage-heat-a-status", "aft-fuselage-heat-b-status"]],
  arm: [["rms/thermal/port-heater-A-switch", "rms/thermal/port-heater-B-switch"]],
  dish: [["mechanical/ku-antenna-heater-cb"], ["mechanical/ku-antenna-cable-heater-cb"]],
} as const;
export type Heated = keyof typeof HEATED;
const HEATERS = Object.values(HEATED).flat(2);
const CRYO_HEAT = (["o2", "h2"] as const).flatMap((g) =>
  [1, 2, 3].flatMap((k) => ["a", "b"].map((s) => `dummy/switch/${g}-tank${k}${s}-heat`)),
);

/** a momentary switch (its lever springs back to the middle): the valve or the relay it moves */
export const MOMENTARY: Record<string, string> = Object.fromEntries([
  ...U.flatMap((i) => [
    [n("electrical/fc", i, "reactant-valve-status-pos"), n("electrical/fc", i, "reactant-valve-status")],
    [n("electrical/fc", i, "fc-start-cmd-pos"), n("electrical/fc", i, "fc-start-cmd")],
    [n("electrical/fc", i, "bus-connector-status-pos"), n("electrical/fc", i, "bus-connector-status")],
    [n("electrical/bus", i, "tie-switch-pos"), n("electrical/bus", i, "tie-switch")],
    [n("electrical/ac", i, "inverter-power-switch-pos"), n("electrical/ac", i, "inverter-power-switch")],
    [n("electrical/ac", i, "inv-ac-switch-pos"), n("electrical/ac", i, "inv-ac-switch")],
  ]),
  ...["h2-man-valve-1", "h2-man-valve-2", "o2-man-valve-1", "o2-man-valve-2", "pl-pri-fc3", "pl-pri-mn-b", "pl-pri-mn-c"].map((k) => [
    `dummy/R1-panel-dummy/${k}-pos`,
    `dummy/R1-panel-dummy/${k}`,
  ]),
]);
/** FlightGear's names of panel R1's: its manifolds' valves, its payload buses */
const R1 = "dummy/R1-panel-dummy";
const PHASES = ["a", "b", "c"] as const;
/** the payload's three primary feeds, the bus each takes from */
const FEEDS = [
  ["pl-pri-fc3", 2],
  ["pl-pri-mn-b", 1],
  ["pl-pri-mn-c", 2],
] as const;
/** the main propulsion's fill and drain valves (panel R4) */
const DRAINS = (g: "LO2" | "LH2") => [`propellant/${g}-outboard-status`, `propellant/${g}-inboard-status`];

/** Every switch the systems read, where it stands with the orbiter powered on its pad (those of the deck that change nothing here are not
 *  in it: their tooltip says so — deckgame.ts). */
export const SWITCHES: Record<string, number> = {
  ...GPC_SWITCHES,
  ...Object.fromEntries(
    U.flatMap((i) => [
      [n("electrical/fc", i, "reactant-valve-status"), 1],
      [n("electrical/fc", i, "fc-start-cmd"), 1],
      [n("electrical/fc", i, "fc-controller-power-ovhd"), 1],
      [n("electrical/fc", i, "bus-connector-status"), 1],
      [n("electrical/fc", i, "purge-valve-status"), 0],
      [n("electrical/bus", i, "tie-switch"), 0],
      [n("electrical/ac", i, "inverter-power-switch"), 1],
      [n("electrical/ac", i, "inv-ac-switch"), 1],
      [n("electrical/ess", i, "ess-power-fc-switch"), 1],
      [n("electrical/ess", i, "ess-power-buses-switch"), 1],
      [n("apu/apu", i, "apu-operate"), 0],
      [n("apu/apu", i, "apu-speed-select"), 0],
      [n("apu/apu", i, "hyd-pump-pressure-select"), 0],
      [n("apu/apu", i, "apu-controller-power"), 0],
      [n("apu/apu", i, "fuel-valve-status"), 0],
      [n("apu/apu", i, "hyd-circ-pump-cmd"), -1],
      [n("apu/apu", i, "hyd-circ-pump-pwr-sel"), 1],

      [n("apu/apu", i, "boiler-power-status"), 0],
      [n("apu/apu", i, "boiler-N2-valve-status"), 0],
      [n("eclss/avbay", i, "fan-A-switch"), i === 0 ? 1 : 0],
      [n("eclss/avbay", i, "fan-B-switch"), i === 0 ? 0 : 1],
      [n("mps/engine", i, "controller-A-power-switch-status"), 1],
      [n("mps/engine", i, "controller-B-power-switch-status"), 1],
      [n("mps/engine", i, "helium-isolation-valve-A-status"), 1],
      [n("mps/engine", i, "helium-isolation-valve-B-status"), 1],

      // (its bus's sensor: −1 OFF, 0 MONITOR, 1 AUTO TRIP; its three phases' breakers)
      [n("electrical/ac", i, "ac-bus-snsr"), 0],
      ...PHASES.map((p) => [n("electrical/ac", i, `ac-cont-${i + 1}${p}`), 1]),
      [n("apu/apu", i, "boiler-heater-status"), 1],
      [n("apu/apu", i, "tvc-isolation-valve-status"), 1],
      [n("mps/engine", i, "helium-interconnect-valve-status"), 0],
      [`dummy/switch/cont-bus-pwr-mn-${PHASES[i]}`, 1],
      // (a tank's heaters' detector: 0 TEST, 2 RESET, sprung to its middle)
      [`dummy/switch/o2-tank${i + 1}-r-t`, 1],

      [`landing/brake-isolation-valve-${i + 1}-status`, 1],
      [`fire-suppression/avbay-${i + 1}-arm-switch`, 0],
    ]),
  ),
  "electrical/purge-heater-switch": 0,
  ...NAV_SWITCHES,
  ...RADIO_SWITCHES,
  ...Object.fromEntries(["h2", "o2"].flatMap((g) => [1, 2].map((k) => [`${R1}/${g}-man-valve-${k}`, 1]))),
  [`${R1}/pl-pri-fc3`]: 0,
  [`${R1}/pl-pri-mn-b`]: 1,
  [`${R1}/pl-pri-mn-c`]: 0,
  "dummy/switch/pl-cabin": 1,
  "dummy/switch/pl-aux": 1,
  "dummy/switch/pl-aft-mn-b": 1,
  "dummy/switch/pl-aft-mn-c": 0,
  // (the Freon's share: 0 the cabin's exchanger, 1 the payload's)
  "dummy/switch/flow-prop-vlv-loop1": 0,
  "dummy/switch/flow-prop-vlv-loop2": 0,
  "dummy/switch/sd-circuit-test": 0,
  "eclss/nitrogen/sys1-o2-n2-cntrl-valve-status": 1,
  "eclss/nitrogen/sys2-o2-n2-cntrl-valve-status": 1,
  // (the main propulsion: 0 INHIBIT, 1 AUTO, 2 ENABLE; its helium's crossover and pneumatic valves; its manifolds' pressure; the liquids' drains)
  "mps/limit-shutdown-enable": 1,
  "mps/backup-LH2-valve-status": 0,
  "mps/helium-isolation-valve-Px-status": 0,
  "mps/helium-isolation-valve-P-status": 1,
  "mps/LH2-manifold-valve-status": 0,
  "mps/LO2-manifold-valve-status": 0,
  ...Object.fromEntries((["LO2", "LH2"] as const).flatMap(DRAINS).map((k) => [k, 0])),
  "rms/retention-power-1-switch": 1,
  "rms/retention-power-2-switch": 1,
  ...Object.fromEntries(["arm", "shl", "fwd", "mid", "aft"].map((k) => [`rms/rms-port-jett-${k}-switch`, 0])),
  // (the hand controllers' power, panels F7, F8, A6; the boosters' and the tank's separation, panel C3: 0 AUTO)
  "fcs/controller-power-cdr": 1,
  "fcs/controller-power-plt": 1,
  "fcs/controller-power-aft": 1,
  "sep/srb-mode": 0,
  "sep/et-mode": 0,

  ...Object.fromEntries(CRYO_HEAT.map((k) => [k, k.includes("a-heat") ? 1 : 0])),
  ...Object.fromEntries(HEATERS.map((k) => [k, /(-B-|-b-)/.test(k) ? 0 : 1])),
  "atcs/water-pump-1-status": 0,
  "atcs/water-pump-2-status": 1,
  "atcs/freon-pump-1-status": 1,
  "atcs/freon-pump-2-status": 1,
  "atcs/out-temp-hi-status": 2,
  "atcs/rad-controller-1-status": 0,
  "atcs/rad-controller-2-status": 0,
  "atcs/flow-bypass-1-status": 1,
  "atcs/flow-bypass-2-status": 1,
  "atcs/fes-controller-A-status": 1,
  "atcs/fes-controller-B-status": 0,
  "atcs/fes-controller-sec-status": 0,
  "atcs/fes-hi-load-status": 1,
  "atcs/fes-heater-left-status": 1,
  "atcs/fes-heater-right-status": 1,
  "atcs/fes-fdln-A-heater-status": 1,
  "atcs/fes-fdln-B-heater-status": 1,
  "atcs/topping-duct-heater-switch": 1,
  "atcs/hiload-duct-heater-switch": 1,
  "atcs/nh3-controller-A-switch": 0,
  "atcs/nh3-controller-B-switch": 0,
  "eclss/cabin/fan-A-switch": 1,
  "eclss/cabin/fan-B-switch": 0,
  "eclss/cabin/vent-valve": 0,
  "eclss/cabin/vent-isolation-valve": 0,
  "eclss/avbay/imu-fan-A-switch": 0,
  "eclss/avbay/imu-fan-B-switch": 1,
  "eclss/avbay/imu-fan-C-switch": 0,
  ...Object.fromEntries(
    [1, 2].flatMap((k) => [
      [`eclss/oxygen/sys${k}-o2-supply-valve-status`, k === 1 ? 1 : 0],
      [`eclss/oxygen/sys${k}-o2-xovr-valve-status`, k === 1 ? 1 : 0],
      [`eclss/nitrogen/sys${k}-n2-supply-valve-status`, k === 1 ? 1 : 0],
      [`eclss/nitrogen/sys${k}-n2-reg-inlet-valve-status`, k === 1 ? 1 : 0],
    ]),
  ),

  ...Object.fromEntries(["LO2", "LH2"].flatMap((g) => ["left", "center", "right"].map((s) => [`propellant/${g}-${s}-prevalve-status`, 1]))),
  "mechanical/et-umbilical-door-mode": 0,
  "mechanical/et-door-cl-latch-cmd": 1,
  "mechanical/et-door-left-cmd": 0,
  "mechanical/et-door-right-cmd": 0,
  "mechanical/et-door-left-latch-cmd": 0,
  "mechanical/et-door-right-latch-cmd": 0,
  "mechanical/star-tracker-y-switch": 1,
  "mechanical/star-tracker-z-switch": 1,
  "mechanical/star-tracker-sys1-switch": 0,
  "mechanical/star-tracker-sys2-switch": 0,
  "mechanical/pb-mechanical-sys1-pwr": 0,
  "mechanical/pb-mechanical-sys2-pwr": 0,
  "mechanical/pb-door-sys1-enable": 0,
  "mechanical/pb-door-sys2-enable": 0,
  "mechanical/ku-antenna-deploy-switch": 0,
  "mechanical/ku-antenna-direct-stow-switch": 0,
  "mechanical/ku-antenna-elec-cb": 1,

  ...Object.fromEntries(FLOOD_SWITCHES.map((k) => [k, 0])),
  "cws/cw-mode": 1,
  ...Object.fromEntries(
    [
      ...["radar-alt1", "radar-alt2", "adta1", "adta2", "adta3", "adta4"],
      ...["nose-wheel", "drag-chute-sys1", "drag-chute-sys2", "rms-oms-qty-gauge", "event-timer-aft", "event-timer-fwd"],
      ...["mission-timer-aft", "mission-timer-fwd", "fire-suppr-bay1", "fire-suppr-bay2", "fire-suppr-bay3", "smoke-detn-cabin"],
      ...["smoke-detn-bay-1A2B", "smoke-detn-bay-1B3A", "smoke-detn-bay-2A3B", "smoke-detn-lr-flt-dk"],
    ].map((k) => [`circuit-breakers/${k}`, 1]),
  ),
  ...Object.fromEntries(
    ["L1", "L2", "C1", "C2", "C3", "C4", "C5", "R1", "R2", "R11", "A6"].map((k) => [`electrical/display/${k}-pwr-switch`, 1]),
  ),
};

/** the bus of each display (the deck's own wiring: 0 main A, 1 main B, 2 main C) */
export const DISPLAY_BUS: Record<string, number> = { C1: 0, C5: 0, R1: 0, L2: 1, C2: 1, C4: 1, L1: 2, C3: 2, R2: 2, R11: 2, A6: 2 };
/** the flight deck's engines are left, right, centre; the game's: upper (centre), left, right */
export const ENGINE_AT = [2, 0, 1] as const;
/** the alternating buses of each engine's two controllers (left: 2 and 3, right: 3 and 1, centre: 1 and 2) */
const ENGINE_AC = [
  [1, 2],
  [2, 0],
  [0, 1],
] as const;

// ------------------------------------------------------------------------------------------------------------------ the state

export interface OrbiterState {
  /** the switches moved from SWITCHES */
  sw: Record<string, number>;
  /** the phase the flight engineer has set them for; null: not begun */
  phase: OrbiterConfig | null;
  /** the reactants left in each pair of tanks [kg] */
  o2: number[];
  h2: number[];
  cells: T3<{ on: boolean; stack: number; dead: boolean; foul: number }>;
  /** (`asked`: the seconds since it was switched on) */
  apus: T3<{ fuel: number; water: number; speed: number; oil: number; dead: boolean; over: boolean; asked: number }>;
  hyd: T3<{ psi: number; oil: number }>;
  /** the Freon loops: the evaporator's outlet, the radiators' [°F]; their pump A dead */
  freon: [{ out: number; rad: number; dead: boolean }, { out: number; rad: number; dead: boolean }];
  supply: number;
  nh3: [number, number];
  /** the cabin: its two gases [psi], its carbon dioxide [mmHg], its heat [°F], the pressure's rate [psi/min], what flows in [lb/h] */
  cabin: { o2: number; n2: number; co2: number; temp: number; rate: number; inO2: number; inN2: number };
  n2: [number, number];
  bays: T3<{ temp: number; smoke: number; fire: number; halon: boolean; lost: boolean }>;
  /** the temperatures of what is heated [°F] */
  warm: Record<Heated, number[]>;
  /** the main engines' helium [psi]: left, right, centre, the pneumatic one's */
  he: [number, number, number, number];
  /** the positions 0…1: the belly's doors (left, right, their latches, the centreline's), the star trackers', the Ku antenna */
  doors: { left: number; right: number; leftLatch: number; rightLatch: number; centre: number; y: number; z: number; ku: number };
  /** the five computers (computers.ts); the navigation (navigation.ts) */
  dps: Dps;
  nav: NavState;
  /** its inertial units' alignment, its star trackers (alignment.ts) — none in a flight saved before N34 */
  align?: AlignState;
  /** the dish on its boom (radios.ts); who carries the voice; Houston hears it */
  ku: KuState;
  voice: { s: boolean; uhf: boolean; ku: boolean; touch: boolean };
  /** what the climb leaves in the main engines' pipes [kg]: oxygen, hydrogen; their pressure [psi]; the dump under way [s left] */
  pipes: { lo2: number; lh2: number; psi: number; dump: number };
  /** the oxygen tanks' heaters cut by their detector */
  tripped: T3<boolean>;
  /** the caution and warning lights on, those the crew has silenced the tone of */
  lit: string[];
  heard: string[];
}

export function freshOrbiter(): OrbiterState {
  return {
    sw: {},
    phase: null,
    o2: Array.from({ length: CRYO.sets }, () => CRYO.o2),
    h2: Array.from({ length: CRYO.sets }, () => CRYO.h2),
    cells: three(() => ({ on: true, stack: CELL.stack, dead: false, foul: 0 })),
    apus: three(() => ({ fuel: APU.fuel, water: APU.water, speed: 0, oil: 70, dead: false, over: false, asked: 0 })),
    hyd: three(() => ({ psi: HYD.rest, oil: 70 })),
    freon: [
      { out: 39, rad: 38, dead: false },
      { out: 39, rad: 38, dead: false },
    ],
    supply: COOL.supply * 0.8,
    nh3: [COOL.nh3Kg / 2, COOL.nh3Kg / 2],
    cabin: { o2: CABIN.o2, n2: CABIN.total - CABIN.o2, co2: 2.5, temp: 72, rate: 0, inO2: 0.5, inN2: 0 },
    n2: [CABIN.n2Kg, CABIN.n2Kg],
    bays: three(() => ({ temp: 84, smoke: 0, fire: 0, halon: false, lost: false })),
    warm: Object.fromEntries(Object.entries(HEATED).map(([k, v]) => [k, v.map(() => 68)])) as Record<Heated, number[]>,
    he: [HELIUM.full, HELIUM.full, HELIUM.full, HELIUM.pneu],
    doors: { left: 0, right: 0, leftLatch: 0, rightLatch: 0, centre: 1, y: 0, z: 0, ku: 0 },
    dps: freshDps(),
    nav: freshNav(),
    align: freshAlign(),
    ku: freshKu(),
    voice: { s: true, uhf: true, ku: false, touch: true },
    pipes: { lo2: 0, lh2: 0, psi: 0, dump: 0 },
    tripped: [false, false, false],
    lit: [],
    heard: [],
  };
}

/** A switch's place now. */
export const at = (S: OrbiterState, k: string): number => S.sw[k] ?? SWITCHES[k] ?? 0;
/** A switch moved (false: not one of the systems'). Only what differs from its place on the pad is kept. */
export function move(S: OrbiterState, k: string, v: number): boolean {
  if (!(k in SWITCHES) || !Number.isFinite(v)) return false;
  if (v === SWITCHES[k]) delete S.sw[k];
  else S.sw[k] = v;
  return true;
}
const set = (S: OrbiterState, m: Record<string, number>) => {
  for (const k in m) move(S, k, m[k]!);
};
const on = (S: OrbiterState, k: string) => at(S, k) !== 0;

// ------------------------------------------------------------------------------------------------------------------ the flight engineer

const apuSet = (run: boolean): Record<string, number> =>
  Object.fromEntries(
    U.flatMap((i) => [
      [n("apu/apu", i, "apu-operate"), run ? 1 : 0],
      [n("apu/apu", i, "apu-controller-power"), run ? 1 : 0],
      [n("apu/apu", i, "fuel-valve-status"), run ? 1 : 0],
      [n("apu/apu", i, "hyd-pump-pressure-select"), run ? 1 : 0],
      [n("apu/apu", i, "boiler-power-status"), run ? 1 : 0],
      [n("apu/apu", i, "boiler-N2-valve-status"), run ? 1 : 0],
    ]),
  );
const radiators = (flow: boolean): Record<string, number> => ({
  "atcs/rad-controller-1-status": flow ? 1 : 0,
  "atcs/rad-controller-2-status": flow ? 1 : 0,
  "atcs/flow-bypass-1-status": flow ? 0 : 1,
  "atcs/flow-bypass-2-status": flow ? 0 : 1,
});
const floods = (lit: 0 | 1): Record<string, number> => Object.fromEntries(FLOOD_SWITCHES.map((k) => [k, lit]));
/** The checklists' switches of each phase: what the flight engineer sets as it begins. */
const CONFIG: Record<OrbiterConfig, Record<string, number>> = {
  pad: { ...apuSet(false), ...radiators(false) },
  ascent: { ...apuSet(true), ...radiators(false), "atcs/fes-hi-load-status": 1 },
  orbit: {
    ...apuSet(false),
    ...floods(1),
    "atcs/fes-hi-load-status": 2,
    "mechanical/star-tracker-sys1-switch": 1,
    "mechanical/et-door-cl-latch-cmd": 0,
    "mechanical/et-door-left-cmd": 1,
    "mechanical/et-door-right-cmd": 1,
    "mechanical/et-door-left-latch-cmd": 1,
    "mechanical/et-door-right-latch-cmd": 1,
  },
  // (the first unit alone, five minutes before the burn: its engines' nozzles steered; the two others thirteen minutes before the air)
  deorbit: {
    ...Object.fromEntries(Object.entries(apuSet(true)).map(([k, v]) => [k, k.includes("[") ? 0 : v])),
    ...radiators(false),
    ...floods(0),
    "atcs/fes-hi-load-status": 1,
    "mechanical/star-tracker-sys1-switch": -1,
    "mechanical/ku-antenna-deploy-switch": 0,
  },
  entry: {
    ...apuSet(true),
    "mps/LO2-manifold-valve-status": 1,
    "mps/LH2-manifold-valve-status": 1,
    ...radiators(false),
    ...floods(0),
    "atcs/fes-hi-load-status": 1,
    "atcs/nh3-controller-A-switch": 1,
    "mechanical/star-tracker-sys1-switch": -1,
    "mechanical/ku-antenna-deploy-switch": 0,
  },
  ground: { ...apuSet(false), "atcs/nh3-controller-A-switch": 1 },
};
/** the phase's switches, set by the flight engineer (the game's other commands count on them) */
export function configure(S: OrbiterState, phase: OrbiterConfig) {
  set(S, CONFIG[phase]);
  set(S, enter(S, phase));
}
/** The phase entered: the computers' programmes loaded, orbit's or flight's (« OPS 2 », « OPS 1 », « OPS 3 »). The switches it takes —
 *  nobody's hand on them here. */
export function enter(S: OrbiterState, phase: OrbiterConfig): Record<string, number> {
  const was = S.phase;
  S.phase = phase;
  return was === null || (was === "orbit") !== (phase === "orbit") ? loadDps(S.dps, phase === "orbit") : {};
}
/** what the computers read of the orbiter */
export const dpsWorld = (S: OrbiterState, P: Power): DpsWorld => ({
  at: (k) => at(S, k),
  power: P.main.some((v) => v > 24),
  burnt: (bay) => S.bays[bay]!.lost,
});
/** what its navigation reads of the orbiter */
export const navWorld = (S: OrbiterState, P: Pick<Power, "main">): NavWorld => ({ at: (k) => at(S, k), main: P.main });
export const radioWorld = (S: OrbiterState, P: Pick<Power, "main">): RadioWorld => ({
  at: (k) => at(S, k),
  power: P.main.some((v) => v > 24),
  out: S.doors.ku > 0.98,
});
/** The control buses alive (panel R1), one at least on its main bus: without them no motor, no relay moves. */
export const controlled = (S: OrbiterState, P: Pick<Power, "main">): boolean =>
  U.some((i) => P.main[i]! > 24 && on(S, `dummy/switch/cont-bus-pwr-mn-${PHASES[i]}`));
/** The payload's own electricity: one of its three primary feeds alive. */
export const payloadFed = (S: OrbiterState, P: Pick<Power, "main">): boolean =>
  FEEDS.some(([k, i]) => on(S, `${R1}/${k}`) && P.main[i] > 24);
/** its berth's latches: their logic, the payload's electricity */
export const latchesFed = (S: OrbiterState, P: Pick<Power, "main">): boolean =>
  payloadFed(S, P) && [1, 2].some((k) => on(S, `rms/retention-power-${k}-switch`));
/** The arm cut off its pedestals: armed, its shoulder and its three cradles fired. */
export const armCut = (S: OrbiterState): boolean =>
  ["arm", "shl", "fwd", "mid", "aft"].every((k) => on(S, `rms/rms-port-jett-${k}-switch`));
/** The payload bay's doors as the flight engineer readies them: their power, their latches' — and the radiators flowing once they are open. */
export function bayReady(S: OrbiterState, open: boolean) {
  const k = open ? 1 : 0;
  set(S, {
    "mechanical/pb-mechanical-sys1-pwr": 1,
    "mechanical/pb-mechanical-sys2-pwr": 1,
    "mechanical/pb-door-sys1-enable": 1,
    "mechanical/pb-door-sys2-enable": 1,
    "mechanical/ku-antenna-deploy-switch": k,
    ...radiators(open),
  });
}
/** The payload bay's doors can move: one of the two systems powered and enabled at least. */
export const bayPowered = (S: OrbiterState): boolean =>
  [1, 2].some((k) => on(S, `mechanical/pb-mechanical-sys${k}-pwr`) && on(S, `mechanical/pb-door-sys${k}-enable`));

// ------------------------------------------------------------------------------------------------------------------ the electricity

export interface Power {
  /** the fuel cells: what each gives [kW], its volts, its amperes */
  kW: T3;
  volts: T3;
  amps: T3;
  /** the main buses, the essential ones, the alternating ones [V] */
  main: T3;
  ess: T3;
  ac: T3;
  total: number;
}

/** the bus of a circulation pump: its own, or by its selector the next one */
const circBus = (S: OrbiterState, i: number) => ((i + (at(S, n("apu/apu", i, "hyd-circ-pump-pwr-sel")) ? 0 : 1)) % 3) as 0 | 1 | 2;

/** What the switches ask of each main bus [kW]. */
function loads(S: OrbiterState, phase: OrbiterPhase, effort: number, faults: OrbiterFault[]): T3 {
  const q: T3 = [2.6, 1.8, 2.5];
  // (the payload's feeds share its half kilowatt; its cabin's, its aft end's, the auxiliary one's)
  const feeds = FEEDS.filter(([k]) => on(S, `${R1}/${k}`));
  for (const [, i] of feeds) q[i] += 0.6 / feeds.length;
  if (on(S, "dummy/switch/pl-cabin")) q[0] += 0.1;
  if (on(S, "dummy/switch/pl-aux")) q[1] += 0.1;
  if (on(S, "dummy/switch/pl-aft-mn-b")) q[1] += 0.1;
  if (on(S, "dummy/switch/pl-aft-mn-c")) q[2] += 0.1;
  const dyn = phase === "ascent" ? 1.4 : phase === "entry" ? 1.1 : 0;
  for (const i of U) {
    q[i] += dyn;
    // (a hydraulic system's circulation pump, its thrusters' drivers, the bay's fans, the inverter's own)
    if (at(S, n("apu/apu", i, "hyd-circ-pump-cmd")) === 1) q[circBus(S, i)] += 2.2;
    q[i] += (0.9 * effort) / 3 + 0.15;
    if (on(S, n("eclss/avbay", i, "fan-A-switch"))) q[i] += 0.17;
    if (on(S, n("eclss/avbay", i, "fan-B-switch"))) q[i] += 0.17;
    if (faults.some((f) => f.kind === "bus" && f.unit === i)) q[i] += 14;
  }
  for (const d in DISPLAY_BUS) if (on(S, `electrical/display/${d}-pwr-switch`)) q[DISPLAY_BUS[d]!]! += 0.11;
  const pump = (k: string, bus: number, kW: number) => void (on(S, k) && (q[bus as 0] += kW));
  pump("atcs/water-pump-1-status", 0, 0.3);
  pump("atcs/water-pump-2-status", 1, 0.3);
  pump("atcs/freon-pump-1-status", 0, 0.32);
  pump("atcs/freon-pump-2-status", 1, 0.32);
  pump("eclss/cabin/fan-A-switch", 2, 0.4);
  pump("eclss/cabin/fan-B-switch", 1, 0.4);
  FLOOD_SWITCHES.forEach((k, i) => pump(k, i % 3, 0.13));
  // (the heaters: on about a third of the time)
  HEATERS.forEach((k, i) => on(S, k) && (q[(i % 3) as 0] += 0.045));
  CRYO_HEAT.forEach((k, i) => on(S, k) && (q[(i % 3) as 0] += 0.06));
  const nav = navLoads({ at: (k) => at(S, k), main: three(() => 28) });
  for (const i of U) q[i] += nav[i];
  return q;
}

/** The buses fed by the cells: each by its own, and together where they are tied. */
export function power(S: OrbiterState, phase: OrbiterPhase, effort = 0, faults: OrbiterFault[] = []): Power {
  const q = loads(S, phase, effort, faults);
  const fed = three((i) => S.cells[i]!.on && on(S, n("electrical/fc", i, "bus-connector-status")));
  const tied = U.filter((i) => on(S, n("electrical/bus", i, "tie-switch")));
  const groups: number[][] = [...(tied.length > 1 ? [tied] : []), ...U.filter((i) => tied.length < 2 || !tied.includes(i)).map((i) => [i])];
  const kW: T3 = [0, 0, 0],
    volts: T3 = [0, 0, 0],
    amps: T3 = [0, 0, 0],
    main: T3 = [0, 0, 0];
  for (const g of groups) {
    const src = g.filter((i) => fed[i]);
    if (!src.length) continue;
    const each = g.reduce((a, i) => a + q[i]!, 0) / src.length;
    const v = Math.max(...src.map((i) => cellVolts(S, i, each)));
    for (const i of src) kW[i] = each;
    for (const i of g) main[i] = Math.max(v - CELL.line, 0);
  }
  for (const i of U)
    if (S.cells[i]!.on) {
      volts[i] = cellVolts(S, i, kW[i]!);
      amps[i] = (kW[i]! * 1000) / volts[i]!;
    }
  const ess = three((i) => {
    const own = on(S, n("electrical/ess", i, "ess-power-fc-switch")) ? volts[i]! : 0;
    const from = on(S, n("electrical/ess", i, "ess-power-buses-switch")) ? Math.max(main[(i + 1) % 3]!, main[(i + 2) % 3]!) : 0;
    return Math.max(Math.max(own, from) - 0.8, 0);
  });
  const ac = three((i) =>
    main[i]! > 24 &&
    on(S, n("electrical/ac", i, "inverter-power-switch")) &&
    on(S, n("electrical/ac", i, "inv-ac-switch")) &&
    // (its pumps and fans turn on two phases)
    phasesOf(S, i) > 1 &&
    !S.bays[i]!.lost
      ? 117
      : 0,
  );
  return { kW, volts, amps, main, ess, ac, total: kW[0] + kW[1] + kW[2] };
}
/** an alternating bus's phases whose breaker is closed, 0…3 */
export const phasesOf = (S: OrbiterState, i: number): number =>
  PHASES.filter((p) => on(S, n("electrical/ac", i, `ac-cont-${i + 1}${p}`))).length;
const cellVolts = (S: OrbiterState, i: number, kW: number) => Math.max(CELL.open - CELL.drop * kW - S.cells[i]!.foul, 0);

// ------------------------------------------------------------------------------------------------------------------ what comes of it

export interface OrbiterIn {
  dt: number;
  phase: OrbiterPhase;
  /** the height over the sea [m] */
  h: number;
  /** the payload bay's doors open */
  bay: boolean;
  /** the thrusters' effort 0…1; the main engines' level 0…1 (left, right, centre) */
  effort: number;
  engines: T3;
  faults: OrbiterFault[];
  /** the consumables counted */
  spend: boolean;
  /** what its receivers have about it (none given: nothing, still) */
  nav?: Pick<NavIn, "mach" | "blackout" | "runway">;
  /** its attitude against the stars, what blinds its trackers (none given: nothing to see) */
  stars?: Pick<AlignIn, "axes" | "stars" | "bright">;
  /** where its antennas look, what its radar could hold (none given: nose to the horizon, nothing) */
  radio?: Pick<RadioIn, "up" | "target">;
}
export interface OrbiterEffects {
  /** hydraulic systems under pressure, 0…3 */
  hyd: number;
  /** the surfaces' authority 0…1 */
  surfaces: number;
  /** the wheels' brakes 0…1, the nose wheel steered */
  brakes: number;
  steer: boolean;
  /** no main bus alive */
  dark: boolean;
  /** a computer flies, an inertial unit gives it its attitude: without them, nothing answers the stick nor the guidance; the four strings
   *  that have a computer */
  fly: boolean;
  /** a hand controller has its power */
  stick: boolean;
  strings: boolean[];
  /** the main engines the systems shut down (the game's order: upper, left, right) */
  shut: T3<boolean>;
  /** their nozzles can be steered: a hydraulic system behind an open valve */
  gimbals: boolean;
  /** each main engine's valves answer: its own hydraulic system behind its open valve (the game's order: the first one's the upper) */
  valves: T3<boolean>;
  /** the failures the crew's switches have ended */
  safed: OrbiterFault[];
  /** the caution and warning lights that came on this step */
  rang: string[];
}

/** The surfaces' authority by the hydraulic systems left: two do, one moves them slowly. */
export const surfacesOf = (hyd: number) => [0, 0.55, 0.9, 1][hyd] ?? 1;

export function effectsNow(S: OrbiterState, P: Power): Omit<OrbiterEffects, "safed" | "rang"> {
  const up = three((i) => S.hyd[i]!.psi > HYD.ok);
  const hyd = U.filter((i) => up[i]).length;
  const brake = (i: number) => up[i] && on(S, `landing/brake-isolation-valve-${i + 1}-status`);
  const dead = (e: number) => {
    const [a, b] = ENGINE_AC[e]!;
    const ctl =
      (on(S, n("mps/engine", e, "controller-A-power-switch-status")) && P.ac[a]! > 0) ||
      (on(S, n("mps/engine", e, "controller-B-power-switch-status")) && P.ac[b]! > 0);
    // (starved of helium: a limit, held off by its switch on INHIBIT)
    const he =
      (on(S, n("mps/engine", e, "helium-isolation-valve-A-status")) || on(S, n("mps/engine", e, "helium-isolation-valve-B-status"))) &&
      (S.he[e]! > HELIUM.least || at(S, "mps/limit-shutdown-enable") === 0);
    const side = ["left", "right", "center"][e];
    const fed = on(S, `propellant/LO2-${side}-prevalve-status`) && on(S, `propellant/LH2-${side}-prevalve-status`);
    return !ctl || !he || !fed;
  };
  const strings = stringsAlive(S.dps, dpsWorld(S, P));
  const fly = strings.some((x) => x) && attitudeKnown(navWorld(S, P));
  return {
    hyd,
    fly,
    stick: fly && ["cdr", "plt", "aft"].some((k) => on(S, `fcs/controller-power-${k}`)),
    strings,
    surfaces: fly ? surfacesOf(hyd) : 0,
    // (the first and the second systems half the brakes each, the third in reserve of both)
    brakes: brake(2) ? 1 : (brake(0) ? 0.5 : 0) + (brake(1) ? 0.5 : 0),
    steer: fly && on(S, "circuit-breakers/nose-wheel") && (up[0]! || up[1]!) && P.main.some((v) => v > 24),
    dark: P.main.every((v) => v < 20),
    shut: three((k) => dead(ENGINE_AT[k]!)),
    gimbals: U.some((i) => up[i] && on(S, n("apu/apu", i, "tvc-isolation-valve-status"))),
    valves: three((i) => !!up[i] && on(S, n("apu/apu", i, "tvc-isolation-valve-status"))),
  };
}

/** The lights of the caution and warning panel, by the deck's names. */
export function lights(S: OrbiterState, P: Power, phase: OrbiterPhase): string[] {
  const L: string[] = [];
  const add = (k: string, on: boolean) => void (on && L.push(k));
  add(
    "main-bus-undervolt",
    P.main.some((v) => v < 26.4),
  );
  add(
    "ac-voltage",
    // (each by its sensor: OFF, it watches nothing)
    U.some((i) => (P.ac[i]! < 110 || phasesOf(S, i) < 3) && at(S, n("electrical/ac", i, "ac-bus-snsr")) >= 0),
  );
  add(
    "fuel-cell-reac",
    // (shut on a cell that failed: as it must be)
    U.some((i) => !on(S, n("electrical/fc", i, "reactant-valve-status")) && !S.cells[i]!.dead),
  );
  add(
    "fuel-cell-stack-temp",
    S.cells.some((c) => c.on && (c.stack > 243.7 || c.stack < 172.5)),
  );
  add(
    "fuel-cell-pump",
    U.some((i) => S.cells[i]!.on && P.ac[i]! < 110),
  );
  add(
    "freon-loop",
    [0, 1].some((k) => freonFlow(S, P, k) < 1200 || S.freon[k]!.out > 60 || S.freon[k]!.out < 32),
  );
  add(
    "h2o-loop",
    [0, 1].every((k) => waterFlow(S, P, k) === 0),
  );
  const flying = phase === "ascent" || phase === "entry";
  // (a unit starting is given its time)
  add("hyd-press", flying && U.some((i) => S.hyd[i]!.psi < HYD.ok && !(S.apus[i]!.asked > 0 && S.apus[i]!.asked < 15)));
  add(
    "apu-temp",
    U.some((i) => S.apus[i]!.oil > 290 || S.warm.apuTank[i]! < 35 || S.warm.apuBed[i]! < 35),
  );
  add(
    "apu-overspeed",
    S.apus.some((a) => a.over),
  );
  add(
    "apu-underspeed",
    S.apus.some((a) => a.asked > 9.5 && a.speed < APU.low),
  );
  const p = S.cabin.o2 + S.cabin.n2;
  add("cabin-atm", p < 14 || p > 15.4 || S.cabin.o2 < 2.8 || S.cabin.o2 > 3.6 || S.cabin.co2 > 7.6);
  add("avbay-cabin-air", S.bays.some((b) => b.temp > 130) || S.cabin.temp > 95);
  add(
    "imu-dlma",
    !["A", "B", "C"].some((k) => on(S, `eclss/avbay/imu-fan-${k}-switch`)) || [1, 2, 3].some((k) => !on(S, `navigation/imu${k}-switch`)),
  );
  // (its breakers all open; and under Mach 2.5 with no probe out)
  const W = navWorld(S, P);
  add(
    "air-data",
    [1, 2, 3, 4].every((k) => !on(S, `circuit-breakers/adta${k}`)) ||
      (phase === "entry" && S.nav.mach > 0.3 && S.nav.mach < 2.5 && !([0, 1] as const).some((k) => probeReads(S.nav, W, k))),
  );
  add("mps", phase === "ascent" && S.he.slice(0, 3).some((h) => h < HELIUM.after));
  add("gpc-hardware-fault", gpcLight(S.dps, dpsWorld(S, P)));
  return L;
}

/** A Freon loop's flow [lb/h]: its pump A (1) or B (−1) — A dead with its failure —, on their alternating bus. */
export function freonFlow(S: OrbiterState, P: Power, k: number): number {
  const s = at(S, `atcs/freon-pump-${k + 1}-status`);
  if (!s || P.ac[k ? 1 : 0]! < 110 || (s > 0 && S.freon[k]!.dead)) return 0;
  return on(S, `atcs/flow-bypass-${k + 1}-status`) ? 2350 : 2280;
}
/** A water loop's flow [lb/h]: its pump on — by the computers (−1): when the other one does not run. */
export function waterFlow(S: OrbiterState, P: Power, k: number): number {
  const s = at(S, `atcs/water-pump-${k + 1}-status`);
  if (!s || P.ac[k ? 1 : 0]! < 110) return 0;
  const other = 1 - k;
  if (s < 0 && at(S, `atcs/water-pump-${other + 1}-status`) === 1 && P.ac[other ? 1 : 0]! >= 110) return 0;
  return 1220;
}

/** A pair of tanks' pressure [psi]: held by its heaters, sinking with what is drawn without them (the fourth and the fifth pairs' are
 *  the computers'). */
export function cryoPress(S: OrbiterState, g: "o2" | "h2", k: number): number {
  const full = g === "o2" ? CRYO.pO2 : CRYO.pH2;
  const share = S[g][k]! / CRYO[g];
  const warm = k > 2 || (!(g === "o2" && S.tripped[k]) && ["a", "b"].some((s) => on(S, `dummy/switch/${g}-tank${k + 1}${s}-heat`)));
  return share <= 0 ? 0 : warm ? full : full * (0.2 + 0.8 * share);
}
/** The smoke detectors' lights by the deck's names: the bays', each on its breaker. */
export const smokeLights = (S: OrbiterState): string[] =>
  S.bays.flatMap((b, k) =>
    // (« SMOKE DETECTION CIRCUIT TEST »: all of them)
    b.smoke < 0.3 && !on(S, "dummy/switch/sd-circuit-test")
      ? []
      : [
          ...(on(S, `circuit-breakers/${["smoke-detn-bay-1A2B", "smoke-detn-bay-2A3B", "smoke-detn-bay-1B3A"][k]}`)
            ? [`sd-avbay${k + 1}-light-l`]
            : []),
          ...(on(S, `circuit-breakers/${["smoke-detn-bay-1B3A", "smoke-detn-bay-1A2B", "smoke-detn-bay-2A3B"][k]}`)
            ? [`sd-avbay${k + 1}-light-r`]
            : []),
        ],
  );

/** An auxiliary power unit ready to start (its grey talkback): its controller and its boiler powered, its tank open, its pump unloaded. */
export const apuReady = (S: OrbiterState, i: number): boolean =>
  !S.apus[i]!.dead &&
  S.apus[i]!.fuel > 0 &&
  S.apus[i]!.speed < 1 &&
  S.warm.apuTank[i]! > 35 &&
  on(S, n("apu/apu", i, "apu-controller-power")) &&
  on(S, n("apu/apu", i, "fuel-valve-status")) &&
  on(S, n("apu/apu", i, "boiler-power-status")) &&
  on(S, n("apu/apu", i, "boiler-N2-valve-status")) &&
  at(S, n("apu/apu", i, "hyd-pump-pressure-select")) === 0;

/** A failure begins: what it breaks for good (called once, as it is drawn). */
export function strike(S: OrbiterState, f: OrbiterFault) {
  if (f.kind === "fuelCell") S.cells[f.unit]!.dead = true;
  if (f.kind === "apu") S.apus[f.unit]!.over = true;
  if (f.kind === "freon") S.freon[f.unit & 1]!.dead = true;
  if (f.kind === "gpc") breakGpc(S.dps, f.unit + 1);
  if (f.kind === "gpcSet") breakSet(S.dps);
}

/** The checklist's last action, on the switches: the fault set aside. */
export function safe(S: OrbiterState, P: Power, f: OrbiterFault) {
  const i = f.unit;
  if (f.kind === "gpc") set(S, secure(S.dps, dpsWorld(S, P), i + 1, S.phase === "orbit"));
  if (f.kind === "gpcSet") {
    // (asleep on orbit: woken first)
    set(S, { [`dps/gpc${BACKUP}-power-switch`]: 1, [`dps/gpc${BACKUP}-bus-switch`]: 1, "dps/bfs/display-switch": 1 });
    if (at(S, `dps/gpc${BACKUP}-mode-switch`) < 0) move(S, `dps/gpc${BACKUP}-mode-switch`, 1);
    engage(S.dps, dpsWorld(S, P));
  }
  if (f.kind === "fuelCell") {
    set(S, { [n("electrical/fc", i, "reactant-valve-status")]: 0, [n("electrical/fc", i, "fc-start-cmd")]: 0 });
    // (its bus on its neighbour's cell)
    set(S, { [n("electrical/bus", i, "tie-switch")]: 1, [n("electrical/bus", (i + 1) % 3, "tie-switch")]: 1 });
  }
  if (f.kind === "apu") set(S, { [n("apu/apu", i, "apu-operate")]: 0, [n("apu/apu", i, "fuel-valve-status")]: 0 });
  if (f.kind === "freon") move(S, `atcs/freon-pump-${(i & 1) + 1}-status`, -1);
  if (f.kind === "avFire") {
    move(S, `fire-suppression/avbay-${i + 1}-arm-switch`, 1);
    discharge(S, i);
  }
}
/** A failure ended by the crew's own switches. */
export function safed(S: OrbiterState, P: Power, f: OrbiterFault): boolean {
  const i = f.unit;
  if (f.kind === "fuelCell") return !on(S, n("electrical/fc", i, "reactant-valve-status")) && P.main[i]! > 24;
  if (f.kind === "apu") return at(S, n("apu/apu", i, "apu-operate")) !== 1 && !on(S, n("apu/apu", i, "fuel-valve-status"));
  if (f.kind === "freon") return at(S, `atcs/freon-pump-${(i & 1) + 1}-status`) === -1;
  if (f.kind === "avFire") return S.bays[i]!.halon;
  // (switched off, or halted: it can send nothing wrong any more)
  if (f.kind === "gpc") return !on(S, `dps/gpc${i + 1}-power-switch`) || at(S, `dps/gpc${i + 1}-mode-switch`) === -1;
  if (f.kind === "gpcSet") return stringsAlive(S.dps, dpsWorld(S, P)).some((x) => x);
  return false;
}
/** An avionics bay's bottle fired (false: safe, or empty already). */
export function discharge(S: OrbiterState, bay: number): boolean {
  const b = S.bays[bay];
  if (!b || b.halon || !on(S, `fire-suppression/avbay-${bay + 1}-arm-switch`) || !on(S, `circuit-breakers/fire-suppr-bay${bay + 1}`))
    return false;
  b.halon = true;
  return true;
}
/** The master alarm's button: its tone stops, the lights stay while their cause does. */
export const silence = (S: OrbiterState) => void (S.heard = [...S.lit]);
/** The master alarm sounds: a light the crew has not acknowledged. */
export const alarm = (S: OrbiterState): boolean => S.lit.some((k) => !S.heard.includes(k));

/** What stands at once with a flight begun in the middle: the units already running, the doors where the phase has them. */
export function settle(S: OrbiterState) {
  for (const i of U) {
    if (at(S, n("apu/apu", i, "apu-operate")) !== 1) continue;
    Object.assign(S.apus[i]!, { speed: APU.norm, oil: 250, asked: 600 });
    Object.assign(S.hyd[i]!, { psi: HYD.norm, oil: 190 });
    if (S.phase === "entry") S.apus[i]!.fuel = Math.min(S.apus[i]!.fuel, APU.fuel * 0.72);
  }
  if (S.phase === "orbit" || S.phase === "entry" || S.phase === "ground") {
    Object.assign(S.doors, {
      left: 1,
      right: 1,
      leftLatch: 1,
      rightLatch: 1,
      centre: 0,
      y: S.phase === "orbit" ? 1 : 0,
      z: S.phase === "orbit" ? 1 : 0,
    });
    S.he = [HELIUM.after, HELIUM.after, HELIUM.after, 3900];
  }
}

// ------------------------------------------------------------------------------------------------------------------ a step

export function stepOrbiter(S: OrbiterState, i: OrbiterIn): { power: Power; effects: OrbiterEffects } {
  const { dt, phase, faults } = i;
  const has = (k: OrbiterFaultKind, unit: number) => faults.some((f) => f.kind === k && f.unit === unit);
  const spend = i.spend ? dt : 0;

  // ---- the cells: running while their gases come, their controller powered, their stack under its limit
  for (const k of U) {
    const c = S.cells[k]!;
    const gases = (["o2", "h2"] as const).every((g) => reached(S, g, k).some((t) => S[g][t]! > 0));
    const fed = on(S, n("electrical/fc", k, "reactant-valve-status")) && gases && !c.dead;
    // (too hot: stopped for good, until the crew starts it again)
    if (c.stack >= CELL.stop) move(S, n("electrical/fc", k, "fc-start-cmd"), 0);
    c.on = fed && on(S, n("electrical/fc", k, "fc-start-cmd")) && on(S, n("electrical/fc", k, "fc-controller-power-ovhd"));
  }
  const P = power(S, phase, i.effort, faults);
  // (the gases' and the water: a fifth of the tanks each, those left)
  const kWh = (P.total * spend) / 3600;
  draw(S.o2, (CREW * 0.84 * spend) / 86400);
  for (const k of U) {
    const own = (P.kW[k]! * spend) / 3600;
    draw(S.o2, own * REACTANT.o2, reached(S, "o2", k));
    draw(S.h2, own * REACTANT.h2, reached(S, "h2", k));
    // (its heaters' detector: tried, it cuts them; until its reset)
    const rt = at(S, `dummy/switch/o2-tank${k + 1}-r-t`);
    if (rt === 0) S.tripped[k] = true;
    if (rt === 2) S.tripped[k] = false;
    if (rt !== 1) move(S, `dummy/switch/o2-tank${k + 1}-r-t`, 1);
  }
  S.supply = Math.min(S.supply + kWh * (REACTANT.o2 + REACTANT.h2), COOL.supply);

  // ---- the heat: the water loops take it from the cabin and the bays, the Freon ones to what throws it away
  const water = [0, 1].some((k) => waterFlow(S, P, k) > 0);
  const flows = [freonFlow(S, P, 0), freonFlow(S, P, 1)];
  const running = flows.filter((f) => f > 0).length;
  const share = [0, 0.7, 1][running]!;
  let heat = P.total * 0.95 + CREW * 0.11 + (phase === "ascent" || phase === "entry" ? 2 : 0);
  const radOn = [0, 1].filter(
    (k) => flows[k]! > 0 && on(S, `atcs/rad-controller-${k + 1}-status`) && !on(S, `atcs/flow-bypass-${k + 1}-status`),
  );
  const rad = i.bay && phase === "orbit" ? (COOL.rad * radOn.length) / 2 : 0;
  const asked = heat;
  const byRad = Math.min(heat, rad);
  heat -= byRad;
  // (the evaporator: its controllers on, its ducts warm, water, nearly no air)
  const fes =
    i.h > EVAPORATES &&
    S.supply > 0 &&
    running > 0 &&
    ["A", "B", "sec"].some((k) => on(S, `atcs/fes-controller-${k}-status`)) &&
    ["A", "B"].some((k) => on(S, `atcs/fes-fdln-${k}-heater-status`)) &&
    ["left", "right"].some((k) => on(S, `atcs/fes-heater-${k}-status`)) &&
    on(S, "atcs/topping-duct-heater-switch")
      ? COOL.top + (at(S, "atcs/fes-hi-load-status") === 1 && on(S, "atcs/hiload-duct-heater-switch") ? COOL.high : 0)
      : 0;
  // (no more than the water there is)
  const byFes = Math.min(heat, fes * share, spend > 0 ? S.supply / (COOL.water * spend) : Number.POSITIVE_INFINITY);
  heat -= byFes;
  S.supply = Math.max(S.supply - byFes * COOL.water * spend, 0);
  // (the ammonia: low, and until its tanks are empty; on the pad and after the stop, the ground's cooling)
  const tank = (["A", "B"] as const).findIndex((k, j) => on(S, `atcs/nh3-controller-${k}-switch`) && S.nh3[j]! > 0);
  const byNh3 = i.h < AMMONIA && phase !== "pad" && phase !== "ascent" && tank >= 0 && running > 0 ? Math.min(heat, COOL.nh3 * share) : 0;
  heat -= byNh3;
  if (tank >= 0) S.nh3[tank] = Math.max(S.nh3[tank]! - byNh3 * COOL.ammonia * spend, 0);
  if (phase === "pad" && running) heat = 0;
  const left = running ? heat / asked : 1;
  const want = at(S, "atcs/out-temp-hi-status") === 1 ? 57 : 38;
  S.freon.forEach((f, k) => {
    // (what is not thrown away warms the loops: 180 kJ a degree)
    const target = left > 0.02 || !flows[k] ? 190 : 39;
    // (its share given to the payload: five degrees warmer to the cabin)
    const cool = 39 + (on(S, `dummy/switch/flow-prop-vlv-loop${k + 1}`) ? 5 : 0);
    f.out = target === 39 ? near(f.out, cool, 60, dt) : Math.min(f.out + ((flows[k] ? heat : 4) * dt) / 180, target);
    f.rad = near(f.rad, radOn.includes(k) && rad ? want : f.out + 25, 120, dt);
  });
  const cold = running && water ? Math.min(...S.freon.filter((_, k) => flows[k]! > 0).map((f) => f.out)) : 130;
  for (const k of U) {
    const c = S.cells[k]!;
    const cooled = running > 0 && P.ac[k]! > 0;
    c.stack = near(
      c.stack,
      !c.on ? 70 : cooled ? CELL.stack + Math.max(cold - 60, 0) + (P.kW[k]! > CELL.max ? 45 : 0) : 330,
      c.on ? 700 : 5400,
      dt,
    );
    // (impurities: a tenth of a volt a day, blown out by a purge of two minutes)
    const purge = on(S, n("electrical/fc", k, "purge-valve-status")) && on(S, "electrical/purge-heater-switch");
    c.foul = c.on ? (purge ? near(c.foul, 0, 40, dt) : Math.min(c.foul + (0.1 * spend) / 86400, 2)) : c.foul;
  }

  // ---- the auxiliary power units and their hydraulics
  for (const k of U) {
    const a = S.apus[k]!,
      y = S.hyd[k]!;
    const ask = at(S, n("apu/apu", k, "apu-operate")) === 1 && on(S, n("apu/apu", k, "apu-controller-power"));
    const burns = ask && on(S, n("apu/apu", k, "fuel-valve-status")) && a.fuel > 0 && !a.dead && (a.speed > 20 || S.warm.apuTank[k]! > 35);
    const speed = at(S, n("apu/apu", k, "apu-speed-select")) ? APU.high : APU.norm;
    if (a.over && burns) {
      // (it runs away: shut down by its controller at 129 %)
      a.speed += 12 * dt;
      if (a.speed >= APU.over) a.dead = true;
    } else a.speed = near(a.speed, burns ? speed : 0, burns ? 2.5 : 4, dt);
    if (a.speed < 0.5) a.speed = 0;
    if (!ask) a.over = false;
    a.asked = at(S, n("apu/apu", k, "apu-operate")) === 1 ? Math.min(a.asked + dt, 1e6) : 0;
    if (burns) a.fuel = Math.max(a.fuel - APU.burn * (speed / APU.norm) * spend, 0);
    // (its controller A on its own bus, B on the next one)
    const from = P.main[(k + (at(S, n("apu/apu", k, "boiler-heater-status")) ? 0 : 1)) % 3]!;
    const boiler =
      on(S, n("apu/apu", k, "boiler-power-status")) && from > 24 && on(S, n("apu/apu", k, "boiler-N2-valve-status")) && a.water > 0;
    a.oil = near(a.oil, burns ? (boiler ? 250 : 420) : 60, burns ? 260 : 9000, dt);
    if (burns && boiler && a.oil > 235) a.water = Math.max(a.water - APU.boil * spend, 0);
    if (a.oil > 340) a.dead = true;
    const pump = a.speed > APU.low ? (at(S, n("apu/apu", k, "hyd-pump-pressure-select")) ? HYD.norm : HYD.low) : 0;
    const circ = at(S, n("apu/apu", k, "hyd-circ-pump-cmd")) === 1 && P.main[circBus(S, k)]! > 24 ? HYD.circ : HYD.rest;
    y.psi = near(y.psi, Math.max(pump, circ), pump > y.psi ? 1.5 : 6, dt);
    y.oil = near(y.oil, burns ? 190 : S.warm.elevon[0]!, burns ? 500 : 7200, dt);
  }

  // ---- the cabin and the bays
  const C = S.cabin;
  const p0 = C.o2 + C.n2;
  const breathed = (CREW * 0.84 * dt) / 86400 / CABIN.kgO2;
  let flowO2 = 0,
    flowN2 = 0;
  const o2Line =
    [1, 2].some((k) => on(S, `eclss/oxygen/sys${k}-o2-supply-valve-status`) && on(S, `eclss/oxygen/sys${k}-o2-xovr-valve-status`)) &&
    S.o2.some((x) => x > 0);
  const n2Sys = [0, 1].find(
    (k) =>
      on(S, `eclss/nitrogen/sys${k + 1}-n2-supply-valve-status`) &&
      on(S, `eclss/nitrogen/sys${k + 1}-n2-reg-inlet-valve-status`) &&
      on(S, `eclss/nitrogen/sys${k + 1}-o2-n2-cntrl-valve-status`) &&
      S.n2[k]! > 0,
  );
  const hole = [0, 1, 2].some((k) => has("cabinLeak", k)) ? 1 / 2400 : 0;
  const vent =
    on(S, "eclss/cabin/vent-valve") && on(S, "eclss/cabin/vent-isolation-valve") && phase !== "pad" && phase !== "ground" ? 1 / 900 : 0;
  const lost = p0 * (1 - Math.exp(-(hole + vent) * dt));
  C.o2 = Math.max(C.o2 - breathed - (p0 > 0 ? (lost * C.o2) / p0 : 0), 0);
  C.n2 = Math.max(C.n2 - (p0 > 0 ? (lost * C.n2) / p0 : 0), 0);
  // (the regulators: oxygen to 3.2 psi, nitrogen to 14.7, 34 kg an hour each at most)
  const most = (34 * dt) / 3600;
  if (o2Line) {
    flowO2 = Math.min(Math.max(CABIN.o2 - C.o2, 0) * CABIN.kgO2, most);
    C.o2 += flowO2 / CABIN.kgO2;
    draw(S.o2, i.spend ? Math.max(flowO2 - breathed * CABIN.kgO2, 0) : 0);
  }
  if (n2Sys !== undefined) {
    flowN2 = Math.min(Math.max(CABIN.total - C.o2 - C.n2, 0) * CABIN.kgN2, most, S.n2[n2Sys]!);
    C.n2 += flowN2 / CABIN.kgN2;
    if (i.spend) S.n2[n2Sys] = S.n2[n2Sys]! - flowN2;
  }
  if (dt > 0) {
    C.inO2 = (flowO2 / dt) * 3600 * 2.205;
    C.inN2 = (flowN2 / dt) * 3600 * 2.205;
  }
  C.rate = dt > 0 ? ((C.o2 + C.n2 - p0) / dt) * 60 : C.rate;
  const fan = (on(S, "eclss/cabin/fan-A-switch") && P.ac[2]! > 0) || (on(S, "eclss/cabin/fan-B-switch") && P.ac[1]! > 0);
  C.co2 = fan && !faults.some((f) => f.kind === "scrubber") ? near(C.co2, 2.5, 3600, dt) : Math.min(C.co2 + (1.7 * dt) / 3600, 40);
  C.temp = near(C.temp, fan && water ? 72 + Math.max(cold - 45, 0) * 0.5 : 105, 5400, dt);
  for (const k of U) {
    const b = S.bays[k]!;
    const blown = (on(S, n("eclss/avbay", k, "fan-A-switch")) || on(S, n("eclss/avbay", k, "fan-B-switch"))) && P.ac[k]! > 0;
    const burning = has("avFire", k) && !b.halon;
    b.fire = burning ? b.fire + dt : 0;
    if (b.fire > 360) b.lost = true;
    b.smoke = near(b.smoke, burning ? 1 : 0, burning ? 20 : 240, dt);
    b.temp = near(b.temp, burning ? 260 : P.main[k]! < 24 || b.lost ? 70 : blown ? 45 + cold : 150, burning ? 300 : 1500, dt);
  }

  // ---- what is heated: warm at 68 °F with one of its heaters, the cold of space in hours without
  const space = phase === "orbit";
  for (const g in HEATED) {
    const T = S.warm[g as Heated];
    (HEATED[g as Heated] as readonly (readonly string[])[]).forEach((sw, k) => {
      const warm = sw.some((x) => on(S, x)) && P.main.some((v) => v > 24);
      T[k] = near(T[k]!, warm || !space ? 68 : -60, warm || !space ? 1800 : 14_400, dt);
    });
  }

  // ---- the main propulsion's helium; the doors
  for (const k of U) if (i.engines[k]! > 0.05) S.he[k] = Math.max(S.he[k]! - HELIUM.burn * dt, 0);
  heliumStep(S, dt);
  pipesStep(S, P, i);
  doorsStep(S, P, i);
  const R = radioWorld(S, P);
  const ears = { h: i.h, blackout: i.nav?.blackout ?? false, up: i.radio?.up ?? ([0, 1, 0] as [number, number, number]) };
  stepKu(S.ku, R, { dt, target: i.radio?.target ?? false });
  if (S.ku.gone) S.doors.ku = 0;
  S.voice = { s: sBand(R, ears), uhf: uhf(R, ears), ku: kuVoice(S.ku, R, ears), touch: inTouch(S.ku, R, ears) };
  stepDps(S.dps, dpsWorld(S, P), dt);
  const imus = imusAt(S, P);
  stepAlign((S.align ??= freshAlign()), {
    ...{ dt, imus, doors: [S.doors.y, S.doors.z], power: P.main.some((v) => v > 24) },
    orbit: phase === "orbit" && works(S.dps, dpsWorld(S, P), commander(S.dps, 0)),
    ...(i.stars ?? { axes: STILL, stars: [], bright: [] }),
  });
  stepNav(S.nav, navWorld(S, P), {
    dt,
    h: i.h,
    known: phase === "orbit" || phase === "pad" || phase === "ground",
    askew: worstOf(S.align, imus),
    ...(i.nav ?? { mach: 0, blackout: false, runway: null }),
  });

  // ---- the lights, and the failures the switches ended
  const now = lights(S, P, phase);
  const rang = now.filter((k) => !S.lit.includes(k));
  S.lit = now;
  S.heard = S.heard.filter((k) => now.includes(k));
  return { power: P, effects: { ...effectsNow(S, P), safed: faults.filter((f) => safed(S, P, f)), rang } };
}

const STILL = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
] as const;
/** The inertial units at work. */
export const imusAt = (S: OrbiterState, P: Power) => [1, 2, 3].map((k) => imuWorks(navWorld(S, P), k)) as [boolean, boolean, boolean];

/** `kg` taken from the tanks — those given, or all —, alike from those left. */
function draw(tanks: number[], kg: number, from: readonly number[] = tanks.keys().toArray()) {
  if (!(kg > 0)) return;
  const full = from.filter((k) => tanks[k]! > 0);
  for (const k of full) tanks[k] = Math.max(tanks[k]! - kg / full.length, 0);
}
/** The pairs of tanks a cell's line reaches: its own — the third's: all from the third on —, and across the manifold's two valves where open. */
export function reached(S: OrbiterState, g: "o2" | "h2", cell: number): number[] {
  const open = [1, 2].map((k) => on(S, `${R1}/${g}-man-valve-${k}`));
  const lines = [[0], [1], Array.from({ length: CRYO.sets - 2 }, (_, k) => k + 2)];
  return lines.flatMap((t, j) => {
    const [a, b] = [Math.min(cell, j), Math.max(cell, j)];
    return open.slice(a, b).every(Boolean) ? t : [];
  });
}

/** The helium's crossings: an engine's bottles filled from the pneumatic one (IN), emptied into it (OUT); the left engine's by the crossover. */
function heliumStep(S: OrbiterState, dt: number) {
  if (!on(S, "mps/helium-isolation-valve-P-status")) return;
  const flow = (from: 0 | 1 | 2 | 3, to: 0 | 1 | 2 | 3) => {
    const d = Math.min(Math.max(S.he[from] - S.he[to], 0) * 0.5, 25 * dt);
    S.he[from] -= d;
    S.he[to] += d;
  };
  for (const k of U) {
    const v = at(S, n("mps/engine", k, "helium-interconnect-valve-status"));
    if (v > 0) flow(3, k);
    if (v < 0) flow(k, 3);
  }
  if (on(S, "mps/helium-isolation-valve-Px-status")) flow(0, 3);
}
/** What the climb leaves in the main engines' pipes: warming, dumped overboard — by the computers two minutes after the cut-off, by its button,
 *  through the drains opened by hand —, then helium in them, against the air of the way down. */
function pipesStep(S: OrbiterState, P: Power, i: OrbiterIn) {
  const Q = S.pipes,
    { dt } = i;
  if (i.phase === "ascent") {
    if (i.engines.some((x) => x > 0.05)) Object.assign(Q, { lo2: PIPES.lo2, lh2: PIPES.lh2, psi: 30, dump: -PIPES.dump });
    return;
  }
  const left = Q.lo2 + Q.lh2 > 0;
  if (Q.dump < 0) {
    // (the computers' own count to it)
    Q.dump += dt;
    if (Q.dump >= 0) Q.dump = stringsAlive(S.dps, dpsWorld(S, P)).some((x) => x) ? PIPES.dump : 0;
  }
  const byHand = (g: "LO2" | "LH2") => DRAINS(g).every((k) => on(S, k));
  const out = (kg: number, open: boolean) => (open && P.main.some((v) => v > 24) ? (kg / PIPES.dump) * dt : 0);
  Q.lo2 = Math.max(Q.lo2 - out(PIPES.lo2, Q.dump > 0 || byHand("LO2")), 0);
  if (Q.lo2 < 0.01) Q.lo2 = 0;
  Q.lh2 = Math.max(Q.lh2 - out(PIPES.lh2, Q.dump > 0 || byHand("LH2") || on(S, "mps/backup-LH2-valve-status")), 0);
  if (Q.lh2 < 0.01) Q.lh2 = 0;
  if (Q.dump > 0) Q.dump = left ? Math.max(Q.dump - dt, 0) : 0;
  const press = S.he[3] > 100 && (on(S, "mps/LO2-manifold-valve-status") || on(S, "mps/LH2-manifold-valve-status"));
  if (press && Q.psi < PIPES.held) S.he[3] = Math.max(S.he[3] - 0.5 * dt, 0);
  Q.psi = near(Q.psi, press ? PIPES.held : left && Q.dump <= 0 ? PIPES.warm : 0, press ? 8 : left ? 600 : 40, dt);
}
/** The dump asked by its button: false, nothing left to dump, or still climbing. */
export function dumpPipes(S: OrbiterState): boolean {
  if (S.pipes.lo2 + S.pipes.lh2 <= 0 || S.phase === "ascent") return false;
  S.pipes.dump = PIPES.dump;
  return true;
}

/** The belly's doors, the star trackers', the Ku antenna: each to its switch at its motor's pace. */
function doorsStep(S: OrbiterState, P: Power, i: OrbiterIn) {
  if (!controlled(S, P)) return;
  const D = S.doors;
  const go = (k: keyof typeof D, to: boolean, s: number) => void (D[k] = clamp(D[k] + (to ? 1 : -1) * (i.dt / s), 0, 1));
  const orbit = i.phase === "orbit";
  // (the computers' mode closes them by itself after the tank has gone; by hand, each switch its own)
  const byHand = on(S, "mechanical/et-umbilical-door-mode");
  if (orbit) {
    go("centre", byHand && on(S, "mechanical/et-door-cl-latch-cmd"), 6);
    if (D.centre === 0)
      for (const s of ["left", "right"] as const) {
        const shut = !byHand || on(S, `mechanical/et-door-${s}-cmd`);
        const latch = !byHand || on(S, `mechanical/et-door-${s}-latch-cmd`);
        // (its latches after the door on its way shut, before it on its way open)
        if (shut) go(s, true, 24);
        if (D[s] === 1 || !latch) go(`${s}Latch`, latch, 6);
        if (!shut && D[`${s}Latch`] === 0) go(s, false, 24);
      }
  }
  const st = [1, 2].map((k) => at(S, `mechanical/star-tracker-sys${k}-switch`)).reduce((a, b) => a + b, 0);
  if (st) {
    if (on(S, "mechanical/star-tracker-y-switch")) go("y", st > 0 && orbit, 6);
    if (on(S, "mechanical/star-tracker-z-switch")) go("z", st > 0 && orbit, 6);
  }
  const ku = on(S, "mechanical/ku-antenna-deploy-switch") && !on(S, "mechanical/ku-antenna-direct-stow-switch") && i.bay;
  if (on(S, "mechanical/ku-antenna-elec-cb")) go("ku", ku, 23);
}

// ------------------------------------------------------------------------------------------------------------------ a save

const numbers = (x: unknown, len: number, lo: number, hi: number) =>
  Array.isArray(x) && x.length === len && x.every((v) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi);

/** A state read from a save: its switches known, its tanks within what they hold. */
export function checkOrbiter(x: unknown): x is OrbiterState {
  if (!x || typeof x !== "object") return false;
  const S = x as OrbiterState;
  const like = (a: unknown, b: unknown): boolean =>
    Array.isArray(b)
      ? Array.isArray(a) && (b.length === 0 || (a.length === b.length && b.every((v, k) => like(a[k], v))))
      : b && typeof b === "object"
        ? !!a &&
          typeof a === "object" &&
          Object.keys(b).every((k) => like((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
        : typeof b === "number"
          ? typeof a === "number" && Number.isFinite(a)
          : typeof a === typeof b;
  const { sw, phase, lit, heard, align, ...rest } = freshOrbiter();
  if (!like(S, rest)) return false;
  // (since N34: an older flight's units are as new)
  if (S.align !== undefined && !checkAlign(S.align)) return false;
  if (!(S.phase === null || S.phase in CONFIG)) return false;
  if (![S.lit, S.heard].every((l) => Array.isArray(l) && l.length < 40 && l.every((k) => typeof k === "string" && k.length < 40)))
    return false;
  if (!S.sw || !Object.entries(S.sw).every(([k, v]) => k in SWITCHES && typeof v === "number" && Math.abs(v) <= 9)) return false;
  return (
    numbers(S.o2, CRYO.sets, 0, CRYO.o2) &&
    numbers(S.h2, CRYO.sets, 0, CRYO.h2) &&
    S.apus.every((a) => a.fuel >= 0 && a.fuel <= APU.fuel && a.water >= 0 && a.water <= APU.water) &&
    S.supply >= 0 &&
    S.supply <= COOL.supply &&
    checkDps(S.dps)
  );
}
