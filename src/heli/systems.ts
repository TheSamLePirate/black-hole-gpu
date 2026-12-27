// The H145's systems (docs/PLAN-NAVETTE-HELICOPTERES.md, H4): its switches — the overhead's, the engine panel's, the console's, one table: what
// the cockpit moves, `__bh.heli.switch` and TARS too —, and what hangs on them, stepped with the flight: the battery, the two generators and the
// buses they feed; the avionics and the displays; the fuel's two supply tanks, kept full by the main tank's pumps; the engines' gas (their
// speed, their heat), their fire switches and bottles; the hydraulics' pressures; the warning unit's lamps. Pure.
// Sources of the figures: EASA type certificate R.010 (tanks: main 429 kg, supply 47 + 43 kg of its 723 l), the H145's Helionix pages as published by
// Airbus (24…29 V, two 200 A generators; hydraulics 103 bar); the gas generator's speed and heat over the torque are ours (« estimated »).

/** a switch: its property on the cockpit's rig (scripts/build-h145-cockpit.py), its place at the start, its range */
export interface SwitchDef {
  prop: string;
  start: number;
  min: number;
  max: number;
}
const on = (prop: string, start = 0): SwitchDef => ({ prop, start, min: 0, max: 1 });
const way = (prop: string, start: number, min: number, max: number): SwitchDef => ({ prop, start, min, max });
const E = (k: 0 | 1, what: string) => `controls/electric/engine[${k}]/${what}`;
export const SWITCHES = {
  battery: on("controls/electric/battery-switch", 1),
  generator1: on(E(0, "generator"), 1),
  generator2: on(E(1, "generator"), 1),
  busTie1: on(E(0, "bus-tie"), 1),
  busTie2: on(E(1, "bus-tie"), 1),
  shedBus: on("heli/shed-bus"),
  groundPower: on("controls/electric/gndpwr-switch"),
  avionics1: on("controls/electric/avionics-switch1", 1),
  avionics2: on("controls/electric/avionics-switch2", 1),
  standbyBattery: on("controls/electric/stbyhor-switch", 1),
  /** each engine's main switch: 0 off, 1 idle, 2 flight */
  engine1: way("controls/switches/ecp/pos[0]", 2, 0, 2),
  engine2: way("controls/switches/ecp/pos[1]", 2, 0, 2),
  fadecEmer1: on("heli/fadec-emer[0]"),
  fadecEmer2: on("heli/fadec-emer[1]"),
  training: on("heli/training"),
  transferAft: on("controls/switches/fuel/transfer-pump", 1),
  transferFwd: on("controls/switches/fuel/transfer-pump[1]", 1),
  prime1: on("controls/fuel/tank[1]/prime-pump"),
  prime2: on("controls/fuel/tank[2]/prime-pump"),
  auxTank: on("heli/aux-tank", 1),
  pitotHeat1: on("controls/anti-ice/pitot-heat1", 1),
  pitotHeat2: on("controls/anti-ice/pitot-heat2", 1),
  beacon: on("controls/switches/beacon-switch", 1),
  position: on("controls/switches/nav-lights-switch", 1),
  strobe: on("controls/switches/strobe-switch", 1),
  hisl: on("controls/switches/hisl-switch"),
  instrumentLights: on("controls/lighting/instrument-lights", 1),
  instrumentLevel: on("controls/lighting/instrument-lights-norm", 0.7),
  cabinLights: on("controls/lighting/pax-lights"),
  floodlight: on("controls/electric/floodlight-switch"),
  ventCockpit: on("controls/heating/vent", 0.3),
  ventCabin: on("heli/pax-vent"),
  heating: on("controls/heating/bldhtg"),
  sockets: on("controls/electric/dcrecept-switch"),
  /** −1 fast, 0 off, 1 slow */
  wiper: way("controls/special/wiper-switch", 0, -1, 1),
  /** −1 the first system cut off, 1 the second: on the ground */
  hydraulicsTest: way("controls/test/hydraulic", 0, -1, 1),
  fireTest1: way("controls/test/fire-warntest1", 0, 0, 2),
  fireTest2: way("controls/test/fire-warntest2", 0, 0, 2),
  /** −1 the pre-flight test, 1 the lamps */
  warningTest: way("controls/test/p-flight", 0, -1, 1),
  hook: on("controls/switches/hook-switch"),
  cableCutter: on("controls/switches/cablecut-switch"),
  floats: on("controls/gear/floats-armed"),
  elt: on("heli/elt"),
  /** the altimeter's setting [hPa]; the copilot's display: 0 normal, 1 the flight page, 2 off, 3 the vehicle page */
  baro: way("heli/baro", 1013, 940, 1060),
  copilotDisplay: way("heli/ccp", 0, 0, 3),
} satisfies Record<string, SwitchDef>;
export type SwitchId = keyof typeof SWITCHES;
export const SWITCH_IDS = Object.keys(SWITCHES) as SwitchId[];
/** the switch a property of the cockpit is */
export const switchOf = (prop: string): SwitchId | null => BY_PROP.get(prop) ?? null;
const BY_PROP = new Map(SWITCH_IDS.map((id) => [SWITCHES[id].prop, id]));

