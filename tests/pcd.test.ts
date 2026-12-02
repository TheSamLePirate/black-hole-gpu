// The F-35's panoramic display (src/f35/pcd.ts, docs/PLAN-PCD-AAA.md): its touches — the pages' arrows, the menu, a
// side shown as one portal, the keys — and its drawing in turn (one part a frame, each at its page's pace). The canvas
// is a stand-in (no OffscreenCanvas here): every drawing call accepted, nothing drawn.
import { afterAll, beforeAll, expect, test } from "bun:test";

// (another file's stand-in may be there already: ours set for these tests, theirs given back after)
const before = (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas;
afterAll(() => {
  (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = before;
});
beforeAll(() => {
  // (anything asked of it answers: a call returns it again — a gradient, a pattern, a text's measure 10 wide)
  const any: unknown = new Proxy(() => {}, {
    get: (_t, k) => (k === "width" ? 10 : k === "data" ? new Uint8ClampedArray(64 * 64 * 4) : k === Symbol.toPrimitive ? undefined : any),
    apply: () => any,
  });
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k) => (k in t ? t[k as string] : any),
    set: (t, k, v) => ((t[k as string] = v), true),
  });
  (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = class {
    constructor(
      public width: number,
      public height: number,
    ) {}
    getContext() {
      return ctx;
    }
  };
});

const D = Math.PI / 180;
const data = () =>
  ({
    time: new Date(0),
    lat: 34.9,
    lon: -117.9,
    alt: 3000,
    agl: 2300,
    heading: 40 * D,
    pitch: 0,
    bank: 0,
    track: 40 * D,
    tas: 200,
    gs: 200,
    vs: 0,
    mach: 0.6,
    g: 1,
    gPeak: 1,
    alpha: 0.05,
    wind: null,
    throttle: 0.7,
    spool: 0.7,
    ab: 0,
    thrust: 80000,
    flow: 1,
    fuel: 6000,
    fuelFull: 8000,
    mass: 20000,
    surfaces: null,
    gear: 0,
    flaps: 0,
    brake: 0,
    onGround: false,
    stovl: null,
    liftMax: 1,
    ap: { alt: null, hdg: null, spd: null },
    fields: [],
    route: null,
    bingo: null,
    alerts: [],
  }) as import("../src/f35/pcd").PcdData;

async function pcd() {
  const { Pcd } = await import("../src/f35/pcd");
  const { PCD_W, PCD_H } = await import("../src/f35/pcd-size");
  const p = new Pcd();
  // (a touch in px)
  const at = (x: number, y: number) => p.touch(x / PCD_W, y / PCD_H);
  return { p, at };
}

test("the title's arrows step through the pages; the title opens the menu, a page chosen in it", async () => {
  const { p, at } = await pcd();
  const f = p.portals()[1]!.frame;
  expect(p.pages[1]).toBe("FCR");
  expect(at(f.x + 84, f.y + 20)).toBe("SMS");
  expect(at(f.x + 28, f.y + 20)).toBe("FCR");
  expect(at(f.x + f.w / 2, f.y + 20)).toBe("MENU");
  expect(p.menu).toBe(1);
  // (the menu's third row, first button — four across: the ninth page)
  const { PCD_PAGES } = await import("../src/f35/pcd");
  expect(at(f.x + 60, f.y + 46 + 30 + 2 * 82 + 30)).toBe(PCD_PAGES[8]!);
  expect(p.pages[1]).toBe(PCD_PAGES[8]!);
  expect(p.menu).toBeNull();
});

test("a side shown as one portal, twice as wide, then as two again", async () => {
  const { p, at } = await pcd();
  expect(p.portals().length).toBe(4);
  const f = p.portals()[0]!.frame;
  expect(at(f.x + f.w - 30, f.y + 20)).toBe("TSD FULL");
  const P = p.portals();
  expect(P.length).toBe(3);
  expect(P[0]!.full).toBe(true);
  expect(P[0]!.frame.w).toBeGreaterThan(2 * f.w);
  expect(at(P[0]!.frame.x + P[0]!.frame.w - 30, f.y + 20)).toBe("SPLIT");
  expect(p.portals().length).toBe(4);
});

