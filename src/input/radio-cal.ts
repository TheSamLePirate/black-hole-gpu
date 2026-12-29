// A radio's calibration (PLAN-DRONE-SIM-AAA DS3, §8): the wizard the controllers' screen walks the player through — pure, the
// radio's snapshots in, its profile (input/radio.ts) out. As Betaflight's and the simulators' own:
//   rest     — sticks centred, the throttle down, the switches off: each channel's rest (its centre, the throttle's low end);
//   sweep    — both sticks round their whole travel: each channel's ends;
//   throttle, roll, pitch, yaw — one stick moved at a time to its end (the throttle up, rolled right, pitched forward, yawed right):
//              which channel is which, and its direction (reversed when it went the other way);
//   arm      — the arm switch flipped: its channel, the side it went to (its range: 1700…2100 µs high, 900…1300 low);
//   mode     — the flight mode switch through its positions (may be skipped): Angle at its first, Horizon at its middle, Acro at its
//              last; a two-position one: Angle and Acro;
//   turtle   — the turtle's switch (may be skipped).
// A step goes on only once what it waits for was seen; what it saw is said (`why`).

import { tf } from "../i18n";
import type { DeviceSnapshot } from "./axes";
import { type AuxRange, type ChannelCal, type RadioProfile, type StickFn, toUs } from "./radio";

export type CalStep = "rest" | "sweep" | "throttle" | "roll" | "pitch" | "yaw" | "arm" | "mode" | "turtle" | "done";
export const CAL_STEPS: CalStep[] = ["rest", "sweep", "throttle", "roll", "pitch", "yaw", "arm", "mode", "turtle", "done"];
/** the steps the player may skip */
export const CAL_OPTIONAL: ReadonlySet<CalStep> = new Set(["mode", "turtle"]);

/** a channel moved this much (of its −1…1) is the one moved */
const MOVED = 0.5;

export class RadioCalibration {
  step: CalStep = "rest";
  private rest: number[] = [];
  private lo: number[] = [];
  private hi: number[] = [];
  private last: number[] = [];
  /** the channels already given a stick or a switch */
  private taken = new Set<number>();
  private sticks: Partial<Record<StickFn, ChannelCal>> = {};
  private aux: AuxRange[] = [];
  /** the mode switch's channel (the first moved in its step) and its positions seen (µs), its rest's first */
  private modeAxis = -1;
  private positions: number[] = [];
  /** what the current step saw (its channel, its side), or why it cannot go on */
  why = "";
  /** what the last step took, as the screen says it: its function, its channel, reversed (a stick) or high (a switch), positions */
  seen: { fn: CalStep; axis?: number; reversed?: boolean; high?: boolean; positions?: number; channels?: number } | null = null;

  constructor(
    readonly model: string,
    readonly name: string,
  ) {}

  /** A frame of the radio. */
  observe(d: DeviceSnapshot) {
    this.last = [...d.axes];
    if (this.step === "rest") {
      this.rest = [...d.axes];
      this.why = "";
      return;
    }
    if (this.step === "sweep") {
      d.axes.forEach((v, i) => {
        this.lo[i] = Math.min(this.lo[i] ?? v, v);
        this.hi[i] = Math.max(this.hi[i] ?? v, v);
      });
      return;
    }
    if (this.step === "mode") {
      if (this.modeAxis < 0) {
        const m = this.moved();
        if (!m) return;
        this.modeAxis = m.axis;
        this.positions = [toUs(this.rest[m.axis] ?? 0)];
      }
      const us = toUs(d.axes[this.modeAxis] ?? 0);
      if (!this.positions.some((p) => Math.abs(p - us) < 150)) this.positions.push(us);
    }
  }

  /** The channel moved the most from its rest now (not one already taken), and which way. */
  private moved(): { axis: number; by: number } | null {
    let best: { axis: number; by: number } | null = null;
    this.last.forEach((v, i) => {
      if (this.taken.has(i)) return;
      const by = v - (this.rest[i] ?? 0);
      if (Math.abs(by) >= MOVED && (!best || Math.abs(by) > Math.abs(best.by))) best = { axis: i, by };
    });
    return best;
  }