const TWO = ["OFF", "ON"];
/** what each is called, and its places (none: how far it is turned) */
export const SAY: Record<SwitchId, readonly [string, ...string[]]> = {
  battery: ["Battery master", ...TWO],
  generator1: ["Generator 1", ...TWO],
  generator2: ["Generator 2", ...TWO],
  busTie1: ["Bus tie 1", "OFF", "NORM"],
  busTie2: ["Bus tie 2", "OFF", "NORM"],
  shedBus: ["Shed buses", "NORM", "EMER ON"],
  groundPower: ["Ground power", ...TWO],
  avionics1: ["Avionics master 1", ...TWO],
  avionics2: ["Avionics master 2", ...TWO],
  standbyBattery: ["Standby battery", ...TWO],
  engine1: ["Engine 1 main switch", "OFF", "IDLE", "FLIGHT"],
  engine2: ["Engine 2 main switch", "OFF", "IDLE", "FLIGHT"],
  fadecEmer1: ["FADEC 1 emergency", "OFF", "EMER"],
  fadecEmer2: ["FADEC 2 emergency", "OFF", "EMER"],
  training: ["Training: one engine held back", ...TWO],
  transferAft: ["Fuel transfer pump, aft", ...TWO],
  transferFwd: ["Fuel transfer pump, forward", ...TWO],
  prime1: ["Prime pump 1", ...TWO],
  prime2: ["Prime pump 2", ...TWO],
  auxTank: ["Auxiliary tank", "OFF", "NORM"],
  pitotHeat1: ["Pitot heating, copilot", ...TWO],
  pitotHeat2: ["Pitot heating, pilot", ...TWO],
  beacon: ["Anti-collision light", ...TWO],
  position: ["Position lights", ...TWO],
  strobe: ["Strobe lights", ...TWO],
  hisl: ["High-intensity strobe", "OFF", "ARM"],
  instrumentLights: ["Instrument lights", ...TWO],
  instrumentLevel: ["Instrument lights' brightness"],
  cabinLights: ["Cabin lights", ...TWO],
  floodlight: ["Floodlight", ...TWO],
  ventCockpit: ["Cockpit ventilation"],
  ventCabin: ["Cabin ventilation", ...TWO],
  heating: ["Bleed air heating"],
  sockets: ["Cabin sockets", ...TWO],
  wiper: ["Wiper", "FAST", "OFF", "SLOW"],
  hydraulicsTest: ["Hydraulics test", "SYS 1", "OFF", "SYS 2"],
  fireTest1: ["Fire test 1", "OFF", "EXT", "EXT WRN"],
  fireTest2: ["Fire test 2", "OFF", "EXT", "EXT WRN"],
  warningTest: ["Warning test", "P-FLT", "OFF", "LAMP"],
  hook: ["Cargo hook", "OFF", "ARM"],
  cableCutter: ["Hoist cable cutter", ...TWO],
  floats: ["Emergency floats", "OFF", "ARM"],
  elt: ["Emergency locator transmitter", "ARMED", "ON"],
  baro: ["Altimeter setting [hPa]"],
  copilotDisplay: ["Copilot's display", "NORM", "FND", "OFF", "VMD"],
};
/** its place in words */
export function placeOf(S: HeliSystems, id: SwitchId): string {
  const [, ...names] = SAY[id];
  const v = S.sw[id];
  if (names.length) return names[v - SWITCHES[id].min] ?? String(v);
  return id === "baro" ? String(v) : `${Math.round(v * 100)} %`;
}
/** where a click takes it: the next place, back to the first past the last; a tenth more of what turns */
export function nextPlace(S: HeliSystems, id: SwitchId): number {
  const d = SWITCHES[id];
  const v = S.sw[id] + (id === "baro" || SAY[id].length > 1 ? 1 : 0.1);
  return v > d.max + 1e-6 ? d.min : v;
}

