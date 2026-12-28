// PLAN-DRONE-SIM-AAA DS11: the drone at the crew — its `drone` block of the instruments (what its pilot's OSD shows: armed or why
// not, its mode in Betaflight's words, its pack, its height and speed, its time armed, its props, its way home, its race), read
// bounded; built from the flown drone in the crew's snapshot, none for another craft; drawn as a card of the systems' view.
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { armingWhy, cellColour, drawDrone } from "../src/crew/draw/drone";
import { C, Pen } from "../src/crew/draw/kit";
import { droneApi } from "../src/drone/api";
import { ARMING_DISABLED, ARMING_DISABLED_NAMES } from "../src/drone/fc/arming";
import { ourGroundPose } from "../src/game/place";
import { type InstrumentDrone, readInstruments } from "../src/net/instruments";
import { setGroundRelief } from "../src/system/our-surface";
import { crewSnapshot, droneInstrument } from "../src/ui/crew-feed";
import type { DroneOsdState } from "../src/ui/drone-osd";
import { unitsFor } from "../src/ui/unitsys";
import { flight, resetFlights } from "./helpers/flight";

const mem = new Map<string, string>();
const realLs = (globalThis as { localStorage?: unknown }).localStorage;
beforeAll(() => {
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  };
});
afterEach(() => {
  resetFlights();
  mem.clear();
});
afterAll(() => {
  setGroundRelief("earth", null);
  (globalThis as { localStorage?: unknown }).localStorage = realLs;
});

const M = unitsFor({ units: "metric" } as never);

const osd = (o: Partial<DroneOsdState> = {}): DroneOsdState => ({
  armed: false,
  angle: true,
  horizon: false,
  airmode: false,
  crashFlip: false,
  reasons: ["BOOTGRACE", "THROTTLE", "ANGLE", "CLI", "MSP"],
  voltage: 16.4,
  cells: 4,
  usedMah: 12,
  throttle: 0,
  heightM: 0.02,
  groundMs: 0,
  armedS: 0,
  rollDeg: 0,
  pitchDeg: 0,
  ...o,
});

const block = (o: Partial<InstrumentDrone> = {}): InstrumentDrone => ({ ...droneInstrument(osd(), "fpv5-freestyle"), ...o });

const snap = (drone: unknown) => readInstruments({ v: 1, t: 1, metrics: {}, route: [], ahead: [], drone });

/** a canvas that keeps the words written and the colours filled (nothing drawn) */
function recorder() {
  const words: { s: string; col: string; y: number }[] = [];
  const fills: string[] = [];
  const arcs: number[][] = [];
  const bars: number[][] = [];
  let col = "";
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(t, k) {
      if (k === "fillText") return (s: string, _x: number, y: number) => words.push({ s, col, y });
      if (k === "measureText") return (s: string) => ({ width: s.length * 6 });
      if (k === "fill") return () => fills.push(col);
      if (k === "arc") return (...a: number[]) => arcs.push(a);
      if (k === "roundRect") return (...a: number[]) => bars.push(a);
      if (k in t) return t[k as string];
      return () => {};
    },
    set(t, k, v) {
      t[k as string] = v;
      if (k === "fillStyle") col = String(v);
      return true;
    },
  });
  return { pen: new Pen(ctx as unknown as CanvasRenderingContext2D), words, fills, arcs, bars };
}

