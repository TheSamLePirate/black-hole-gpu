// The Space Shuttle's radios and its Ku-band dish (docs/PLAN-NAVETTE-HELICOPTERES.md, N31), from the Shuttle Crew Operations Manual (2.4,
// 2.24): the S-band's voice and data — through the relay satellites above, or straight down to the ground's stations —, on the antenna its
// computers choose or the crew does; the ultra-high frequency near the launch and the landing; the dish on its boom out of the payload bay,
// a radar for the rendezvous or a third voice. With none of the three, or within the entry's glow, Houston neither hears nor is heard.
//
// Pure: a state and a step in. Its switches by their deck's property; seconds, degrees.

export type Vec3 = [number, number, number];

export interface KuState {
  /** how far its dish points from what it follows [°]; it holds it */
  off: number;
  track: boolean;
  /** a search under way: the seconds left */
  search: number;
  /** cut off its boom by its pyrotechnics */
  gone: boolean;
}
export const freshKu = (): KuState => ({ off: 0, track: false, search: 0, gone: false });

/** Its switches, as they stand on the pad (the S-band's mode: 0 SGLS, 1 STDN LO, 2 STDN HI, 3 TDRS DATA, 4 TDRS RNG; its antenna: 0 the computers',
 *  then low left ahead and aft, up left, low right, up right; the UHF's: 0 EVA, 1 OFF, 2 SPLX, 3 SPLX+G, 4 G T/R; the dish's function: 0 GPC, 1 GPC
 *  DESIG, 2 AUTO TRACK, 3 MAN SLEW, its mode: −1 COMM, 0 radar, 1 radar on a transponder). */
export const RADIO_SWITCHES: Record<string, number> = {
  "antenna/s-pm-power-sel-switch": 1,
  "antenna/s-pm-preamp-sel-switch": 1,
  "antenna/s-pm-preamp-standby-switch": 1,
  "antenna/s-pm-preamp-operate-switch": 1,
  "antenna/s-pm-mode-selection-switch": 3,
  "antenna/xpndr-sel-switch": 1,
  "antenna/s-fm-power-sel-switch": 1,
  "antenna/s-fm-data-source-switch": 0,
  "antenna/uhf-sel-switch": 4,
  "antenna/uhf-freq-switch": 1,
  "antenna/uhf-string-switch": 1,
  "sband/sband-pm": 0,
  "antenna/ku-antenna-slew-azimuth-cmd": 0,
  "antenna/ku-antenna-slew-elevation-cmd": 0,
  "antenna/ku-antenna-search-switch": 0,
  "ku/slew-rate": 0,
  "ku/function": 0,
  "ku/mode": 0,
  "mechanical/ku-antenna-heater-cb": 1,
  "mechanical/ku-antenna-cable-heater-cb": 1,
  "mechanical/ku-antenna-sig-proc-cb": 1,
  "mechanical/ku-antenna-arm-switch": 0,
  "mechanical/ku-antenna-jett-switch": 0,
  "mechanical/ku-antenna-jett-A-cb": 1,
  "mechanical/ku-antenna-jett-B-cb": 1,
};

export interface RadioWorld {
  at(id: string): number;
  /** a main bus lives */
  power: boolean;
  /** the dish on its boom, all the way out */
  out: boolean;
}
export interface RadioIn {
  dt: number;
  /** the height over the ground [m]; the glow of the entry about it */
  h: number;
  blackout: boolean;
  /** the sky's way on the ship's axes (left, up, nose): the relay satellites'; the ground's stations the other */
  up: Vec3;
  /** something its radar can hold: the station, Hubble, within its reach */
  target: boolean;
}

/** The antennas about the nose, by the selector's place (panel C3): left or right, up or low, ahead or aft; two of its ten places are the
 *  computers' (0, 9). */
const QUADRANTS = ["", "LLF", "LLA", "ULF", "ULA", "LRF", "LRA", "URF", "URA"] as const;
/** the one that looks a way */
export const quadrantOf = (v: Readonly<Vec3>): string => `${v[1] >= 0 ? "U" : "L"}${v[0] >= 0 ? "L" : "R"}${v[2] >= 0 ? "F" : "A"}`;
const looks = (want: string, v: Readonly<Vec3>): boolean => {
  // (a face nearly edge on is still heard by its neighbour)
  const [side, across, ahead] = [want[0], want[1], want[2]];
  return (side === "U" ? v[1] : -v[1]) > -0.17 && (across === "L" ? v[0] : -v[0]) > -0.17 && (ahead === "F" ? v[2] : -v[2]) > -0.17;
};

