// How a launch is heard (docs/PLAN-NAVETTE-HELICOPTERES.md N6e): late. What the engines did, second by second, and where they were; an ear
// anywhere hears each instant when its sound arrives — so the flame is seen first, the roar comes 15 s after it 5 km off, from where the
// vehicle was then, its pitch falling as it climbs away; what bangs once (the bolts, a separation) is heard once, late too. Aboard, the
// structure carries it at once. Pure: no audio here — audio/engine.ts plays what `hear` gives. The pad's frame (layout.ts) [m], seconds.
import { soundSpeed } from "../audio/space";
import type { V3 } from "./layout";

/** What the vehicle's engines do at an instant. */
export interface LaunchSource {
  t: number;
  at: V3;
  /** the boosters' level, the main engines' (0 … 1) */
  srb: number;
  ssme: number;
  /** the air's density there over the sea's */
  air: number;
}
export type LaunchBang = "boosters" | "release" | "separation" | "tank";
export interface Heard {
  /** where it comes from: where the vehicle was as it made it */
  at: V3;
  dist: number;
  /** how loud it is at the ear (0 … 1) */
  srb: number;
  ssme: number;
  /** the pitch's factor; how late it is [s] */
  dop: number;
  lag: number;
  /** what bangs now, how loud */
  bangs: { kind: LaunchBang; level: number }[];
}

/** the past kept [s]: the sound of 30 km */
const KEPT = 90;
const EVERY = 0.05;

/** How loud a launch is at `d` metres: over a hundred decibels still at five kilometres — a game's scale, not the ear's: 1 at the pad,
 *  about half at one kilometre, a fifth at five; in thin air it fades with the air that carries it. */
export const loudAt = (d: number, air: number): number => (1 / (1 + d / 900) ** 0.85) * Math.sqrt(Math.min(Math.max(air, 0), 1));

const gone = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

export class LaunchEar {
  past: LaunchSource[] = [];
  private bangs: { t: number; at: V3; air: number; kind: LaunchBang; done: boolean }[] = [];

  clear() {
    this.past = [];
    this.bangs = [];
  }

  /** What the engines do now. A clock gone back: another launch. */
  step(s: LaunchSource) {
    const last = this.past.at(-1);
    if (last && s.t < last.t) this.clear();
    else if (last && s.t - last.t < EVERY) return;
    this.past.push(s);
    while (this.past.length > 2 && s.t - this.past[0]!.t > KEPT) this.past.shift();
    this.bangs = this.bangs.filter((b) => s.t - b.t < KEPT);
  }
  bang(kind: LaunchBang, s: Pick<LaunchSource, "t" | "at" | "air">) {
    this.bangs.push({ kind, t: s.t, at: s.at, air: s.air, done: false });
  }

  /** What has just banged, heard at once: aboard. */
  takeAll(t: number): LaunchBang[] {
    const now = this.bangs.filter((b) => !b.done && t - b.t < 0.6).map((b) => b.kind);
    for (const b of this.bangs) b.done = true;
    return now;
  }

  /** What an ear hears at `t`: null, nothing has reached it yet. */
  hear(ear: readonly number[], t: number): Heard | null {
    const P = this.past;
    const late = (at: readonly number[], air: number) => {
      const d = gone(at, ear);
      // (the air's own speed of sound between the two: the mean of theirs)
      return d / ((soundSpeed(1) + soundSpeed(Math.max(air, 0.01))) / 2);
    };
    const bangs: Heard["bangs"] = [];
    for (const b of this.bangs) {
      const due = b.t + late(b.at, b.air);
      if (b.done || due > t) continue;
      b.done = true;
      // (the eye taken elsewhere meanwhile, where it had passed long ago: not heard)
      if (t - due < 0.6) bangs.push({ kind: b.kind, level: loudAt(gone(b.at, ear), b.air) });
    }
    // the newest instant whose sound has arrived
    let i = P.length - 1;
    while (i >= 0 && P[i]!.t + late(P[i]!.at, P[i]!.air) > t) i--;
    if (i < 0) return bangs.length ? { at: this.bangs[0]!.at, dist: 0, srb: 0, ssme: 0, dop: 1, lag: 0, bangs } : null;
    const a = P[i]!,
      b = P[i + 1];
    let s = a;
    if (b) {
      const ta = a.t + late(a.at, a.air),
        tb = b.t + late(b.at, b.air);
      const u = Math.min(Math.max((t - ta) / Math.max(tb - ta, 1e-6), 0), 1);
      const mix = (x: number, y: number) => x + (y - x) * u;
      s = {
        t: mix(a.t, b.t),
        at: [mix(a.at[0], b.at[0]), mix(a.at[1], b.at[1]), mix(a.at[2], b.at[2])],
        srb: mix(a.srb, b.srb),
        ssme: mix(a.ssme, b.ssme),
        air: mix(a.air, b.air),
      };
    }
    // (the pitch: a second of its making heard over how long — held within an octave)
    const j = Math.max(0, i - 4),
      k = Math.min(P.length - 1, i + 1);
    const [p, q] = [P[j]!, P[k]!];
    const heard = q.t + late(q.at, q.air) - (p.t + late(p.at, p.air));
    const dop = k > j && heard > 1e-6 ? Math.min(Math.max((q.t - p.t) / heard, 0.5), 2) : 1;
    const dist = gone(s.at, ear);
    const L = loudAt(dist, s.air);
    return { at: s.at, dist, srb: s.srb * L, ssme: s.ssme * L, dop, lag: t - s.t, bangs };
  }
}