/** the 5″ taken from the F-35's seat at Edwards (a flat ground: 702 m), its boot grace waited out */
function taken() {
  setGroundRelief("earth", () => 702);
  const g = ourGroundPose("earth", 34.905, -117.884, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.s.wind = 0;
  run.c.onJetStart = () => {};
  run.fly(0.2);
  const d = droneApi(run.c);
  d.fly();
  run.fly(5.5);
  return { run, d };
}

describe("the drone at the crew (DS11)", () => {
  test("its block from the OSD: Betaflight's words, why not armed, its pack, its props, its race", () => {
    const b = droneInstrument(osd(), "fpv5-freestyle");
    expect(b).toMatchObject({ airframe: "fpv5-freestyle", armed: false, mode: "ANGL", voltage: 16.4, cells: 4, pct: null, homeM: null });
    // (why not: the first four flags; armed, none)
    expect(b.why).toEqual(["BOOTGRACE", "THROTTLE", "ANGLE", "CLI"]);
    expect(droneInstrument(osd({ armed: true }), "x").why).toEqual([]);
    expect(b.props).toEqual([1, 1, 1, 1]);
    expect(b.race).toBeNull();
    expect(droneInstrument(osd({ angle: false, horizon: true }), "x").mode).toBe("HOR");
    expect(droneInstrument(osd({ angle: false }), "x").mode).toBe("ACRO");
    expect(droneInstrument(osd({ crashFlip: true }), "x").mode).toBe("TURTLE");
    const photo = droneInstrument(
      osd({ photo: { mode: "sport", climbMs: 0, gimbalDeg: -30, homeM: 120, batteryPct: 64 } as never, home: { distM: 118, relDeg: 0 } }),
      "photo-250",
    );
    expect(photo.mode).toBe("SPORT");
    expect(photo.pct).toBe(64);
    // (its GPS's way home first — Betaflight's —, else the photo drone's own)
    expect(photo.homeM).toBe(118);
    expect(
      droneInstrument(osd({ photo: { mode: "normal", climbMs: 0, gimbalDeg: 0, homeM: 120, batteryPct: 64 } as never }), "x").homeM,
    ).toBe(120);
    const raced = droneInstrument(
      osd({
        props: new Float64Array([1, 0.6, 0, 1]),
        race: { status: "run", lap: 2, laps: 3, clock: 12.345, best: 30, last: 31, delta: 1, gate: 4, gates: 6, demo: false },
      }),
      "x",
    );
    expect(raced.props).toEqual([1, 0.6, 0, 1]);
    expect(raced.race).toEqual({ status: "run", lap: 2, laps: 3, clock: 12.345, gate: 4, gates: 6 });
  });

  test("read bounded: numbers kept in their ranges, words capped, an older pilot's none, a broken one null", () => {
    const s = snap({
      ...block(),
      airframe: "a-very-long-airframe-name-beyond-any",
      mode: "AVERYLONGMODEWORD",
      why: ["A", "B", "C", "D", "E", "F"],
      voltage: 400,
      cells: 99,
      usedMah: -5,
      pct: 250,
      throttle: 7,
      groundMs: -3,
      armedS: Number.NaN,
      props: [2, -1, "x", 0.5, 1, 1, 1, 1, 1, 1],
      homeM: Number.POSITIVE_INFINITY,
      race: { status: "run", lap: 1e9, laps: 0, clock: -1, gate: 2.6, gates: 6 },
    })!;
    const d = s.drone!;
    expect(d.airframe.length).toBeLessThanOrEqual(24);
    expect(d.mode.length).toBeLessThanOrEqual(12);
    expect(d.why).toHaveLength(4);
    expect(d.voltage).toBe(60);
    expect(d.cells).toBe(12);
    expect(d.usedMah).toBe(0);
    expect(d.pct).toBe(100);
    expect(d.throttle).toBe(1);
    expect(d.groundMs).toBe(0);
    expect(d.armedS).toBe(0);
    expect(d.props).toEqual([1, 0, 1, 0.5, 1, 1, 1, 1]);
    expect(d.homeM).toBeNull();
    expect(d.race).toEqual({ status: "run", lap: 99, laps: 1, clock: 0, gate: 3, gates: 6 });
    // (a race in a state it cannot be in: none)
    expect(snap({ ...block(), race: { status: "flying", lap: 1 } })!.drone!.race).toBeNull();
    // (an older pilot: no block; a block without its numbers: null — nothing invented)
    expect(snap(undefined)!.drone).toBeUndefined();
    expect(snap({ armed: true })!.drone).toBeNull();
    expect(snap("drone")!.drone).toBeNull();
    // (a whole one read back as sent)
    expect(snap(JSON.parse(JSON.stringify(block({ armed: true, why: [] }))))!.drone).toEqual(block({ armed: true, why: [] }));
  });

  test("in the crew's snapshot: the flown drone's block, its OSD's; none for the jet", () => {
    const { run, d } = taken();
    const c = run.c;
    const s = readInstruments(JSON.parse(JSON.stringify(crewSnapshot(c, c.flightInfo(), null, c.time, false))))!;
    expect(s.drone).toEqual(droneInstrument(c.droneOsdState()!, c.droneRun!.flight.af.id));
    expect(s.drone!.armed).toBe(false);
    expect(s.drone!.mode).toBe("ANGL");
    expect(s.drone!.airframe).toBe("fpv5-freestyle");
    // (its race told: at the line)
    d.race("bourget");
    run.fly(0.2);
    const r = readInstruments(JSON.parse(JSON.stringify(crewSnapshot(c, c.flightInfo(), null, c.time, false))))!;
    expect(r.drone!.race).toMatchObject({ status: "wait", laps: 3, gates: 6 });
    // (the jet again: no drone block)
    run.c.droneLeave?.();
    c.switchVessel?.("f35");
    run.fly(0.2);
    const j = crewSnapshot(c, c.flightInfo(), null, c.time, false);
    expect("drone" in j).toBe(false);
  });

  test("its card: armed or why not, its mode, its pack coloured by its cells, its props, its race", () => {
    const R = recorder();
    drawDrone(R.pen, { x: 0, y: 0, w: 320, h: 190 }, block(), M);
    const said = R.words.map((w) => w.s);
    expect(said).toContain("DISARMED");
    expect(said).toContain("ANGL");
    // (in words, never the firmware's flag: « BOOT_GRACE_TIME » before 28 Dec 2026)
    expect(said.some((s) => s.startsWith("starting up"))).toBe(true);
    expect(said.some((s) => /BOOT|GRACE/.test(s))).toBe(false);
    for (const k of [...Object.keys(ARMING_DISABLED), ...Object.values(ARMING_DISABLED_NAMES)]) expect(armingWhy(k)).toMatch(/ /);
    expect(said.some((s) => /^16\.4 V · 4\.10 V\/4S$/.test(s))).toBe(true);
    expect(R.words.find((w) => w.s.includes("V/4S"))!.col).toBe(C.green);
    // (armed, low: amber; to land now: red; the props a dot each — green, amber, red)
    const A = recorder();
    drawDrone(
      A.pen,
      { x: 0, y: 0, w: 320, h: 400 },
      block({
        armed: true,
        why: [],
        voltage: 13.6,
        props: [1, 0.6, 0, 1],
        race: { status: "run", lap: 2, laps: 3, clock: 12.3, gate: 4, gates: 6 },
      }),
      M,
    );
    expect(A.words.map((w) => w.s)).toContain("ARMED");
    expect(A.words.find((w) => w.s.includes("V/4S"))!.col).toBe(C.amber);
    expect(A.words.some((w) => w.s === "lap 2/3 · gate 4/6 · 12.30 s")).toBe(true);
    expect(A.fills).toEqual(expect.arrayContaining([C.green, C.amber, C.red]));
    expect(cellColour(3.6)).toBe(C.green);
    expect(cellColour(3.49)).toBe(C.amber);
    expect(cellColour(3.29)).toBe(C.red);
    // (a short card: its rows past its height left out, nothing written below it)
    const S = recorder();
    drawDrone(S.pen, { x: 0, y: 0, w: 320, h: 60 }, block(), M);
    expect(S.words.length).toBeLessThan(R.words.length);
    for (const w of S.words) expect(w.y).toBeLessThanOrEqual(56);
    expect(S.arcs).toEqual([]);
    expect(S.bars).toEqual([]);
    expect(cellColour(3.3)).toBe(C.amber);
    expect(cellColour(3.5)).toBe(C.green);
  });

  test("its card's rows in order, each 18 px below the last; its props a dot each; its throttle a bar over its track", () => {
    const R = recorder();
    drawDrone(
      R.pen,
      { x: 0, y: 0, w: 320, h: 600 },
      block({
        armed: true,
        why: [],
        usedMah: 321,
        heightM: 12.34,
        groundMs: 7,
        armedS: 75,
        homeM: 250,
        throttle: 0.5,
        props: [1, 0.6, 0, 1],
      }),
      M,
    );
    const at = (s: string) => R.words.find((w) => w.s === s);
    expect(at("ARMED")!.y).toBe(18);
    expect(at("fpv5-freestyle")!.y).toBe(34);
    expect(at("fpv5-freestyle")!.col).toBe(C.dim);
    const rows = ["BATTERY", "DRAWN", "HEIGHT · SPEED", "ARMED FOR", "HOME", "PROPS"];
    rows.forEach((k, i) => expect(at(k)?.y).toBe(52 + 18 * i));
    for (const k of rows.slice(0, 5)) expect(at(k)!.col).toBe(C.dim);
    expect(at("321 mAh")!.y).toBe(70);
    expect(at("12.3 m · 7 m/s")).toBeTruthy();
    expect(at("1:15")).toBeTruthy();
    expect(at("250 m")).toBeTruthy();
    // (its props: four dots, 16 px apart, on the props' row; coloured green, amber, red, green)
    expect(R.arcs.length).toBe(4);
    expect(R.arcs.map((a) => a[0])).toEqual([252, 268, 284, 300]);
    for (const a of R.arcs) expect(a[1]).toBe(142 - 4);
    // (its throttle: the track full width 14 px under the props, the bar half of it, cyan)
    expect(R.bars).toEqual([
      [12, 156, 296, 6, 3],
      [12, 156, 148, 6, 3],
    ]);
    expect(R.fills.slice(-2)).toEqual(["#14242e", C.cyan]);
    // (the throttle at idle: the track alone)
    const I = recorder();
    drawDrone(I.pen, { x: 0, y: 0, w: 320, h: 600 }, block({ throttle: 0 }), M);
    expect(I.bars.length).toBe(1);
    expect(I.fills).not.toContain(C.cyan);
    // (home 1 km off and more: in km)
    const K = recorder();
    drawDrone(K.pen, { x: 0, y: 0, w: 320, h: 600 }, block({ homeM: 1000 }), M);
    expect(K.words.some((w) => w.s === "1.0 km")).toBe(true);
    const N = recorder();
    drawDrone(N.pen, { x: 0, y: 0, w: 320, h: 600 }, block({ homeM: null }), M);
    expect(N.words.some((w) => w.s === "HOME")).toBe(false);
    // (the airframe's word: kept whole when it just fits, cut when it does not — 6 px a letter here)
    const F = recorder();
    drawDrone(F.pen, { x: 0, y: 0, w: 14 * 6 + 24, h: 600 }, block({ armed: true, why: [] }), M);
    expect(F.words.some((w) => w.s === "fpv5-freestyle")).toBe(true);
    const G = recorder();
    drawDrone(G.pen, { x: 0, y: 0, w: 14 * 6 + 23, h: 600 }, block({ armed: true, why: [] }), M);
    expect(G.words.some((w) => w.s === "fpv5-freestyle")).toBe(false);
    expect(G.words.some((w) => w.s.endsWith("…"))).toBe(true);
  });
});
