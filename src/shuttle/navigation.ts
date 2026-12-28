// The Space Shuttle's navigation (docs/PLAN-NAVETTE-HELICOPTERES.md, N30), from the Shuttle Crew Operations Manual (2.13): three inertial
// units that drift, and what corrects them on the way down — the satellites, three TACAN sets under 145,000 ft, the air data's height
// under Mach 2.5, three microwave landing sets on the runway's axis —; the two air data probes, stowed until Mach 5; the two radar
// altimeters. What it believes of its place, against where it is, is `err`: the guidance to the runway, the head-up display's runway and
// the horizontal situation are laid on it. With its aids alive the error is a few metres, and none on the runway's axis.
//
// Every runway the game lands it on is taken as equipped (a microwave landing system, a TACAN beside it), as Kennedy, Edwards, White Sands
// and the abort's runways across the Atlantic were. Pure: a state and a step in. Metres, seconds; its switches by their deck's property.

export type Vec3 = [number, number, number];

export interface NavState {
  /** where it believes it is, less where it is: east, north, up [m] */
  err: Vec3;
  /** the probes, left and right: 0 stowed … 1 out */
  probes: [number, number];
  /** the sets locked on */
  tacan: [boolean, boolean, boolean];
  mls: [boolean, boolean, boolean];
  gps: boolean;
  /** the Mach number last flown */
  mach: number;
}
export const freshNav = (): NavState => ({
  err: [0, 0, 0],
  probes: [0, 0],
  tacan: [false, false, false],
  mls: [false, false, false],
  gps: true,
  mach: 0,
});

/** Its switches and breakers, as they stand with the orbiter powered on its pad (the TACAN's: 0 OFF, 1 RCV, 2 T/R, 3 GPC; the probes': 0 STOW,
 *  1 DEPLOY, 2 DEPLOY/HEAT, and the stowing's 1 ENABLE; the satellites' amplifiers': 1 main A, −1 main C). */
export const NAV_SWITCHES: Record<string, number> = {
  ...Object.fromEntries(
    [1, 2, 3].flatMap((k) => [
      [`navigation/imu${k}-switch`, 1],
      [`navigation/tacan-sys${k}-switch`, 3],
      [`navigation/mls-sys${k}-switch`, 1],
      [`circuit-breakers/tacan${k}`, 1],
      [`circuit-breakers/mls${k}`, 1],
    ]),
  ),
  ...Object.fromEntries(
    ["left", "right"].flatMap((s) => [
      [`navigation/air-data-deploy-${s}-switch`, 0],
      [`navigation/air-data-stow-${s}-switch`, 1],
    ]),
  ),
  "navigation/radar-altimeter-1-power": 1,
  "navigation/radar-altimeter-2-power": 1,
  "navigation/gps-power-switch": 1,
  "navigation/gps-preamp-1-switch": 1,
  "navigation/gps-preamp-2-switch": -1,
  // (the landing system's channel, on its three thumbwheels: hundreds, tens, units)
  "navigation/mls-channel-set-pos1": 0,
  "navigation/mls-channel-set-pos2": 0,
  "navigation/mls-channel-set-pos3": 8,
};
/** The channel of a runway's landing system by the way it is landed [°]: each end its own (the game's). */
export const mlsChannel = (hdg: number): number => 1 + (Math.round((((hdg % 360) + 360) % 360) / 10) % 36);
export const channelSet = (W: NavWorld): number =>
  W.at("navigation/mls-channel-set-pos1") * 100 + W.at("navigation/mls-channel-set-pos2") * 10 + W.at("navigation/mls-channel-set-pos3");
/** the thumbwheels on a channel */
export const dialled = (channel: number): Record<string, number> =>
  Object.fromEntries([100, 10, 1].map((d, k) => [`navigation/mls-channel-set-pos${k + 1}`, Math.floor(channel / d) % 10]));