/** the tanks [kg]: each engine's supply tank (the main tank, what is left of the fuel aboard) */
export const SUPPLY: readonly [number, number] = [47, 43];
/** the battery [A·h], the volts of it full, of a generator, of the ground's */
const BATTERY = { ah: 40, volts: 24.6, gen: 28.4, ground: 28 };
/** the least a bus gives its loads their power at [V] */
export const LIVE_V = 20;
/** the hydraulics' pressure [bar]; the engines' oil's, the main gearbox's [bar] */
export const HYD_BAR = 103;

/** What can fail, and how it is called; each lasts until it is mended (`__bh.heli.fail`, TARS; set down again: whole). */
export const FAILURES = {
  engine1: "Engine 1 flamed out",
  engine2: "Engine 2 flamed out",
  fire1: "Fire in engine 1",
  fire2: "Fire in engine 2",
  tail: "Tail rotor drive broken",
  hydraulics1: "Hydraulics 1 lost",
  hydraulics2: "Hydraulics 2 lost",
  generator1: "Generator 1 failed",
  generator2: "Generator 2 failed",
  gearbox: "Main gearbox oil lost",
  fuelLeak: "Fuel leak",
  autopilot: "Autopilot computers failed",
} as const;
export type FailId = keyof typeof FAILURES;
export const FAIL_IDS = Object.keys(FAILURES) as FailId[];
/** a leak's flow [kg/s]; an engine burning gives up after this long [s] */
export const LEAK = 0.25;
export const BURNS = 75;
/** an engine's gas turning by itself [%]: started */
export const LIT_N1 = 62;

export interface HeliSystems {
  sw: Record<SwitchId, number>;
  failed: Record<FailId, boolean>;
  /** each engine on its starter; how long each has burnt [s] */
  cranking: [boolean, boolean];
  burnt: [number, number];
  /** the battery's charge 0 … 1, the volts at it, at each generator, on each bus; the amperes each generator gives */
  battery: number;
  volts: { battery: number; gen: [number, number]; bus: [number, number] };
  amps: [number, number];
  /** what is in each supply tank [kg] */
  supply: [number, number];
  /** each engine's gas generator [%], the gas's heat after it [°C], its oil [°C], [bar], the fuel it burns [kg/h] */
  n1: [number, number];
  tot: [number, number];
  oilT: [number, number];
  oilP: [number, number];
  flow: [number, number];
  /** the gearbox's oil [°C], [bar]; the two hydraulic systems [bar] */
  mgb: { t: number; p: number };
  hyd: [number, number];
  /** each engine: afire; its emergency switch pressed (its fuel, its air cut); the bottles left */
  fire: [boolean, boolean];
  emer: [boolean, boolean];
  bottles: number;
  /** seconds run: the lamps' flash, the pre-flight test's */
  t: number;
}
export const freshSystems = (): HeliSystems => ({
  sw: Object.fromEntries(SWITCH_IDS.map((id) => [id, SWITCHES[id].start])) as Record<SwitchId, number>,
  failed: Object.fromEntries(FAIL_IDS.map((id) => [id, false])) as Record<FailId, boolean>,
  cranking: [false, false],
  burnt: [0, 0],
  battery: 1,
  volts: { battery: BATTERY.volts, gen: [BATTERY.gen, BATTERY.gen], bus: [BATTERY.gen, BATTERY.gen] },
  amps: [55, 55],
  supply: [...SUPPLY] as [number, number],
  n1: [84, 84],
  tot: [560, 560],
  oilT: [78, 78],
  oilP: [4.2, 4.2],
  flow: [110, 110],
  mgb: { t: 74, p: 3.4 },
  hyd: [HYD_BAR, HYD_BAR],
  fire: [false, false],
  emer: [false, false],
  bottles: 2,
  t: 0,
});

