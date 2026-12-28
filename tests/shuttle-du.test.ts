import { afterAll, beforeAll, expect, test } from "bun:test";
import { type ClimbData, met } from "../src/shuttle/du/climb";
import { breakGpc, breakSet, giveCrt, stepDps } from "../src/shuttle/computers";
import { alignData, attitudeError, gpcData, type MedsData } from "../src/shuttle/du/data";
import { CATALOGUE } from "../src/controller/startrack";
import { coast, type RelData, relScale } from "../src/shuttle/du/relnav";
import { Dps } from "../src/shuttle/du/dps";
import { wrap180 } from "../src/shuttle/du/meds";
import { MedsPages } from "../src/shuttle/du/pages";
import { SM_TITLE, type SmPage } from "../src/shuttle/du/sm";
import { configure, dpsWorld, freshOrbiter, move, power, settle, stepOrbiter } from "../src/shuttle/systems";
import { backSpeed } from "../src/shuttle/aborts";
import { fullTanks, gaugeOf, TANKS } from "../src/shuttle/propulsion";
import { readyArm } from "../src/shuttle/armdrive";
import { freshAlign } from "../src/shuttle/alignment";
import { type AlignData, imuPage, starPage } from "../src/shuttle/du/align";
import { pdrsPage, statusPage } from "../src/shuttle/du/rms";

// The Space Shuttle's displays drawn (docs/PLAN-NAVETTE-HELICOPTERES.md, N9), every page over every phase of its flight, on a canvas
// that only remembers: no figure « NaN », « undefined » or « Infinity » written, nothing drawn at a place that is no number, the
// phase's own words there. Its positive witness: a figure broken on purpose is seen.

// (the globals stubbed here given back: the other files of a run see none of them)
const G = globalThis as Record<string, unknown>;
const saved = G.OffscreenCanvas;
afterAll(() => {
  if (saved === undefined) delete G.OffscreenCanvas;
  else G.OffscreenCanvas = saved;
});