export interface NavWorld {
  /** a switch's place */
  at(id: string): number;
  /** the three main buses [V] */
  main: readonly number[];
}
/** Where it is, for its receivers. */
export interface NavIn {
  dt: number;
  /** the height over the sea [m]; the Mach number; the glow of the entry about it (no radio through it) */
  h: number;
  mach: number;
  blackout: boolean;
  /** its place known otherwise: on orbit, its state vector sent up by Houston; standing on the ground */
  known: boolean;
  /** how far askew its inertial units are [°]: a tenth of a degree doubles their drift (none said: true) */
  askew?: number;
  /** the runway it goes to: along and across its axis from the threshold, its length [m], the way it is landed [°]; null: none */
  runway: { along: number; across: number; len: number; hdg: number } | null;
}

const FT = 0.3048;
const NM = 1852;
/** what each aid leaves of the error, level and up [m], and how soon [s] */
const GPS = { level: 5, up: 8, tau: 10 },
  TACAN = { level: 90, tau: 25, ceiling: 145e3 * FT, range: 400 * NM },
  AIR = { up: 15, tau: 20, mach: 2.5 },
  MLS = { tau: 4, range: 20 * NM, ceiling: 20e3 * FT, half: Math.tan((15 * Math.PI) / 180) };
/** the units' drift left alone, east, north, up [m/s]: a mile and more by the end of an entry; the most it is let grow to [m] */
const DRIFT: Vec3 = [0.8, -0.55, 0.3];
const WORST = 9000;
/** the probe's travel with one motor [s] */
const PROBE_S = 15;
/** the air data's sets on each probe: 1 and 3 left, 2 and 4 right; each set's main bus */
const SETS = [
  [1, 3],
  [2, 4],
] as const;
const SET_BUS = [0, 1, 2, 2] as const;

const live = (W: NavWorld, bus: number) => (W.main[bus] ?? 0) > 24;
const any = (W: NavWorld) => W.main.some((v) => v > 24);

/** An inertial unit (1…3) at work: its switch, its bus or its spare one. */
export const imuWorks = (W: NavWorld, k: number): boolean => W.at(`navigation/imu${k}-switch`) !== 0 && (live(W, k - 1) || live(W, k % 3));
/** It knows its attitude: one unit at least. */
export const attitudeKnown = (W: NavWorld): boolean => [1, 2, 3].some((k) => imuWorks(W, k));

/** A probe (0 left, 1 right) that gives air data: right out, one of its two sets on its breaker and its bus. */
export const probeReads = (N: NavState, W: NavWorld, side: 0 | 1): boolean =>
  N.probes[side] > 0.98 && SETS[side].some((k) => W.at(`circuit-breakers/adta${k}`) !== 0 && live(W, SET_BUS[k - 1]!));
/** Where the displays take their air data from (« AIR DATA »: 1 LEFT, 0 NAV — either —, −1 RIGHT). */
export const airDataFrom = (N: NavState, W: NavWorld, select: number): "left" | "right" | null => {
  const [l, r] = [probeReads(N, W, 0), probeReads(N, W, 1)];
  if (select > 0) return l ? "left" : null;
  if (select < 0) return r ? "right" : null;
  return l ? "left" : r ? "right" : null;
};

/** A radar altimeter (1, 2) at work. */
export const radarAlt = (W: NavWorld, k: 1 | 2): boolean =>
  W.at(`navigation/radar-altimeter-${k}-power`) !== 0 && W.at(`circuit-breakers/radar-alt${k}`) !== 0 && live(W, k - 1);

const tacanOn = (W: NavWorld, k: number) =>
  W.at(`navigation/tacan-sys${k}-switch`) !== 0 && W.at(`circuit-breakers/tacan${k}`) !== 0 && live(W, k - 1);
const mlsOn = (W: NavWorld, k: number) =>
  W.at(`navigation/mls-sys${k}-switch`) !== 0 && W.at(`circuit-breakers/mls${k}`) !== 0 && live(W, k - 1);
const gpsOn = (W: NavWorld) =>
  W.at("navigation/gps-power-switch") !== 0 &&
  [1, 2].some((k) => {
    const v = W.at(`navigation/gps-preamp-${k}-switch`);
    return v !== 0 && live(W, v > 0 ? 0 : 2);
  });