/** A switch to a place of its own (the ones between them for what turns); what it now is. */
export function setSwitch(S: HeliSystems, id: SwitchId, v: number): number {
  const d = SWITCHES[id];
  const whole = !["instrumentLevel", "ventCockpit", "heating"].includes(id);
  const x = Math.min(Math.max(Number.isFinite(v) ? v : S.sw[id], d.min), d.max);
  S.sw[id] = whole ? Math.round(x) : x;
  return S.sw[id];
}

export interface SystemsIn {
  dt: number;
  /** the fuel aboard [kg], what the two engines drank this step [kg] */
  fuel: number;
  drank: number;
  /** each engine turning, its torque [share] */
  engines: readonly [boolean, boolean];
  torque: readonly [number, number];
  /** the rotor's speed [share] */
  nr: number;
  onGround: boolean;
  /** the air outside [°C] */
  oat: number;
}
const toward = (x: number, to: number, k: number) => x + (to - x) * (1 - Math.exp(-k));

/** Something breaks, or is mended: a fire lit, or out. */
export function setFailure(S: HeliSystems, id: FailId, on = true): void {
  S.failed[id] = on;
  const k = id === "fire1" ? 0 : id === "fire2" ? 1 : null;
  if (k !== null) {
    S.fire[k] = on;
    S.burnt[k] = 0;
  }
}
/** Whether an engine may turn: its main switch on, its emergency switch untouched, fuel in its supply tank, itself whole. */
export const mayRun = (S: HeliSystems, k: 0 | 1) =>
  S.sw[k ? "engine2" : "engine1"] > 0 && !S.emer[k] && S.supply[k] > 0.05 && !S.failed[k ? "engine2" : "engine1"] && S.burnt[k] < BURNS;
/** Whether its starter has what it needs: a live bus. */
export const mayCrank = (S: HeliSystems, k: 0 | 1) => busLive(S, k) || busLive(S, (1 - k) as 0 | 1);
/** the share of the controls' help the hydraulics give: one system is enough; none, the arms alone */
export const helpOf = (S: HeliSystems) => Math.min(Math.max(S.hyd[0], S.hyd[1]) / (0.4 * HYD_BAR), 1);
/** each bus powered; the avionics: the displays, the autopilot, the navigators */
export const busLive = (S: HeliSystems, k: 0 | 1) => S.volts.bus[k] > LIVE_V;
export const avionics = (S: HeliSystems, k: 0 | 1) => busLive(S, k) && S.sw[k ? "avionics2" : "avionics1"] > 0;

