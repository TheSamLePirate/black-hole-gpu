import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { HeliDuData } from "../src/heli/du/data";
import { firstLimit } from "../src/heli/du/data";
import { axes, clock, drawFnd } from "../src/heli/du/fnd";
import { drawGtn } from "../src/heli/du/gtn";
import { drawKeys, HeliDu, lit, shown } from "../src/heli/du";
import { drawMapPage, lowAhead, nearFields } from "../src/heli/du/map";
import { freshPages } from "../src/heli/du/pages";
import { N } from "../src/heli/du/relief";
import { drawStby } from "../src/heli/du/stby";
import { drawVms, messages } from "../src/heli/du/vms";
import { freshSystems, lampsOf, setSwitch } from "../src/heli/systems";

// The H145's displays drawn (docs/PLAN-NAVETTE-HELICOPTERES.md, H4), every page in every state of its flight, on a canvas that only remembers:
// no figure « NaN » or « undefined » written, nothing drawn at a place that is no number, the state's own words there. Its positive witness: a
// figure broken on purpose is seen.
const G = globalThis as Record<string, unknown>;
const saved = [G.OffscreenCanvas, G.ImageData];
let words: string[] = [];
let bad: string[] = [];
const canvas = () =>
  new Proxy({} as Record<string, unknown>, {
    get: (own, k: string) => {
      if (k in own) return own[k];
      if (k === "measureText") return (s: string) => ({ width: s.length * 10 });
      if (k === "createImageData") return (w: number, h: number) => ({ data: new Uint8ClampedArray(4 * w * h) });
      return (...a: unknown[]) => {
        if (k === "fillText") words.push(String(a[0]));
        for (const v of a) if (typeof v === "number" && !Number.isFinite(v)) bad.push(`${k}(${a.join(", ")})`);
      };
    },
    set: (own, k: string, v) => {
      if (typeof v === "number" && !Number.isFinite(v)) bad.push(`${k} = ${v}`);
      own[k] = v;
      return true;
    },
  });
beforeAll(() => {
  G.OffscreenCanvas = class {
    constructor(
      public width: number,
      public height: number,
    ) {}
    getContext() {
      return canvas();
    }
  };
});
afterAll(() => {
  [G.OffscreenCanvas, G.ImageData] = saved;
});

const route = [
  { name: "PPOS", lat: 45, lon: 6, field: false },
  { name: "CHAMONIX", lat: 45.1, lon: 6.1, field: false },
];
const base = (o: Partial<HeliDuData> = {}): HeliDuData => {
  const sys = o.sys ?? freshSystems();
  return {
    ...{ t: 10, date: new Date("2026-06-21T12:00:00Z"), power: [true, true], bus: [true, true], pages: freshPages(), sys },
    lamps: lampsOf(sys, { engines: [true, true], nr: 1, onGround: false, held: true }),
    ...{
      pitch: 3,
      roll: -12,
      heading: 152,
      track: 160,
      slip: 1,
      ias: 82,
      gs: 93,
      ahead: 93,
      right: 2,
      alt: 8350,
      vs: -300,
      ra: 640,
      baro: 1013,
    },
    ...{
      wind: { from: 240, kt: 14 },
      nr: 100,
      torque: [50, 51],
      fli: [6, 6.1],
      engines: [true, true],
      fuel: 350,
      mass: 2700,
      oat: -2,
      vne: 150,
    },
    ...{
      mode: "gtc",
      holds: { place: false, height: true, heading: false },
      ap: null,
      go: null,
      onGround: false,
      doors: [0, 0, 0, 0, 0, 0],
    },
    ...{ lat: 45, lon: 6, units: "aero" },
    nd: {
      ...{ route, active: 1, dist: 7.3, brg: 35, ete: 300, nav: false, pseudo: [], aids: [], taxi: null, appr: null },
      fields: [
        { icao: "LFLB", lat: 45.05, lon: 6.02, major: true, rwys: [[45.05, 6.02, 45.06, 6.03]] },
        { icao: "LFLJ", lat: 45.01, lon: 6, major: false, rwys: [] },
      ],
      traffic: [{ e: 2, n: 1, dz: -400, vs: 0, level: "TA" }],
    },
    relief: { lat: 45, lon: 6, half: 13.6, h: new Float32Array(N * N).fill(900), rows: N, gen: 1 },
    ...o,
  } as HeliDuData;
};
const drawn = (d: HeliDuData) => {
  words = [];
  bad = [];
  const x = canvas() as never;
  drawFnd(x, d);
  drawVms(x, d);
  for (const mid of [false, true]) for (const north of [false, true]) drawMapPage(x, d, { ...d.pages.mfd[2], north }, mid);
  drawStby(x, d);
  for (const page of ["MAP", "PLAN", "COM"] as const) {
    d.pages.gtn[0].page = page;
    drawGtn(x, d, 0);
  }
  for (const m of d.pages.mfd) drawKeys(x, m);
  return { words: [...words], bad: [...bad, ...words.filter((w) => /NaN|undefined|Infinity|null/.test(w))] };
};
const off = (() => {
  const S = freshSystems();
  for (const k of ["battery", "generator1", "transferAft", "transferFwd"] as const) setSwitch(S, k, 0);
  setSwitch(S, "elt", 1);
  S.volts.gen = [0, 28];
  S.supply = [10, 43];
  S.fire[0] = true;
  return S;
})();
const STATES: Record<string, Partial<HeliDuData>> = {
  cruise: {},
  hover: { gs: 0.3, ahead: 0.2, right: -0.1, ias: 0, holds: { place: true, height: true, heading: true }, ra: 40, wind: null, vs: 0 },
  "on the ground": { onGround: true, ra: 0, gs: 0, alt: -20, nd: null, relief: null },
  "flying itself": { go: { name: "HOSPITAL", land: true, phase: "cruise", dist: 5400 }, mode: "gtc" },
  "upper modes": { ap: { hdg: 359.7, ias: 110, alt: 9000, vs: null, crht: null } },
  "one engine": { engines: [false, true], torque: [0, 130], fli: [0, 10.4], sys: off, oat: -12 },
  "both out": { engines: [false, false], torque: [0, 0], nr: 82, mode: "off", vs: -2400, fli: [0, 0] },
  "no plan, no relief": { relief: null, nd: { ...base().nd!, route: [], active: -1, fields: [], traffic: [] } },
  "upside down": { roll: 179, pitch: -70, heading: 0, track: 0 },
};