/** under this height the ground's stations are in sight of the launch and of the landing [m] */
const NEAR_GROUND = 130e3;

/** The S-band carries its voice: its transponder, its amplifier — the low-noise one too through the satellites —, an antenna that looks there. */
export function sBand(W: RadioWorld, i: Pick<RadioIn, "h" | "up" | "blackout">): boolean {
  const on = (k: string) => W.at(`antenna/${k}`) !== 0;
  if (!W.power || i.blackout || !on("xpndr-sel-switch") || !on("s-pm-power-sel-switch")) return false;
  const relay = W.at("antenna/s-pm-mode-selection-switch") >= 3;
  if (relay && !(on("s-pm-preamp-sel-switch") && on("s-pm-preamp-operate-switch"))) return false;
  if (!relay && i.h > NEAR_GROUND) return false;
  const to = relay ? i.up : (i.up.map((x) => -x) as Vec3);
  const place = QUADRANTS[W.at("sband/sband-pm")];
  return !place || looks(place, to);
}
/** The ultra-high frequency: near the ground, its set neither off nor on the walkers' own. */
export const uhf = (W: RadioWorld, i: Pick<RadioIn, "h" | "blackout">): boolean =>
  W.power && !i.blackout && i.h < NEAR_GROUND && W.at("antenna/uhf-sel-switch") >= 2;
/** The dish alive: out, electricity, its processor. */
const dish = (K: KuState, W: RadioWorld): boolean =>
  !K.gone && W.out && W.power && W.at("mechanical/ku-antenna-elec-cb") !== 0 && W.at("mechanical/ku-antenna-sig-proc-cb") !== 0;
/** The dish a voice: on COMM, on its satellite. */
export const kuVoice = (K: KuState, W: RadioWorld, i: Pick<RadioIn, "blackout">): boolean =>
  dish(K, W) && !i.blackout && W.at("ku/mode") < 0 && K.off < 1.5;
/** The dish a radar that holds its target. */
export const radarHolds = (K: KuState, W: RadioWorld): boolean => dish(K, W) && W.at("ku/mode") >= 0 && K.track;

/** Houston hears it, by one of the three. */
export const inTouch = (K: KuState, W: RadioWorld, i: Pick<RadioIn, "h" | "up" | "blackout">): boolean =>
  sBand(W, i) || uhf(W, i) || kuVoice(K, W, i);

/** the dish's slews by hand [°/s]: slow, fast; pointed by the computers; what its search takes [s]; within what it takes hold [°] */
const SLEW = [0.4, 20] as const;
const POINT = 5;
const SEARCH_S = 12;
const BEAM = 1.5;

/** `dt` seconds of the dish. */
export function stepKu(K: KuState, W: RadioWorld, i: Pick<RadioIn, "dt" | "target">) {
  if (K.gone) return;
  // ---- cut away: armed, its two breakers' either one
  if (
    W.power &&
    W.at("mechanical/ku-antenna-arm-switch") !== 0 &&
    W.at("mechanical/ku-antenna-jett-switch") !== 0 &&
    ["A", "B"].some((k) => W.at(`mechanical/ku-antenna-jett-${k}-cb`) !== 0)
  ) {
    Object.assign(K, { gone: true, track: false, off: 0, search: 0 });
    return;
  }
  if (!dish(K, W)) {
    Object.assign(K, { track: false, search: 0 });
    return;
  }
  const how = W.at("ku/function");
  const hand = Math.hypot(W.at("antenna/ku-antenna-slew-azimuth-cmd"), W.at("antenna/ku-antenna-slew-elevation-cmd"));
  const go = (rate: number) => void (K.off = Math.max(K.off - rate * i.dt, 0));
  if (how <= 1) go(POINT);
  else if (how === 3 && hand) {
    // (the levers held: off what it had, up to where it can no longer be found but by a search)
    K.off = Math.min(K.off + SLEW[W.at("ku/slew-rate") ? 1 : 0] * hand * i.dt, 60);
  }
  if (W.at("antenna/ku-antenna-search-switch") && K.off > BEAM) {
    K.search = (K.search || SEARCH_S) - i.dt;
    if (K.search <= 0) K.off = K.search = 0;
  } else K.search = 0;
  K.track = i.target && K.off < BEAM && W.at("ku/mode") >= 0;
}
