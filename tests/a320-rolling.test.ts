// The A320's wheels under its levers at idle (Sam, 29 Dec 2026), the autobrake armed or not, on the real controller: taxiing, both alike; a roll
// out, the autobrake's own deceleration down to the stop, no jolt as 40 kt go by; the take-off, no brake; rejected in MAX, its full braking.
import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { ourGroundPose } from "../src/game/place";
import { setGroundRelief } from "../src/system/our-surface";
import { flight, resetFlights } from "./helpers/flight";

setDefaultTimeout(120_000);
afterEach(() => (setGroundRelief("earth", null), resetFlights()));

const DT = 1 / 30;
/** at rest on Edwards's lake bed, no wind; then rolling at `v` [m/s] under its engines, the autobrake at `ab` */
function rolling(v: number, ab: number, spoilers = false) {
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", 34.905, -117.884, 0);
  const { c, fly } = flight({ ...g, landed: g.landed }, false, "a320");
  c.s.wind = 0;
  c.onJetStart = () => {};
  fly(1);
  const gs = () => Math.abs(c.geoNow()!.gs);
  c.a320!.autobrake = ab;
  if (spoilers) c.a320Splr = "armed";
  c.pilot.throttle = v > 20 ? 1 : 0.35;
  let braked = 0;
  for (let t = 0; t < 90 && gs() < v; t += DT) {
    fly(DT);
    braked = Math.max(braked, c.a320!.brake);
  }
  expect(gs()).toBeGreaterThan(0.95 * v);
  /** the levers to idle: its speeds, a sample each 0.2 s, until it stands (or `max` seconds) */
  const idle = (max: number) => {
    c.pilot.throttle = 0;
    const V = [gs()];
    for (let t = 0; t < max && V.at(-1)! > 0.3; t += 0.2) fly(0.2), V.push(gs());
    return V;
  };
  return { c, fly, gs, idle, braked };
}
/** the greatest change of deceleration from one half second to the next [m/s²] while faster than `over` */
function jolt(V: number[], over: number) {
  const a = V.slice(2).map((x, k) => (V[k]! - x) / 0.4);
  let j = 0;
  for (let k = 3; k < a.length; k++) if (V[k]! > over) j = Math.max(j, Math.abs(a[k]! - a[k - 3]!));
  return j;
}

test("taxiing, the levers at idle: it stops as with the autobrake off", () => {
  const stop = [0, 1, 2, 3].map((ab) => rolling(8, ab).idle(20).length * 0.2);
  console.log(`  8 m/s to a stand: ${stop.map((x) => x.toFixed(1)).join(" · ")} s (off, LO, MED, MAX)`);
  for (const x of stop) expect(Math.abs(x - stop[0]!)).toBeLessThan(0.7);
  expect(stop[0]!).toBeLessThan(10);
});

test("a roll out in LO: its own 1.7 m/s² to the stop, no jolt as 40 kt go by", () => {
  const r = rolling(62, 1, true);
  const V = r.idle(90);
  const at = (v: number) => V.findIndex((x) => x < v) * 0.2;
  const mean = (55 - 5) / (at(5) - at(55));
  console.log(`  62 m/s: ${mean.toFixed(2)} m/s² from 55 to 5, the worst jolt ${jolt(V, 3).toFixed(2)} m/s²`);
  expect(mean).toBeWithin(1.45, 2);
  const near = V.filter((x) => x < 26 && x > 14);
  expect(jolt(near, 0)).toBeLessThan(0.6);
  expect(V.at(-1)!).toBeLessThan(0.5);
});

test("a roll out the autobrake never took (the spoilers not armed): free above 40 kt, then the idle levers' braking brought in", () => {
  const { c, fly, gs } = rolling(28, 1);
  c.pilot.throttle = 0;
  // (its engines run down, slowed by the pedals to just over 40 kt; then nobody brakes)
  fly(6);
  let pedals = 0.4;
  Object.defineProperty(c, "toeBrake", { get: () => pedals, set: () => {} });
  for (let t = 0; t < 40 && gs() > 21.2; t += DT) fly(DT);
  const free = c.a320!.idleBrakes;
  pedals = 0.15;
  for (let t = 0; t < 40 && gs() > 20.6; t += DT) fly(DT);
  pedals = 0;
  const V = [gs()];
  for (let t = 0; t < 12; t += 0.2) fly(0.2), V.push(gs());
  const d = (k: number) => (V[k]! - V[k + 1]!) / 0.2;
  console.log(`  under 40 kt: ${[0, 2, 4, 6, 8, 10].map((k) => d(k).toFixed(1)).join(" · ")} m/s²`);
  expect([free, c.a320!.abActive]).toEqual([0, false]);
  // (no step: each fifth of a second at most a quarter of the way)
  for (let k = 1; k < 10; k++) expect(d(k) - d(k - 1)).toBeLessThan(1.2);
  expect(d(10)).toBeGreaterThan(d(0) + 1.5);
  expect(V.at(-1)!).toBeLessThan(0.5);
});

test("the take-off: no brake with the levers up; rejected at 62 m/s in MAX, it brakes harder than MED", () => {
  const decel = (ab: number) => {
    const r = rolling(62, ab, true);
    expect(r.braked).toBe(0);
    const V = r.idle(60);
    expect(V.at(-1)!).toBeLessThan(0.5);
    return 40 / ((V.findIndex((x) => x < 10) - V.findIndex((x) => x < 50)) * 0.2);
  };
  const [med, max] = [decel(2), decel(3)];
  console.log(`  rejected: MED ${med.toFixed(1)}, MAX ${max.toFixed(1)} m/s²`);
  expect(med).toBeWithin(2.6, 3.4);
  expect(max).toBeGreaterThan(med + 0.5);
});