describe("every page, every state", () => {
  for (const [name, o] of Object.entries(STATES))
    test(name, () => {
      const r = drawn(base(o));
      expect(r.bad).toEqual([]);
      expect(r.words.length).toBeGreaterThan(150);
    });
  test("the witness: a figure broken is seen", () => {
    expect(drawn(base({ roll: Number.NaN })).bad.length).toBeGreaterThan(0);
    expect(drawn(base({ fuel: Number.NaN })).bad.length).toBeGreaterThan(0);
  });
});

test("the control system's three axes: what holds each, in its colour", () => {
  const say = (o: Partial<HeliDuData>) => axes(base(o)).map((a) => a[0]);
  expect(say({})).toEqual(["GTC.H", "GTC", "GTC"]);
  expect(say(STATES.hover!)).toEqual(["GTC.H", "GTC.H", "GTC.H"]);
  expect(say(STATES["upper modes"]!)).toEqual(["ALT 9000", "HDG 360", "IAS 110"]);
  expect(say({ ap: { hdg: null, ias: null, alt: null, vs: -500, crht: null } })[0]).toBe("V/S -500");
  expect(say({ ap: { hdg: null, ias: null, alt: null, vs: null, crht: 60 } })[0]).toBe("CR.HT 60");
  expect(say(STATES["flying itself"]!)).toEqual(["ALT", "NAV", "IAS"]);
  expect(say({ go: { name: "X", land: true, phase: "down", dist: 1 } })).toEqual(["V.LD", "LAND", "LAND"]);
  expect(say({ mode: "att", holds: { place: false, height: false, heading: false } })).toEqual(["", "ATT", "ATT"]);
});
test("what is wrong, the worst first", () => {
  expect(messages(base())).toEqual([]);
  const M = messages(base(STATES["one engine"])).map((m) => m[0]);
  expect(M.slice(0, 3)).toEqual(["ENG 1 FIRE", "FUEL 1 LOW", "ENG 1 FAIL"]);
  for (const w of ["GEN 1 DISCON", "BAT DISCON", "FUEL XFER OFF", "ELT ON"]) expect(M).toContain(w);
  expect(messages(base(STATES["both out"])).map((m) => m[0])).toEqual(["ROTOR RPM LOW", "ENG 1 FAIL", "ENG 2 FAIL", "AP OFF"]);
});
test("the first limit is the nearest: ten at it", () => {
  expect(firstLimit(0.5, 500, 70)).toBeCloseTo(5.4, 1);
  expect(firstLimit(1, 300, 60)).toBe(10);
  expect(firstLimit(0.1, 925, 60)).toBe(10);
  expect(firstLimit(0, 20, 0)).toBeLessThan(1);
});
test("the ground within a minute ahead over the craft: said; under it, slow, or behind: not", () => {
  const R = base().relief!;
  const wall = { ...R, h: R.h.map((_, k) => (Math.floor(k / N) < N / 2 ? 4000 : 100)) };
  expect(lowAhead(base({ relief: wall, heading: 0, track: 0 }))).toBe(true);
  expect(lowAhead(base({ relief: wall, track: 180 }))).toBe(false);
  expect(lowAhead(base({ relief: wall, track: 0, gs: 20 }))).toBe(false);
  expect(lowAhead(base({ track: 0 }))).toBe(false);
  expect(nearFields(base(), 5).map((f) => f.f.icao)).toEqual(["LFLJ", "LFLB"]);
  expect([clock(3660), clock(1e9)]).toEqual(["01:01", "--:--"]);
});
test("each display's power; the copilot's by the console's selector; at most three drawn a frame", async () => {
  const d = base();
  const on = (o: Partial<HeliDuData>) => ["MFD0", "MFD1", "MFD2", "STBY", "GTN0", "GTN1"].map((n) => lit({ ...d, ...o }, n));
  expect(on({})).toEqual([true, true, true, true, true, true]);
  expect(on({ power: [false, true] })).toEqual([false, true, true, true, false, true]);
  expect(on({ power: [false, false], bus: [false, false] })).toEqual([false, false, false, true, false, false]);
  setSwitch(d.sys, "copilotDisplay", 1);
  expect(shown(d, 2).page).toBe("FND");
  expect(shown(d, 0).page).toBe("FND");
  setSwitch(d.sys, "copilotDisplay", 3);
  expect(shown(d, 2).page).toBe("VMS");
  setSwitch(d.sys, "copilotDisplay", 2);
  expect(on({})[2]).toBe(false);
  const cells = Object.fromEntries(
    ["MFD0", "MFD1", "MFD2", "STBY", "GTN0", "GTN1"].map((n, k) => [n, [k / 8, 0, 0.1, 0.25] as [number, number, number, number]]),
  );
  const U = new HeliDu(cells, 4096);
  await Promise.resolve();
  expect(U.frame(1, d).length).toBe(3);
  U.frame(1.01, d);
  expect(U.drawn.length).toBe(3);
});