test("the TSD's keys: its range down and up, declutter", async () => {
  const { p, at } = await pcd();
  const f = p.portals()[0]!.frame;
  const y = f.y + f.h - 20;
  expect(at(f.x + f.w * 0.1, y)).toBe("RNG 10");
  expect(at(f.x + f.w * 0.6, y)).toBe("RNG 20");
  expect(at(f.x + f.w * 0.9, y)).toBe("DCLT ON");
  expect(p.declutter).toBe(true);
  // (the label between the arrows does nothing)
  expect(at(f.x + f.w * 0.35, y)).toBeNull();
});

test("drawn in turn: one part a frame, each at its page's pace; a touched portal at once", async () => {
  const { p, at } = await pcd();
  const d = data();
  let now = 0;
  const frames: number[] = [];
  for (let i = 0; i < 120; i++) {
    frames.push(p.frame(now, () => d).length);
    now += 1000 / 60;
  }
  // (never more than one part a frame at 60 Hz; the TSD, the FCS and the flight's state at 10 Hz, the fuel at 2 Hz…)
  expect(Math.max(...frames)).toBe(1);
  const drawn = frames.reduce((a, b) => a + b, 0);
  expect(drawn).toBeGreaterThan(40);
  expect(drawn).toBeLessThan(80);
  const f = p.portals()[2]!.frame;
  at(f.x + 84, f.y + 20);
  const parts = p.frame(now, () => d);
  expect(parts.length).toBe(1);
  expect(parts[0]!.x).toBeLessThanOrEqual(f.x);
  expect(parts[0]!.x + parts[0]!.w).toBeGreaterThanOrEqual(f.x + f.w);
});

test("the radar's and the weapons' keys ask the craft (never a shot)", async () => {
  const { p, at } = await pcd();
  const asked: unknown[] = [];
  p.act = (a) => (asked.push(a), "ok");
  const fcr = p.portals()[1]!.frame,
    sms = p.portals()[2]!.frame;
  const key = (f: { x: number; y: number; w: number; h: number }, i: number, n: number) => at(f.x + ((i + 0.5) / n) * f.w, f.y + f.h - 20);
  key(fcr, 1, 6);
  key(fcr, 3, 6);
  expect(key(fcr, 5, 6)).toBe("FCR 160");
  key(sms, 0, 5);
  key(sms, 4, 5);
  expect(asked).toEqual([{ kind: "radar", mode: "TWS" }, { kind: "lock" }, { kind: "weapon", w: "aim120" }, { kind: "cm" }]);
});

test("the AP page's buttons: engaged, a selector stepped twice from the value just chosen, the ILS asked", async () => {
  const { p, at } = await pcd();
  const asked: { kind: string; set?: Record<string, number | boolean>; mode?: string }[] = [];
  p.act = (a) => (asked.push(a as never), "ok");
  p.pages[0] = "AP";
  p.draw(data(), 0);
  const f = p.portals()[0]!.frame;
  // (the page's body under its common head — W14i: 48 px)
  const r = { x: f.x, y: f.y + 46 + 48, w: f.w };
  at(r.x + 40, r.y + 40);
  // (the altitude's +, twice: 3 000 → 3 100 → 3 200 m)
  at(r.x + r.w - 48, r.y + 92 + 140 + 28);
  at(r.x + r.w - 48, r.y + 92 + 140 + 28);
  at(r.x + 30, r.y + 372 + 24);
  expect(asked[0]).toEqual({ kind: "ap", set: { ap: true } });
  expect(asked[1]!.set!.alt).toBeCloseTo(3100, 6);
  expect(asked[2]!.set!.alt).toBeCloseTo(3200, 6);
  expect(asked[3]).toEqual({ kind: "apMode", mode: "ils" });
});