  /** The current step has what it needs. */
  canNext(): boolean {
    switch (this.step) {
      case "rest":
        return this.rest.length >= 4;
      case "sweep":
        // (four channels at least swept most of their travel: the two sticks)
        return this.lo.filter((l, i) => (this.hi[i] ?? l) - l > 1.2).length >= 4;
      case "throttle":
      case "roll":
      case "pitch":
      case "yaw":
      case "arm":
      case "turtle":
        return this.moved() !== null;
      case "mode":
        return this.positions.length >= 2;
      default:
        return false;
    }
  }

  /** On to the next step, taking what this one saw. */
  next(): boolean {
    if (!this.canNext()) {
      this.why = "nothing seen yet";
      return false;
    }
    const s = this.step;
    if (s === "throttle" || s === "roll" || s === "pitch" || s === "yaw") {
      const m = this.moved()!;
      const i = m.axis;
      this.taken.add(i);
      const lo = this.lo[i] ?? -1,
        hi = this.hi[i] ?? 1;
      // (the throttle's centre is its middle; a stick's its rest)
      const mid = s === "throttle" ? (lo + hi) / 2 : (this.rest[i] ?? 0);
      this.sticks[s] = { axis: i, lo, mid, hi, invert: m.by < 0 };
      this.why = `${s}: CH${i + 1}${m.by < 0 ? " (reversed)" : ""}`;
      this.seen = { fn: s, axis: i, reversed: m.by < 0 };
    } else if (s === "arm" || s === "turtle") {
      const m = this.moved()!;
      this.taken.add(m.axis);
      const high = m.by > 0;
      this.aux.push({ fn: s, axis: m.axis, lo: high ? 1700 : 900, hi: high ? 2100 : 1300 });
      this.why = `${s}: AUX CH${m.axis + 1} ${high ? "high" : "low"}`;
      this.seen = { fn: s, axis: m.axis, high };
    } else if (s === "mode") {
      const axis = this.modeAxis;
      const ps = [...this.positions].sort((a, b) => a - b);
      this.taken.add(axis);
      // (between two positions seen: the edges of their ranges; the lowest Angle, a middle one Horizon, the highest Acro)
      const edge = (a: number, b: number) => Math.round((a + b) / 2);
      this.aux.push({ fn: "angle", axis, lo: 900, hi: edge(ps[0]!, ps[1]!) });
      if (ps.length >= 3) this.aux.push({ fn: "horizon", axis, lo: edge(ps[0]!, ps[1]!), hi: edge(ps[1]!, ps[2]!) });
      this.why = `mode: AUX CH${axis + 1}, ${ps.length} positions`;
      this.seen = { fn: s, axis, positions: ps.length };
    }
    if (s === "rest") {
      this.why = tf("{0} channels at rest", this.rest.length);
      this.seen = { fn: s, channels: this.rest.length };
    }
    if (s === "sweep") {
      this.why = tf("the ends learnt");
      this.seen = { fn: s };
    }
    this.step = CAL_STEPS[CAL_STEPS.indexOf(s) + 1]!;
    return true;
  }

  /** An optional step skipped. */
  skip(): boolean {
    if (!CAL_OPTIONAL.has(this.step)) return false;
    this.seen = null;
    this.step = CAL_STEPS[CAL_STEPS.indexOf(this.step) + 1]!;
    return true;
  }

  /** The profile made, once done (else null). */
  profile(): RadioProfile | null {
    const k = this.sticks;
    if (this.step !== "done" || !k.roll || !k.pitch || !k.yaw || !k.throttle) return null;
    return {
      model: this.model,
      name: this.name,
      sticks: { roll: k.roll, pitch: k.pitch, yaw: k.yaw, throttle: k.throttle },
      aux: this.aux,
      calibrated: true,
    };
  }
}
