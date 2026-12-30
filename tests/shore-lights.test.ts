// The shore's lights on the sea by night (src/world/shore-lights/lights.ts, Sam 29 Dec 2026): when they are mirrored, the compass their ring of
// directions is read on, the ring's levels, what a ship's lamps are worth. The shader's own figures (shaders/shore-lights.wgsl) held to these.
// The image is the e2e near-life's (its night: the town on the water, then off).
import { describe, expect, test } from "bun:test";
import shader from "../src/shaders/shore-lights.wgsl" with { type: "text" };
import {
  compass,
  RING_BINS,
  RING_LEVELS,
  RING_SIZE,
  ringLevelAt,
  shipLampCd,
  shipLampsOf,
  shoreShare,
} from "../src/world/shore-lights/lights";

type V3 = [number, number, number];
const code = shader as unknown as string;
const constant = (name: string) => Number(new RegExp(`const ${name}: \\w+ = ([\\d.]+)`).exec(code)![1]);

describe("the shore's lights on the sea", () => {
  test("mirrored by night, not by day, not under the water, no longer from high up", () => {
    expect(shoreShare(20, 4)).toBe(0);
    expect(shoreShare(-0.5, 4)).toBe(0);
    expect(shoreShare(-8, 4)).toBe(1);
    expect(shoreShare(-3.5, 4)).toBeGreaterThan(0.2);
    expect(shoreShare(-3.5, 4)).toBeLessThan(0.8);
    expect(shoreShare(-20, 0.3)).toBe(0);
    expect(shoreShare(-20, 100)).toBe(1);
    expect(shoreShare(-20, 1000)).toBe(0);
  });

  test("the compass: north and east level, square to one another and to the up, whatever way the camera's axes lie", () => {
    const lat = 43.0669,
      lon = 6.1262,
      la = (lat * Math.PI) / 180,
      lo = (lon * Math.PI) / 180;
    // (axes turned any way: a rotation about a slanted line)
    const turned = (v: V3): V3 => {
      const [x, y, z] = v,
        c = Math.cos(0.7),
        s = Math.sin(0.7),
        a: V3 = [x * c - y * s, x * s + y * c, z];
      return [a[0], a[1] * Math.cos(1.1) - a[2] * Math.sin(1.1), a[1] * Math.sin(1.1) + a[2] * Math.cos(1.1)];
    };
    const up = turned([Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]);
    const { north, east } = compass(lat, lon, up, turned);
    const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    for (const [a, b] of [
      [north, up],
      [east, up],
      [north, east],
    ] as const)
      expect(Math.abs(dot(a, b))).toBeLessThan(1e-12);
    // (towards the pole; the east ahead of it in the Earth's turn: north × up = east, seen from without)
    expect(dot(north, turned([0, 0, 1]))).toBeGreaterThan(0.7);
    const cross: V3 = [north[1] * up[2] - north[2] * up[1], north[2] * up[0] - north[0] * up[2], north[0] * up[1] - north[1] * up[0]];
    expect(dot(cross, east)).toBeCloseTo(1, 9);
  });

  test("the ring's levels lie one after the other, two depths each, none over another", () => {
    expect(ringLevelAt(0)).toBe(0);
    for (let l = 1; l < RING_LEVELS; l++) expect(ringLevelAt(l)).toBe(ringLevelAt(l - 1) + 2 * (RING_BINS >> (l - 1)));
    expect(RING_SIZE).toBe(ringLevelAt(RING_LEVELS - 1) + 2 * (RING_BINS >> (RING_LEVELS - 1)));
  });

  test("the shader has the same ring", () => {
    expect(constant("BINS")).toBe(RING_BINS);
    expect(constant("LEVELS")).toBe(RING_LEVELS);
    expect(code).toContain("fn levelAt(l: u32) -> u32 { return 2u * (2u * BINS - ((2u * BINS) >> l)); }");
    for (let l = 1; l < RING_LEVELS; l++) expect(code).toContain(`fn half${l}(`);
    // (the farthest light it keeps a distance for: past the reach of the depths it reads)
    expect(10 * Math.exp(constant("FARTHEST"))).toBeGreaterThan(constant("SKY"));
  });

  // (a wall just lit is worth less than one count: its weight fell to 0 and its distance did not, the bin's mean lay nineteen times past the
  // farthest, its light undefined — a black column on the sea before Nice, 30 Dec 2026)
  test("a bin's mean lies among its pixels, however faint they are", () => {
    const [weight, far] = [constant("WEIGHT"), constant("FARTHEST")];
    const mean = (w: (lum: number) => number, lum: number, n: number, away: number) => {
      const t = Math.log(away / 10) / far;
      const [c3, c5] = [n * Math.floor(w(lum)), n * Math.floor(w(lum) * t * 1023)];
      return c5 / Math.max(c3, 1) / 1023 / t;
    };
    expect(code).toContain("let w = max(ceil(dot(l, vec3f(0.2126, 0.7152, 0.0722)) * WEIGHT), 1.0);");
    const now = (lum: number) => Math.max(Math.ceil(lum * weight), 1);
    for (const lum of [0.001, 0.05, 0.12, 0.13, 0.9, 40])
      for (const n of [1, 30, 400]) {
        expect(mean(now, lum, n, 800)).toBeLessThanOrEqual(1);
        expect(mean(now, lum, n, 800)).toBeGreaterThan(0.99);
      }
    // (the weight as it was: seen)
    expect(mean((lum) => lum * weight, 0.12, 400, 800)).toBeGreaterThan(100);
  });

  test("the lamps of what floats, as the overlay names it: a ship's, a carrier's, not a plane's nor an unlit one", () => {
    const lamp = (z: number, size = 2, on = true) => ({ at: [0, 5, z], colour: "rgba(255, 50, 40, 1)", on, size });
    const got = shipLampsOf([
      { id: "ais:211000003", lights: [lamp(300), lamp(310, 1.8), lamp(320, 2, false)] },
      { id: "cv:ford", lights: [lamp(100)] },
      { id: "3b77f1", lights: [lamp(50)] },
    ]);
    // (the nearest carrier's before the ship's)
    expect(got.map((l) => [l.at[2]!, l.cd])).toEqual([
      [100, 94],
      [300, 94],
      [310, 12],
    ]);
    const [r, g, b] = got[0]!.rgb;
    expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeCloseTo(1, 9);
    expect(r).toBeGreaterThan(5 * g);
    expect(shipLampsOf([{ id: "ais:1", lights: Array.from({ length: 200 }, (_, k) => lamp(100 + k)) }]).length).toBe(64);
  });

  // (the names their makers give them: a prefix changed there and the sea lost every lamp, 29 Dec 2026)
  test("the makers' own names", async () => {
    const read = (f: string) => Bun.file(new URL(`../src/controller/${f}`, import.meta.url)).text();
    expect(await read("seatraffic.ts")).toContain("out.push({ id: `ais:");
    expect(await read("carriers.ts")).toContain("out.push({ id: `cv:");
  });

  test("a ship's lamps: the masthead's the strongest, a boat's the least", () => {
    expect(shipLampCd(2)).toBe(94);
    expect(shipLampCd(1.8)).toBe(12);
    expect(shipLampCd(1.2)).toBeLessThan(shipLampCd(1.5));
  });
});