export function stepSystems(S: HeliSystems, i: SystemsIn): void {
  const { dt } = i;
  S.t += dt;
  // ---- the fuel: each engine from its own supply tank; the pumps fill them from the main one, over their brim back into it
  const share = i.torque[0] + i.torque[1];
  const main = Math.max(i.fuel - S.supply[0] - S.supply[1], 0);
  let left = main;
  for (const k of [0, 1] as const) {
    if (i.engines[k]) S.supply[k] = Math.max(S.supply[k] - i.drank * (share > 0.01 ? i.torque[k] / share : 0.5), 0);
    const pump = (k ? S.sw.transferFwd : S.sw.transferAft) > 0 && busLive(S, k);
    // (either pump fills both, half as fast)
    const other = (k ? S.sw.transferAft : S.sw.transferFwd) > 0 && busLive(S, (1 - k) as 0 | 1);
    const got = Math.min((pump ? 0.3 : 0) * dt + (other ? 0.15 : 0) * dt, SUPPLY[k] - S.supply[k], left);
    S.supply[k] += Math.max(got, 0);
    left -= Math.max(got, 0);
  }
  // (never more in them than there is aboard)
  const all = S.supply[0] + S.supply[1];
  if (all > i.fuel) for (const k of [0, 1] as const) S.supply[k] *= i.fuel / Math.max(all, 1e-6);

  // ---- the current: a generator with its engine turning; tied, one feeds both; else the battery, or the ground's
  const ground = i.onGround && S.sw.groundPower > 0 ? BATTERY.ground : 0;
  for (const k of [0, 1] as const) {
    const turns = i.engines[k] && S.n1[k] > 50 && (k ? S.sw.generator2 : S.sw.generator1) > 0 && !S.failed[k ? "generator2" : "generator1"];
    S.volts.gen[k] = toward(S.volts.gen[k], turns ? BATTERY.gen : 0, dt * 3);
  }
  // (a lead battery's: down a tenth as it empties, then all at once)
  const cell = S.battery > 0.05 ? BATTERY.volts * (0.88 + 0.12 * S.battery) : BATTERY.volts * 17.6 * S.battery;
  S.volts.battery = Math.max(cell, 0);
  const batt = S.sw.battery > 0 ? S.volts.battery : 0;
  const G = S.volts.gen;
  const tie = [S.sw.busTie1 > 0, S.sw.busTie2 > 0];
  for (const k of [0, 1] as const) S.volts.bus[k] = Math.max(G[k], tie[0] && tie[1] ? G[1 - k]! : 0, tie[k] ? Math.max(batt, ground) : 0);
  const shed = Math.min(G[0], G[1]) < LIVE_V && S.sw.shedBus === 0;
  // (what is drawn [A]: the essential loads, the avionics, the heaters, the lights)
  const w = S.sw;
  const load =
    24 +
    14 * (w.avionics1 + w.avionics2) +
    (shed ? 0 : 9 * (w.pitotHeat1 + w.pitotHeat2) + 6 * w.cabinLights + 10 * w.sockets + 8 * w.ventCabin + 12 * w.ventCockpit) +
    4 * (w.transferAft + w.transferFwd + w.prime1 + w.prime2) +
    3 * (w.beacon + w.position + w.strobe + w.hisl + w.instrumentLights) +
    8 * w.floodlight +
    6 * Math.abs(w.wiper) +
    // (a starter draws the most of all)
    260 * ((S.cranking[0] ? 1 : 0) + (S.cranking[1] ? 1 : 0));
  const given = G.map((v) => (v > LIVE_V ? 1 : 0)) as [number, number];
  const n = given[0] + given[1];
  for (const k of [0, 1] as const)
    S.amps[k] = toward(S.amps[k], given[k] ? (load + (S.battery < 0.99 && w.battery ? 30 : 0)) / n : 0, dt * 4);
  if (w.battery > 0) {
    if (n || ground) S.battery = Math.min(S.battery + (30 * dt) / 3600 / BATTERY.ah, 1);
    else S.battery = Math.max(S.battery - (load * dt) / 3600 / BATTERY.ah, 0);
  }

  // ---- the engines' gas: with the torque asked, hotter as the air is; stopped, it runs down, cools
  for (const k of [0, 1] as const) {
    const q = i.torque[k];
    const run = i.engines[k];
    // (its start: turned by its starter, lit past a sixth of its speed, hot, then by itself — some fifteen seconds)
    if (S.cranking[k] && (run || !mayRun(S, k) || !mayCrank(S, k))) S.cranking[k] = false;
    const crank = S.cranking[k],
      lit = crank && S.n1[k] > 15;
    const [n1, quick] = run ? [68 + 27 * Math.min(q, 1.5) ** 0.7, 1.6] : lit ? [82, 0.11] : crank ? [24, 0.3] : [0, 0.35];
    S.n1[k] = toward(S.n1[k], n1, dt * quick);
    S.tot[k] = toward(S.tot[k], run ? 430 + 330 * q + 1.2 * (i.oat - 15) : lit ? 790 : i.oat, dt * (run ? 1.2 : lit ? 0.35 : 0.03));
    if (S.fire[k]) S.burnt[k] += dt;
    S.oilT[k] = toward(S.oilT[k], run ? 70 + 22 * q + 0.3 * (i.oat - 15) : i.oat, dt * 0.01);
    S.oilP[k] = toward(S.oilP[k], S.n1[k] > 20 ? 2 + 0.03 * (S.n1[k] - 20) : 0, dt * 2);
    S.flow[k] = toward(S.flow[k], run ? 48 + 150 * q : 0, dt * 2);
  }
  // ---- what the rotor turns: the gearbox's oil, the two hydraulic pumps (one cut off by the test, on the ground)
  // (its oil lost: no pressure in twenty seconds, hotter and hotter — half an hour is what it is proved for)
  const dry = S.failed.gearbox;
  S.mgb.t = toward(S.mgb.t, (dry ? 135 : 62) + 14 * share, dt * (dry ? 0.004 : 0.01));
  S.mgb.p = toward(S.mgb.p, dry ? 0 : 3.4 * Math.min(i.nr / 0.9, 1), dt * (dry ? 0.12 : 2));
  const test = i.onGround ? w.hydraulicsTest : 0;
  for (const k of [0, 1] as const) {
    const cut = test === (k ? 1 : -1) || S.failed[k ? "hydraulics2" : "hydraulics1"];
    S.hyd[k] = toward(S.hyd[k], cut ? 0 : HYD_BAR * Math.min(i.nr / 0.4, 1), dt * 4);
  }
}