test("W13d: the ATK, RWR, DAS and LINK pages drawn, read as data, their keys pressed by label (TARS, the crew)", async () => {
  const { p } = await pcd();
  const asked: unknown[] = [];
  p.act = (a) => (asked.push(a), "ok");
  const d = {
    ...data(),
    rwr: [
      {
        sym: "11",
        name: "SA-11 CUERS",
        cls: "sam" as const,
        mode: "launch" as const,
        x: 0,
        y: 20_000,
        range: 20_000,
        brg: 0,
        lethal: 32_000,
      },
      {
        sym: "F",
        name: "BANDIT",
        cls: "air" as const,
        mode: "search" as const,
        x: -30_000,
        y: 0,
        range: 30_000,
        brg: -Math.PI / 2,
        lethal: 10_000,
      },
    ],
    msls: [{ x: 3000, y: -4000, trk: 0, red: true, atUs: true, decoyed: false, tti: 6.2, tx: null, ty: null }],
    link: [
      {
        id: "wng:1",
        name: "TWO",
        type: "F-35A",
        iff: "friend",
        side: "friend",
        kind: "air",
        e: 0,
        n: 2000,
        dz: 0,
        hdg: 0,
        gs: 200,
        fused: true,
        own: true,
      },
    ],
    attack: () => ({
      weapon: "jdam",
      live: true,
      stores: { jdam: 2, jsm: 0 },
      aim: { src: "lock" as const, name: "T-72", x: 0, y: 8000, lat: 34.95, lon: -117.85, range: 8000, brg: 40 * D, dz: -3000 },
      fall: { x: 0, y: 5000, lat: 34.94, lon: -117.87, range: 5000 },
      sol: { tof: 36, miss: 0, inReach: true },
      reach: { rMin: 1400, rMax: 27_000 },
      targets: [
        { x: 0, y: 8000, lat: 34.95, lon: -117.85, name: "T-72", kind: "tank", alive: true, locked: true, reach: 0 },
        { x: 200, y: 8100, lat: 34.951, lon: -117.848, name: "SA-11", kind: "sam", alive: true, locked: false, reach: 32_000 },
      ],
      bombs: [{ x: 0, y: 2000, lat: 34.92, lon: -117.89, ax: 0, ay: 8000, tti: 20 }],
      craters: [{ x: 0, y: 7000, lat: 34.948, lon: -117.852, age: 3 }],
      roads: [
        [
          { lat: 34.94, lon: -117.86 },
          { lat: 34.96, lon: -117.84 },
        ],
      ],
    }),
  };
  p.pages = ["ATK", "RWR", "DAS", "LINK"];
  p.draw(d, 0);
  p.halves = ["full", "full"];
  p.pages = ["ATK", "LINK", "RWR", "DAS"];
  p.draw(d, 0);
  const rwr = p.read("RWR") as { state: string; emitters: { symbol: string; bearingDeg: number; insideItsReach: boolean }[] };
  expect(rwr.state).toBe("LAUNCH");
  expect(rwr.emitters[0]!.symbol).toBe("11");
  expect(rwr.emitters[0]!.bearingDeg).toBe(40);
  expect(rwr.emitters[0]!.insideItsReach).toBe(true);
  const das = p.read("DAS") as { missilesAtUs: { clock: number; ttiS: number; defend: string }[] };
  // (3 km right, 4 km behind: its 5 o'clock; break right)
  expect(das.missilesAtUs[0]!.clock).toBe(5);
  expect(das.missilesAtUs[0]!.ttiS).toBe(7);
  expect(das.missilesAtUs[0]!.defend).toBe("BEAM R 093 · CHAFF");
  const atk = p.read("ATK") as { inRange: boolean; timeOfFallS: number; reachKm: { max: number } };
  expect(atk.inRange).toBe(true);
  expect(atk.timeOfFallS).toBe(36);
  expect(atk.reachKm.max).toBe(27);
  // (the ATK map's layers, by their buttons' names; its range stepped from the automatic one, then automatic again)
  expect(p.press("ATK", "ROADS")).toBe("ROADS OFF");
  expect(p.atkShow.ROADS).toBe(false);
  expect(p.press("ATK", "RNG +")).toMatch(/^ATK \d+$/);
  expect(p.press("ATK", "AUTO")).toBe("ATK AUTO");
  expect((p.read("LINK") as { tracks: { source: string }[] }).tracks[0]!.source).toBe("own report");
  // (keys by label: as the touch)
  expect(p.press("ATK", "jsm")).toBe("ok");
  expect(p.press("RWR", "SRCH")).toBe("SRCH OFF");
  expect(p.rwrSearch).toBe(false);
  expect(p.press("LINK", "RNG +")).toBe("LINK 160");
  expect(() => p.press("ATK", "PT CLR")).toThrow();
  p.eots.point = { lat: 43, lon: 6, h: 10 };
  expect(p.press("ATK", "PT CLR")).toBe("PT CLR");
  expect(p.eots.point).toBeNull();
  expect(asked).toEqual([{ kind: "weapon", w: "jsm" }, { kind: "eotsClear" }]);
});

