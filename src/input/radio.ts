// An FPV radio as the game reads it (PLAN-DRONE-SIM-AAA DS3, §8): an EdgeTX (or OpenTX) transmitter plugged in by USB is a joystick —
// its channels CH1…CH8 its axes, in the order the radio's model sets (AETR by default: aileron, elevator, throttle, rudder), the
// stick mode (1–4) set on the radio itself: its channels are the sticks' functions already. Pure: a device's snapshot in, the drone's
// sticks and Betaflight's switches out.
//
//   - Its sticks calibrated as Betaflight's rcData are: each channel's low, centre and high learnt (the calibration wizard — ui/
//     pads-screen.ts), mapped to −1…1 (the throttle 0…1 from its low end); no dead zone, no curve: Betaflight's rates and its own
//     deadband shape them (drone/fc/rc.ts).
//   - Its switches as Betaflight's modes: a mode active while its AUX channel is within a range in µs (Betaflight's « Modes » tab,
//     900…2100 in steps of 25) — the channel's −1…1 read as 1000…2000 µs, as EdgeTX's ±100 % gives.
//   - Known by its USB ids (EdgeTX's joystick: 1209:4f54) or its name; any other device is not a radio.

import { calibrated, type DeviceSnapshot } from "./axes";
import type { Switches } from "../drone/fc/arming";

export type StickFn = "roll" | "pitch" | "yaw" | "throttle";
export const STICK_FNS: StickFn[] = ["roll", "pitch", "yaw", "throttle"];
/** the switches a radio's AUX channels set (Betaflight's boxes the drone flies) */
export type AuxFn = "arm" | "angle" | "horizon" | "turtle";
export const AUX_FNS: AuxFn[] = ["arm", "angle", "horizon", "turtle"];

/** A stick's channel: its axis and its learnt travel (raw −1…1: low end, centre, high end), reversed or not. */
export interface ChannelCal {
  axis: number;
  lo: number;
  mid: number;
  hi: number;
  invert: boolean;
}

/** A switch's range: its function active while the channel reads within [lo, hi] µs (Betaflight's mode range). */
export interface AuxRange {
  fn: AuxFn;
  axis: number;
  lo: number;
  hi: number;
}

export interface RadioProfile {
  /** the device's model key (input/axes.ts deviceModel) */
  model: string;
  name: string;
  sticks: Record<StickFn, ChannelCal>;
  aux: AuxRange[];
  /** calibrated by the player (else the known one, as it comes) */
  calibrated: boolean;
}

/** EdgeTX's USB joystick (and OpenTX's): the pid.codes vendor 1209, product 4f54. */
export const EDGETX_IDS = ["1209:4f54"];
/** the names that say a radio when the ids are not given (Safari gives the name only) */
const RADIO_NAME = /edgetx|opentx|radiomaster|jumper|tbs tango|tbs mambo|frsky|taranis|boxer|zorro|pocket|tx16|tx12|t-lite|t-pro/i;

/** The device is a radio (its ids, else its name). */
export const isRadio = (d: Pick<DeviceSnapshot, "model" | "name">) => EDGETX_IDS.includes(d.model) || RADIO_NAME.test(d.name);

/** the µs a raw channel −1…1 reads as (EdgeTX's ±100 %: 1000…2000) */
export const toUs = (raw: number) => 1500 + 500 * raw;

const cal = (axis: number): ChannelCal => ({ axis, lo: -1, mid: 0, hi: 1, invert: false });

/**
 * A radio's profile as it comes, before any calibration: AETR on CH1–CH4 (EdgeTX's default order), full travel; AUX1 (CH5) high
 * arms (Betaflight's default arm range, 1700…2100); AUX2 (CH6) a three-position switch — low Angle, middle Horizon, high Acro (no
 * box) —; AUX3 (CH7) high the turtle.
 */
export function radioPreset(d: Pick<DeviceSnapshot, "model" | "name">): RadioProfile {
  return {
    model: d.model,
    name: d.name,
    sticks: { roll: cal(0), pitch: cal(1), throttle: cal(2), yaw: cal(3) },
    aux: [
      { fn: "arm", axis: 4, lo: 1700, hi: 2100 },
      { fn: "angle", axis: 5, lo: 900, hi: 1300 },
      { fn: "horizon", axis: 5, lo: 1300, hi: 1700 },
      { fn: "turtle", axis: 6, lo: 1700, hi: 2100 },
    ],
    calibrated: false,
  };
}

const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);

/** A centred stick −1…1 from its channel: each side of its learnt centre stretched to its end (a stick off centre at rest reads 0). */
export function stickValue(raw: number, c: ChannelCal): number {
  const x = raw >= c.mid ? (raw - c.mid) / Math.max(c.hi - c.mid, 1e-6) : (raw - c.mid) / Math.max(c.mid - c.lo, 1e-6);
  // (no −0: a reversed stick at its centre reads 0)
  return clamp(c.invert ? -x : x, -1, 1) || 0;
}

/** The throttle 0…1 from its channel: its low end 0, its high end 1. */
export function throttleValue(raw: number, c: ChannelCal): number {
  const x = (calibrated(raw, { dead: 0, curve: 0, invert: false, min: c.lo, max: c.hi }) + 1) / 2;
  return clamp(c.invert ? 1 - x : x, 0, 1);
}

/** What the radio commands this frame: the sticks (roll right +, pitch forward +, yaw right +; the throttle 0…1) and the switches
 *  its AUX ranges set (only those bound: the others are the keys'). */
export interface RadioRead {
  roll: number;
  pitch: number;
  yaw: number;
  throttle: number;
  switches: Partial<Pick<Switches, "arm" | "angle" | "horizon" | "crashflip">>;
}

/** The radio read through its profile. */
export function readRadio(d: DeviceSnapshot, p: RadioProfile): RadioRead {
  const a = (i: number) => d.axes[i] ?? 0;
  const s = p.sticks;
  const switches: RadioRead["switches"] = {};
  for (const r of p.aux) {
    const us = toUs(a(r.axis));
    const on = us >= r.lo && us < r.hi;
    const k = r.fn === "turtle" ? "crashflip" : r.fn;
    // (two ranges for one box — Betaflight ORs them)
    switches[k] = (switches[k] ?? false) || on;
  }
  return {
    roll: stickValue(a(s.roll.axis), s.roll),
    pitch: stickValue(a(s.pitch.axis), s.pitch),
    yaw: stickValue(a(s.yaw.axis), s.yaw),
    throttle: throttleValue(a(s.throttle.axis), s.throttle),
    switches,
  };
}

/** A line of the radio's table (the controllers' screen): a function, its channel, its reading in µs; a switch's range, on or not. */
export interface RadioChannel {
  fn: StickFn | AuxFn;
  axis: number;
  us: number;
  range?: [number, number];
  on?: boolean;
  invert?: boolean;
}

/** The radio's functions as its profile binds them, each read now: the sticks (AETR's order), then each switch range. */
export function radioChannels(d: DeviceSnapshot, p: RadioProfile): RadioChannel[] {
  const us = (i: number) => Math.round(toUs(d.axes[i] ?? 0));
  const sticks = (["roll", "pitch", "throttle", "yaw"] as const).map((fn) => ({
    fn,
    axis: p.sticks[fn].axis,
    us: us(p.sticks[fn].axis),
    invert: p.sticks[fn].invert,
  }));
  const aux = p.aux.map((r) => {
    const v = us(r.axis);
    return { fn: r.fn, axis: r.axis, us: v, range: [r.lo, r.hi] as [number, number], on: v >= r.lo && v < r.hi };
  });
  return [...sticks, ...aux];
}