let words: string[] = [];
let bad: string[] = [];
const canvas = () =>
  new Proxy({} as Record<string, unknown>, {
    get: (own, k: string) => {
      if (k in own) return own[k];
      if (k === "measureText") return (s: string) => ({ width: s.length * 10 });
      if (/^create/.test(k)) return () => ({ addColorStop() {} });
      return (...a: unknown[]) => {
        if (k === "fillText" || k === "strokeText") words.push(String(a[0]));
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

const base = (): MedsData => ({
  date: new Date("2026-06-21T17:30:00Z"),
  t: 1000,
  ball: { pitch: 10, roll: 0, yaw: 0, ref: "LVLH" },
  scale: { err: [10, 10, 25], rate: 5 },
  air: "nav",
  hsi: { src: "NAV", unit: 1, ok: true, mode: "TAEM" },
  hud: { less: 0, test: false },
  mode: 201,
  auto: true,
  onGround: false,
  pitch: 0,
  roll: 0,
  heading: 0,
  track: 0,
  rates: [0, 0, 0],
  err: null,
  alpha: 0,
  beta: 0,
  nz: 0,
  h: 1.1e6,
  hdot: 0,
  ra: null,
  vrel: 24000,
  vi: 25200,
  mach: 0,
  keas: 0,
  q: 0,
  drag: 0,
  lat: 10,
  lon: -120,
  elevon: [0, 0],
  flap: 34,
  rudder: 0,
  brake: 0,
  brakeCmd: 0,
  gear: 0,
  weight: 190000,
  tanks: Object.fromEntries(TANKS.map((k) => [k, gaugeOf(fullTanks(), {}, k)])) as MedsData["tanks"],
  pc: [0, 0],
  engines: "both",
  firing: [],
  manifolds: { fwd: Array(5).fill(true), left: Array(5).fill(true), right: Array(5).fill(true) },
  throttle: 0,
  site: null,
  hRwy: null,
  profile: "",
  range: null,
  along: null,
  across: null,
  energy: null,
  hRef: null,
  leg: "",
  delaz: null,
  dref: null,
  bankCmd: null,
  phase: "",
  orbit: { ha: 184, hp: 183 },
  burn: null,
  fwd: { arm: false, dump: false },
  ...(() => {
    const systems = freshOrbiter();
    const P = power(systems, "orbit");
    const align = alignData(
      systems,
      P,
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      CATALOGUE,
      "fwd",
    );
    return { systems, power: P, gpc: gpcData(systems, P), align };
  })(),
  climb: null,
  rel: null,
  radar: null,
  met: null,
  arm: readyArm("free"),
  accel: 0,
  mps: [0, 0, 0],
  deck: {},
  pages: new MedsPages(),
});
const CLIMB: ClimbData = {
  ...{ t: 60, stage: "boosters", power: 71, prop: 74, left: 60, vrel: 1330, vi: 2300, h: 36_000, hdot: 1050, q: 640, nz: 1.9 },
  ...{ apo: 12, peri: -3400, altNm: 162, inc: 51.6, out: [], abort: null, able: null, ahead: [], back: null },
};
const site = { name: "Edwards Air Force Base", hdg: 238, len: 4572, hw: 45 };
const REL: RelData = {
  ...{ range: 600.3, rdot: -0.42, at: [-20, 4, 600], v: [0.9, 0, -0.4], along: -20, lateral: 600, angle: 88 },
  ...{ phase: "PITCH MANEUVER", turned: 212, docked: false, z: "norm", nose: [1, 0] },
};
const PHASES: Record<string, Partial<MedsData>> = {
  orbit: {},
  under: { rel: REL },
  near: {
    rel: { ...REL, ...{ range: 18.2, rdot: -0.2, at: [18.2, 0.3, 0.1], along: 18.2, lateral: 0.32, angle: 0.4, phase: "FINAL", z: "low" } },
  },
  docked: { rel: { ...REL, range: 0, rdot: 0, at: [0, 0, 0], v: [0, 0, 0], along: 0, lateral: 0, angle: 0, phase: "", docked: true } },
  count: {
    mode: 101,
    climb: { ...CLIMB, stage: "pad", t: -155, power: 0, prop: 100, left: 0, vrel: 0, h: 0, hdot: 0, apo: null, peri: null },
    onGround: true,
  },
  boosters: { mode: 102, climb: CLIMB, accel: 44 },
  engines: {
    mode: 103,
    accel: 60,
    climb: {
      ...{ ...CLIMB, stage: "engines", t: 300, prop: 38, left: 205, vi: 13_400, vrel: 12_300, h: 356_000, hdot: 600, apo: 60 },
      able: { rtls: false, tal: true, ato: true, meco: true },
      ahead: Array.from({ length: 40 }, (_, i) => [13_400 + 310 * i, 356_000 + 180 * i] as const),
    },
  },
  back: {
    mode: 601,
    climb: {
      ...{
        ...CLIMB,
        stage: "engines",
        t: 420,
        prop: 22,
        left: 180,
        out: [1],
        vrel: 2000,
        h: 280_000,
        hdot: -90,
        back: { nm: 330, v: -900 },
      },
      abort: { mode: "rtls", leg: "turn", site: "Kennedy Space Center, Shuttle Landing Facility" },
    },
  },
  cut: { mode: 104, climb: { ...CLIMB, stage: "coast", t: 512, power: 0, prop: 1, left: 9, vi: 25_800, h: 362_000, apo: 160, peri: 33 } },
  burn: { mode: 302, site, burn: { dv: 328, done: 120, tgo: 60, left: 112 }, pc: [104, 104], engines: "left", orbit: { ha: 184, hp: -20 } },
  entry: {
    mode: 304,
    site,
    mach: 18,
    q: 60,
    h: 220000,
    alpha: 40,
    roll: -62,
    pitch: 18,
    range: 2100,
    delaz: 8,
    dref: 22,
    drag: 21,
    bankCmd: -60,
    phase: "2",
  },
  terminal: {
    mode: 305,
    site,
    mach: 1.8,
    q: 220,
    h: 62000,
    keas: 250,
    hRwy: 60000,
    range: 45,
    along: -120000,
    across: 40000,
    energy: 1500,
    leg: "spiral",
  },
  final: {
    mode: 305,
    site,
    mach: 0.5,
    q: 290,
    h: 7180,
    keas: 295,
    hRwy: 4900,
    ra: 4900,
    range: 3.4,
    along: -21000,
    across: -80,
    energy: -200,
    hRef: 5000,
    leg: "final",
    profile: "OGS",
    pitch: -16,
    gear: 0.5,
  },
  stopped: {
    mode: 305,
    site,
    onGround: true,
    nz: 1,
    h: 2300,
    hRwy: 15,
    ra: 0,
    gear: 1,
    along: 6800,
    across: 0,
    vrel: 0,
    leg: "final",
    profile: "ROLLOUT",
  },
};

const draw = async (d: MedsData, only?: string) => {
  const { ShuttleDu } = await import("../src/shuttle/du/index");
  words = [];
  bad = [];
  const cells = Object.fromEntries(
    ["L1", "L2", "C1", "C2", "C3", "C4", "C5", "R1", "R2", "A6", "R11", "WIN"].map((n) => [n, [0, 0, 0.25, 0.25]]),
  );
  const s = new ShuttleDu(cells as Record<string, [number, number, number, number]>, { range: [4, 3076, 302, 77] }, 4096);
  for (const u of (s as unknown as { units: { name: string; d: { draw(x: unknown, d: MedsData): void } }[] }).units)
    if (!only || u.name === only) u.d.draw(canvas(), d);
  return { words, bad: [...bad, ...words.filter((w) => /NaN|undefined|Infinity|null/.test(w))] };
};

test("every page, every phase, the attitudes all round: only figures and words", async () => {
  for (const [phase, over] of Object.entries(PHASES))
    for (const att of [
      [0, 0, 0],
      [-16, 30, 359.9],
      [89, 179, 180],
      [-89, -179, 90],
    ])
      for (const show of ["pfd", "orbit", "oms", "hyd", "spi", "dps"] as const)
        for (const page of ["main", "horiz", ...(Object.keys(SM_TITLE) as SmPage[])] as const) {
          if (show !== "dps" && page !== "main") continue;
          const d = { ...base(), pitch: att[0]!, roll: att[1]!, heading: att[2]!, ...over };
          for (const m of Object.values(d.pages.mdu)) m.show = show;
          for (const p of d.pages.dps) p.page = page;
          const r = await draw(d);
          if (r.bad.length) throw new Error(`${phase}, ${show} ${page}: ${r.bad.slice(0, 3)}`);
          expect(r.words.length).toBeGreaterThan(20);
        }
});

test("the phase's own figures: the orbit's perigee in orbit, none in the air; the airspeed and height in the head-up display", async () => {
  const orbit = { ...base() };
  orbit.pages.mdu.C1!.show = "orbit";
  expect((await draw(orbit, "C1")).words).toContain("183");
  const air = { ...base(), ...PHASES.entry };
  air.pages.mdu.C1!.show = "orbit";
  const w = (await draw(air, "C1")).words;
  expect(w).toContain("---");
  expect(w).not.toContain("183");
  const hud = (await draw({ ...base(), ...PHASES.final }, "HUD")).words;
  expect(hud).toContain("295");
  expect(hud).toContain("4900");
});

test("the climb's pages: their titles by the stage, their figures, every character on the screen and on its own cell; the way ahead, the way back", () => {
  const read = (over: Partial<MedsData>) => {
    const seen: [number, number, string][] = [];
    let lines = 0;
    const x = new Proxy(canvas(), {
      get: (t, k: string) =>
        k === "fillText"
          ? (s: string, px: number, py: number) => void seen.push([px, py, s])
          : k === "stroke"
            ? () => void lines++
            : (t as never)[k],
    });
    new Dps().draw(x as never, { ...base(), ...over }, 1);
    for (const [px, py, s] of seen) if (px < 0 || px > 1024 || py < 0 || py > 1024) throw new Error(`« ${s} » at ${px}, ${py}`);
    const cells = new Map<string, string>();
    for (const [px, py, s] of seen) {
      const k = `${Math.round(px)},${Math.round(py)}`;
      if (cells.has(k)) throw new Error(`« ${s} » over « ${cells.get(k)} » at ${k}`);
      cells.set(k, s);
    }
    return { text: seen.map((q) => q[2]).join(""), lines };
  };
  const [pad, one, two, back, cut] = ["count", "boosters", "engines", "back", "cut"].map((k) => read(PHASES[k]!));
  expect(pad!.text).toContain("LAUNCHTRAJ");
  expect(pad!.text).toContain("-00:02:35");
  expect(one!.text).toContain("ASCENTTRAJ1");
  expect(one!.text).toContain("SRBSEP60S");
  expect(two!.text).toContain("ASCENTTRAJ2");
  expect(two!.text).toContain("MECO205S");
  expect(two!.text).toContain("TAL*");
  expect(two!.text).not.toContain("RTLS*");
  expect(back!.text).toContain("RTLSTRAJ");
  expect(back!.text).toContain("PPA");
  expect(back!.text).toContain("VTORWY-900");
  // (what 330 nm asks: shuttle/aborts.ts backSpeed)
  expect(back!.text).toContain(`VREQD${Math.round(backSpeed(330 * 1852) * 3.28084)}`);
  expect(back!.text).toContain("L*");
  expect(cut!.text).toContain("ETSEP9S");
  // (the way the guidance sees: one line more)
  expect(two!.lines).toBeGreaterThan(read({ ...PHASES.engines, climb: { ...PHASES.engines!.climb!, ahead: [] } }).lines);
});

test("the systems' pages by their numbers, every character within the screen; a dead bus, a stopped unit read on them", () => {
  const read = (spec: string, f?: (d: MedsData) => void) => {
    words = [];
    const d = base();
    configure(d.systems, "entry");
    settle(d.systems);
    f?.(d);
    d.power = stepOrbiter(d.systems, {
      ...{ dt: 1, phase: "entry", h: 60e3, bay: false, effort: 0, engines: [0, 0, 0], faults: [], spend: true },
    }).power;
    d.pages.key(1, "SPEC");
    for (const k of spec) d.pages.key(1, k);
    d.pages.key(1, "PRO");
    expect(d.pages.dps[0]!.message).toBe("");
    const seen: [number, number, string][] = [];
    const x = new Proxy(canvas(), {
      get: (t, k: string) => (k === "fillText" ? (s: string, px: number, py: number) => void seen.push([px, py, s]) : (t as never)[k]),
    });
    new Dps().draw(x as never, d, 1);
    for (const [px, py, s] of seen) if (px < 0 || px > 1024 || py < 0 || py > 1024) throw new Error(`${spec}: « ${s} » at ${px}, ${py}`);
    // (no two characters on one cell)
    const cells = new Set(seen.map(([px, py]) => `${Math.round(px)},${Math.round(py)}`));
    expect([spec, cells.size]).toEqual([spec, seen.length]);
    return seen.map((q) => q[2]).join("");
  };
  for (const [spec, word] of [
    ["66", "ENVIRONMENT"],
    ["67", "ELECTRIC"],
    ["68", "CRYOSYSTEM"],
    ["78", "SYSSUMM1"],
    ["79", "SYSSUMM2"],
    ["86", "APU/HYD"],
    ["88", "THERM"],
  ] as const)
    expect(read(spec)).toContain(word);
  expect(read("86")).not.toContain("↓");
  expect(read("86", (d) => void (d.systems.apus[0].fuel = 10))).toContain("↓");
  // (the inertial units' and the star trackers', the robot arm's two)
  for (const [spec, ...words] of [
    ["21", "STARALIGN13*", "EXEC16", "NAVΔVTHRESH"],
    ["22", "STRKCNTL-Y-Z", "STABLECLR20", "SHUTTER", "COAS"],
    ["94", "RMSSEL:", "AUTOMODES", "CMDCK25", "LAT/REL/RDY"],
    ["169", "RMSSEL:PORT", "JOINTANGLES", "ENDEFFECTOR", "BRAKES"],
  ] as const) {
    const text = read(spec).replaceAll(" ", "");
    expect([spec, words.filter((x) => !text.includes(x))]).toEqual([spec, []]);
    expect([spec, /NaN|undefined|Infinity|null/.test(text)]).toEqual([spec, false]);
  }
  expect(read("67")).not.toContain("↓");
  expect(read("67", (d) => void move(d.systems, "electrical/fc/reactant-valve-status", 0))).toContain("↓");
});

test("the stars' and the arm's pages at work: every word on the 51 by 26 cells, none over another; what each state writes", () => {
  const page = (draw: (put: (c: number, r: number, s: string) => void) => void) => {
    const cells = new Map<string, string>();
    draw((c, r, s) => {
      [...s].forEach((ch, i) => {
        if (ch === " ") return;
        const at = `${c + i},${r}`;
        if (c + i < 0 || c + i > 50 || r < 0 || r > 25) throw new Error(`« ${s} » past the screen at ${at}`);
        if (cells.has(at)) throw new Error(`« ${s} » over « ${cells.get(at)} » at ${at}`);
        cells.set(at, s);
      });
    });
    const text = [...new Set(cells.values())].join(" ");
    expect(/NaN|undefined|Infinity|null/.test(text)).toBe(false);
    return text;
  };
  const state = freshAlign();
  const d: AlignData = {
    ...{ state, imus: [true, true, true], acc: [0, -0.12, 32.2], stars: CATALOGUE, doors: [true, true], sight: "aft" },
    angles: [
      [359.99, 180, 0],
      [-12, 45, 90],
      [270, 1, 2],
    ],
  };
  for (const f of [imuPage, starPage]) page((put) => f(d, put));
  // (three stars kept, two far apart; the platforms turning; a unit off; each tracker stopped by something)
  state.table = [1, 5, 60].map((id, k) => ({ id, age: 3500 * k * 0.5, err: 0.014 }));
  state.off[0] = [-1.234, 0.5, 12.5];
  Object.assign(state, { turning: 42.3, since: 86400 });
  expect(page((put) => imuPage({ ...d, imus: [true, false, true] }, put))).toMatch(/TORQUING +42 S/);
  for (const status of ["DOOR", "NO PWR", "BRITE", "TEST", "PASS", "NO STAR"] as const) {
    Object.assign(state.trackers[0], { mode: "star", status, id: 0, want: 100, open: true });
    Object.assign(state.trackers[1], { mode: "target", status: "", id: 100, held: 3 });
    expect(page((put) => starPage(d, put))).toContain(status);
  }
  expect(page((put) => starPage(d, put))).toContain("ALIGN ENA");
  // ---- the arm: every sequence, its point typed, checked, Hubble held, cut away; its bus dead
  const A = readyArm("none");
  for (const id of ["deploy", "stow", "grapple", "release", "raise", "berth", "opr"] as const) {
    A.task = { id, leg: 0 } as never;
    A.opr = { end: [-1282.4, -1108.1, -1445.2, 359.9, 359.9, 359.9], check: "FAIL" };
    A.stop = "reach";
    for (const f of [pdrsPage, statusPage]) for (const bus of [true, false]) page((put) => f(A, bus, put));
  }
  expect(page((put) => pdrsPage(A, true, put))).toContain("SEQ IN PROGRESS");
  expect(page((put) => statusPage(A, true, put))).toContain("OPR CMD");
  expect(page((put) => statusPage(A, false, put))).not.toContain("-1282");
  Object.assign(A, { task: null, load: "arm", snare: 1, brakes: true, gone: true });
  for (const f of [pdrsPage, statusPage]) page((put) => f(A, true, put));
});

test("an item with its figures typed on the keyboard: « ITEM 18 +679 -23 »; refused, « ILLEGAL ENTRY »", () => {
  const P = base().pages;
  const got: unknown[] = [];
  P.item = (n, page, v) => {
    got.push([n, page, v]);
    return n < 30;
  };
  const type = (...keys: string[]) => {
    for (const k of keys) P.key(1, k);
  };
  type("SPEC", "9", "4", "PRO");
  expect(P.dps[0]!.page).toBe("pdrs");
  type("ITEM", "1", "8", "+", "6", "7", "9", "-", "2", "3", "EXEC");
  expect(got).toEqual([
    [18, "pdrs", 679],
    [19, "pdrs", -23],
  ]);
  expect(P.dps[0]!.message).toBe("");
  type("ITEM", "4", "0", "EXEC");
  expect(got.at(-1)).toEqual([40, "pdrs", undefined]);
  expect(P.dps[0]!.message).not.toBe("");
});

test("the computers' page by the phase, their scratch pad and message under it; the headings' differences", () => {
  const show = (over: Partial<MedsData>, idp = 1) => {
    words = [];
    const d = { ...base(), ...over };
    d.pages.key(1, "SPEC");
    d.pages.key(1, "7");
    new Dps().draw(canvas() as never, d, idp);
    // (a character a cell: read back without the spaces)
    return words.join("").replaceAll(" ", "");
  };
  expect(show(PHASES.entry!)).toContain("ENTRYTRAJ");
  expect(show(PHASES.terminal!)).toContain("VERTSIT");
  expect(show(PHASES.orbit!)).toContain("SPEC7");
  expect(show(PHASES.orbit!, 2)).not.toContain("SPEC7");
  expect(wrap180(350)).toBe(-10);
  expect(wrap180(-190)).toBe(170);
});

test("a broken figure is seen (the witness)", async () => {
  expect((await draw({ ...base(), ...PHASES.final, keas: Number.NaN }, "HUD")).bad.length).toBeGreaterThan(0);
  const d = { ...base(), h: Number.NaN };
  d.pages.mdu.C1!.show = "orbit";
  expect((await draw(d, "C1")).bad.length).toBeGreaterThan(0);
});

test("flown by hand, the attitude's errors: up, right, rolled right — each its own needle", () => {
  // (the frame's axes right, up, ahead; the ship along them: its left is −x)
  const M = [
    [-1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  const at = (deg: number) => [Math.sin(deg / 57.29578), Math.cos(deg / 57.29578)] as const;
  const near = (a: readonly number[] | null, b: number[]) => a!.forEach((x, k) => expect(x).toBeCloseTo(b[k]!, 4));
  const [s, c] = at(8);
  near(attitudeError({ nose: [0, s, c], up: [0, c, -s] }, M), [8, 0, 0]);
  near(attitudeError({ nose: [s, 0, c], up: [0, 1, 0] }, M), [0, 8, 0]);
  near(attitudeError({ nose: [0, 0, 1], up: [s, c, 0] }, M), [0, 0, 8]);
  expect(attitudeError(null, M)).toBeNull();
  expect(attitudeError({ nose: null, up: null }, M)).toBeNull();
});

test("a display nobody feeds: crossed out, « POLL FAIL »; given to another computer by its keyboard; the vote's line on the others", () => {
  const d = { ...base(), ...PHASES.entry! };
  const S = d.systems;
  // (each on its phase's page)
  for (const D of d.pages.dps) D.page = "main";
  const show = (idp: number) => {
    words = [];
    new Dps().draw(canvas() as never, d, idp);
    return words.join("").replaceAll(" ", "");
  };
  configure(S, "entry");
  const P = power(S, "entry");
  const W = dpsWorld(S, P);
  const see = () => {
    d.gpc = gpcData(S, P);
    return [1, 2, 3, 4].map(show);
  };
  stepDps(S.dps, W, 1);
  expect(see().some((x) => x.includes("POLLFAIL"))).toBe(false);
  breakGpc(S.dps, 2);
  stepDps(S.dps, W, 1);
  const out = see();
  expect(out.map((x) => x.includes("POLLFAIL"))).toEqual([false, true, false, false]);
  expect(out[0]).toContain("GPC2*134");
  d.pages.give = (g, crt) => giveCrt(S.dps, g, crt);
  const type = (keys: string[]) => {
    for (const k of keys) d.pages.key(2, k);
  };
  type(["GPC/CRT", "7", "2", "EXEC"]);
  expect(d.pages.dps[1]!.message).toBe("ILLEGAL ENTRY");
  type(["GPC/CRT", "1", "2", "EXEC"]);
  expect(d.pages.dps[1]!.message).toBe("");
  expect(see()[1]).not.toContain("POLLFAIL");
  // no computer flies: the flight instruments crossed out too
  breakSet(S.dps);
  expect(gpcData(S, P).fly).toBe(false);
});

test("the rendezvous' page: up by itself near the station, SPEC 33 elsewhere; its figures, its picture's scale, the coast to come", () => {
  const read = (over: Partial<MedsData>, ask?: string) => {
    const d = { ...base(), ...over };
    if (ask) for (const k of ["SPEC", ...ask, "PRO"]) d.pages.key(1, k);
    const seen: string[] = [];
    let pts = 0;
    const x = new Proxy({} as Record<string, unknown>, {
      set: () => true,
      get: (_, k) => (k === "fillText" ? (s: string) => void seen.push(s) : k === "lineTo" ? () => void pts++ : () => {}),
    });
    new Dps().draw(x as never, d, 1);
    return { text: seen.join(""), pts };
  };
  const under = read(PHASES.under!).text;
  expect(under).toContain("RELNAV");
  expect(under).toContain("RNG600.3F");
  expect(under).toContain("GDNCAUTO");
  expect(under).toContain("PITCHMANEUVER");
  expect(under).toContain("RPM212°");
  expect(under).toContain("±1.5KFT");
  const near = read(PHASES.near!).text;
  expect(near).toContain("RDOT-0.20");
  expect(near).toContain("OFF0.32");
  expect(near).toContain("DAPZLOW");
  expect(near).toContain("±30FT");
  expect(read(PHASES.docked!).text).toContain("GDNCDOCKED");
  // (far from any: the pointing's page, and the one asked says so)
  expect(read({}).text).toContain("UNIVPTG");
  expect(read({}, "33").text).toContain("NOTARGET");
  expect([relScale(10), relScale(27), relScale(600), relScale(1e6)]).toEqual([30, 60, 1500, 60000]);
  // (the coast: at rest on the V-bar it stays; under the station it falls back ahead, a third of an orbit's law — integrated)
  expect(coast([300, 0, 0], [0, 0, 0], 900)).toEqual([300, 0]);
  const n = 0.001131;
  for (const [p0, v0] of [
    [
      [0, 0, 600],
      [0, 0, 0],
    ],
    [
      [200, 0, 40],
      [0.3, 0, -0.5],
    ],
  ] as const) {
    let [x, z, vx, vz] = [p0[0], p0[2], v0[0], v0[2]] as number[];
    for (let i = 0; i < 60_000; i++) {
      // (Hill: ẍ = 2n ż… with z down: ẍ = 2nż, z̈ = 3n²z − 2nẋ)
      const ax = 2 * n * vz!,
        az = 3 * n * n * z! - 2 * n * vx!;
      vx! += ax * 0.01;
      vz! += az * 0.01;
      x! += vx! * 0.01;
      z! += vz! * 0.01;
    }
    const q = coast(p0, v0, 600);
    expect(q[0]).toBeCloseTo(x!, 0);
    expect(q[1]).toBeCloseTo(z!, 0);
  }
});

test("the mission's clock counts down to the lift-off, then up", () => {
  expect([met(-125), met(0), met(3725)]).toEqual(["-00:02:05", "+00:00:00", "+01:02:05"]);
});