test("W13e: the TEAM page — members, their targets, ASSIGN the track selected, CLR, AUTO; read as data", async () => {
  const { p, at } = await pcd();
  const asked: unknown[] = [];
  p.act = (a) => (asked.push(a), "ok");
  const d = {
    ...data(),
    tracks: [
      { e: 0, n: 9000, hdg: null, iff: "hostile", air: false, locked: false, datalink: false, name: "SA-11", selected: true, id: "cmb:4" },
    ],
    team: [
      { id: "wng:2", name: "Deux", kind: "ai" as const, type: "F-35", alive: true, mode: "form", e: 100, n: -50, target: null },
      {
        id: "net:3",
        name: "Sam",
        kind: "net" as const,
        type: "F35",
        alive: true,
        mode: "",
        e: -300,
        n: 0,
        target: { id: "cmb:4", name: "SA-11", kind: "ground", lat: 34.98, lon: -117.9 },
      },
    ],
    tasked: null,
  };
  p.pages = ["TEAM", "FCR", "SMS", "FUEL"];
  p.draw(d, 0);
  const team = p.read("TEAM") as { members: { id: string; target: { name: string } | null }[]; selected: string };
  expect(team.selected).toBe("SA-11");
  expect(team.members[1]!.target!.name).toBe("SA-11");
  // (the first row's ASSIGN, then the second's CLR — the page's own buttons, touched)
  const f = p.portals()[0]!.frame;
  const r = { x: f.x, y: f.y + 46, w: f.w };
  const S = Math.min(r.w, (f.h - 46 - 50) * 0.42);
  const lx = r.x + 16,
    lw = r.x + r.w - 16 - lx;
  const top = r.y + 50 + S + 8;
  at(lx + lw * 0.74 + 5, top + 26);
  at(lx + lw * 0.74 + lw * 0.15 + 10, top + 26 + 46);
  expect(p.press("TEAM", "AUTO")).toBe("ok");
  expect(asked).toEqual([
    { kind: "assign", member: "wng:2", target: "cmb:4" },
    { kind: "assign", member: "net:3", target: null },
    { kind: "assignAuto" },
  ]);
});

test("W14: the TRK and SYS pages drawn and read; a TRK row's touch selects; SYS's EXT asks the extinguisher", async () => {
  const { p } = await pcd();
  const asked: unknown[] = [];
  p.act = (a) => (asked.push(a), "ok");
  const d = {
    ...data(),
    fused: [
      {
        id: "cmb:4",
        name: "SA-11",
        type: "SA-11",
        kind: "ground",
        iff: "hostile",
        side: "hostile",
        sensors: 65,
        state: "firm",
        age: 1,
        r: [0, 9000, -3000] as [number, number, number],
        v: [0, 0, 0] as [number, number, number],
        selected: false,
        locked: false,
      },
      {
        id: "wng:2",
        name: "DEUX",
        type: "F-35",
        kind: "air",
        iff: "friend",
        side: "friend",
        sensors: 2,
        state: "datalink",
        age: null,
        r: [100, -50, 0] as [number, number, number],
        v: [0, 230, 0] as [number, number, number],
        selected: false,
        locked: false,
      },
    ],
    sys: {
      hp: { eng1: 0.4, eng2: 0, wingL: 1, wingR: 0, tail: 0, fin: 0, body: 0.1, gear: 0 },
      fire: true,
      out: false,
      bottles: 1,
      thrust: 0.6,
      auth: [1, 0.9, 0.5] as [number, number, number],
      gScale: 0.7,
      liftL: 0.8,
      liftR: 0,
      drag: 0.02,
      leak: 0.5,
      gearJammed: false,
      log: [{ zone: "wingL", amount: 0.5, by: "gun", ago: 3 }],
    },
  };
  p.halves = ["full", "full"];
  p.pages = ["TRK", "TSD", "SYS", "FCR"];
  p.draw(d, 0);
  // (the TRK's first row: the hostile first — its touch selects it)
  const f = p.portals()[0]!.frame;
  p.touch((f.x + f.w / 2) / 2048, (f.y + 46 + 52 + 4 + 26 + 15) / 768);
  expect(p.press("SYS", "EXT")).toBe("ok");
  expect(asked).toEqual([{ kind: "select", id: "cmb:4" }, { kind: "extinguish" }]);
  expect(p.press("TRK", "HOSTILE")).toBe("TRK HOSTILE");
});
