// The defence against a missile at us (docs/PLAN-GUERRE-AAA.md W14c — the PCD's DAS and RWR, the warning strip): what to fly. An infrared
// missile: break into it — the turn towards it that sweeps its line of sight fastest — and flares. A radar-guided one: put it on the beam
// — the heading square to its line, the nearer of the two to ours: its Doppler notch — and chaff. Pure: bearings true [rad].

export interface DefenseCue {
  kind: "break" | "beam";
  /** the heading to fly [rad, true, 0…2π] and the way to turn to it (L, R) */
  hdg: number;
  turn: "L" | "R";
  cm: "flares" | "chaff";
  /** said: « BREAK R 087 · FLARES », « BEAM L 312 · CHAFF » */
  text: string;
}

const wrap = (a: number) => ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
/** The signed turn from `a` to `b` [rad, + right], −π…π. */
const turnOf = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** The cue for a missile whose true bearing from us is `brg` [rad], its seeker's kind, our heading [rad]. */
export function defenseCue(brg: number, seeker: "ir" | "radar", heading: number): DefenseCue {
  let hdg: number;
  let kind: DefenseCue["kind"];
  if (seeker === "ir") {
    kind = "break";
    hdg = wrap(brg);
  } else {
    kind = "beam";
    const a = wrap(brg + Math.PI / 2),
      b = wrap(brg - Math.PI / 2);
    hdg = Math.abs(turnOf(heading, a)) <= Math.abs(turnOf(heading, b)) ? a : b;
  }
  const turn = turnOf(heading, hdg) >= 0 ? "R" : "L";
  const cm = seeker === "ir" ? "flares" : "chaff";
  const deg = String(Math.round((hdg * 180) / Math.PI) % 360).padStart(3, "0");
  return { kind, hdg, turn, cm, text: `${kind === "break" ? "BREAK" : "BEAM"} ${turn} ${deg} · ${cm.toUpperCase()}` };
}