/** What it takes of electricity [kW], on the three main buses: its receivers, the probes' heaters. */
export function navLoads(W: NavWorld): [number, number, number] {
  const q: [number, number, number] = [0, 0, 0];
  for (const k of [1, 2, 3] as const) {
    if (imuWorks(W, k)) q[k - 1]! += 0.05;
    if (tacanOn(W, k)) q[k - 1]! += 0.04;
  }
  if (W.at("navigation/air-data-deploy-left-switch") === 2) q[0] += 0.45;
  if (W.at("navigation/air-data-deploy-right-switch") === 2) q[1] += 0.45;
  return q;
}

/** In the microwave landing system's beam: ±15° about the axis from its antenna past the far end, 20 miles. */
export const inBeam = (r: NonNullable<NavIn["runway"]>, h: number): boolean => {
  const back = r.len - r.along;
  return back > 50 && r.along > -MLS.range && h < MLS.ceiling && Math.abs(r.across) < 60 + back * MLS.half;
};

/** `dt` seconds of it. */
export function stepNav(N: NavState, W: NavWorld, i: NavIn) {
  const { dt } = i;
  N.mach = i.mach;
  // ---- the probes, by their motors (stowed again only where the stowing is enabled)
  for (const s of [0, 1] as const) {
    const side = s ? "right" : "left";
    const out = W.at(`navigation/air-data-deploy-${side}-switch`) !== 0;
    if (!any(W) || (!out && W.at(`navigation/air-data-stow-${side}-switch`) === 0)) continue;
    N.probes[s] = Math.min(Math.max(N.probes[s] + ((out ? 1 : -1) * dt) / PROBE_S, 0), 1);
  }
  // ---- the receivers
  const R = i.runway;
  const near = !!R && Math.hypot(R.along, R.across) < TACAN.range && i.h < TACAN.ceiling && !i.blackout;
  const beam = !!R && !i.blackout && inBeam(R, i.h) && channelSet(W) === mlsChannel(R.hdg);
  for (const k of [0, 1, 2] as const) {
    N.tacan[k] = near && tacanOn(W, k + 1);
    N.mls[k] = beam && mlsOn(W, k + 1);
  }
  N.gps = gpsOn(W) && !i.blackout;
  // ---- the error: it drifts, and each aid brings it down to its own
  const E = N.err;
  const mls = N.mls.some((x) => x),
    tacan = N.tacan.some((x) => x);
  if (i.known) {
    for (const a of [0, 1, 2] as const) E[a] *= Math.exp(-dt / 60);
    return;
  }
  const level = mls ? [0, MLS.tau] : N.gps ? [GPS.level, GPS.tau] : tacan ? [TACAN.level, TACAN.tau] : null;
  const airUp = i.mach < AIR.mach && ([0, 1] as const).some((s) => probeReads(N, W, s));
  const up = mls ? [0, MLS.tau] : N.gps ? [GPS.up, GPS.tau] : airUp ? [AIR.up, AIR.tau] : null;
  const drift = 1 + Math.min((i.askew ?? 0) / 0.1, 9);
  const step = (a: 0 | 1 | 2, size: number, to: readonly number[] | null) => {
    if (!to || size < to[0]!) return Math.min(Math.max(E[a] + DRIFT[a] * drift * dt, -WORST), WORST);
    const want = size > 0 ? (E[a] / size) * to[0]! : 0;
    return want + (E[a] - want) * Math.exp(-dt / to[1]!);
  };
  const flat = Math.hypot(E[0], E[1]);
  E[0] = step(0, flat, level);
  E[1] = step(1, flat, level);
  E[2] = step(2, Math.abs(E[2]), up);
}

/** The error along a runway's axis and across it [m] (`hdg`: the way landed, from the north [rad]). */
export const onAxis = (err: Readonly<Vec3>, hdg: number): { along: number; across: number; up: number } => ({
  along: err[0] * Math.sin(hdg) + err[1] * Math.cos(hdg),
  across: err[0] * Math.cos(hdg) - err[1] * Math.sin(hdg),
  up: err[2],
});