/** An engine's emergency switch: its fuel and its air cut, the bottle ready; pressed again, open. */
export function pressFire(S: HeliSystems, k: 0 | 1): boolean {
  S.emer[k] = !S.emer[k];
  return S.emer[k];
}
/** A bottle into an engine whose emergency switch is pressed; whether one went. */
export function pressBottle(S: HeliSystems, k: 0 | 1): boolean {
  if (!S.emer[k] || S.bottles === 0) return false;
  S.bottles--;
  S.fire[k] = false;
  S.failed[k ? "fire2" : "fire1"] = false;
  return true;
}

/** the warning unit's lamps lit now: its names on the rig (scripts/build-h145-cockpit.py LAMPS) */
export const LAMPS = [
  ...["fuel1", "fuel2", "fail1", "fail2", "rpm", "oilp", "batt", "ap", "smoke"],
  ...["fire1", "fire2", "ext1", "ext2", "bot1", "bot2", "active1", "active2"],
] as const;
export type Lamp = (typeof LAMPS)[number];
/** What is wrong, as the warning unit says it. `held`: the autopilot has what it needs to hold the craft. */
export function lampsOf(
  S: HeliSystems,
  i: { engines: readonly [boolean, boolean]; nr: number; onGround: boolean; held: boolean },
): Record<Lamp, boolean> {
  const out = Object.fromEntries(LAMPS.map((k) => [k, false])) as Record<Lamp, boolean>;
  if (!busLive(S, 0) && !busLive(S, 1)) return out;
  if (S.sw.warningTest === 1) return Object.fromEntries(LAMPS.map((k) => [k, true])) as Record<Lamp, boolean>;
  for (const k of [0, 1] as const) {
    const n = k + 1;
    const T = S.sw[k ? "fireTest2" : "fireTest1"];
    const fire = S.fire[k] || T === 2;
    out[`fire${n}` as Lamp] = fire;
    out[`active${n}` as Lamp] = S.emer[k];
    out[`ext${n}` as Lamp] = T >= 1 || (S.emer[k] && S.bottles > 0);
    out[`bot${n}` as Lamp] = S.emer[k] && S.bottles < 2;
    out[`fuel${n}` as Lamp] = S.supply[k] < 24;
    out[`fail${n}` as Lamp] = !i.engines[k];
  }
  out.rpm = i.nr < 0.95 || i.nr > 1.09;
  out.oilp = S.mgb.p < 1;
  out.batt = S.volts.gen[0] < LIVE_V && S.volts.gen[1] < LIVE_V;
  out.ap = !i.held;
  return out;
}
