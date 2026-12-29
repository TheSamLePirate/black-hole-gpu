import { afterEach, expect, test } from "bun:test";
import { fleet } from "../src/fleet";
import { defaultSettings, type Settings } from "../src/settings";
import { drawn } from "../src/ui/hud/layout";
import { drawSymbology, landsOnThrust, type SymInfo } from "../src/ui/hud/symbology";
import { insTop } from "../src/ui/instructor";
import { VESSEL_IDS, type VesselId } from "../src/vessels";
import { type DrawnText, recorder } from "./helpers/recorder";
import { resetFlights } from "./helpers/flight";
import { f35World } from "./verify/flight-world";

// What the HUD draws for each craft, and that its panels do not cover each other (the guides' findings, 29 Dec 2026): a stop burn judged
// only for what lands on its thrust, an orbit's markers only for a spacecraft, the F-35's alert, launch scale, weapons, refuelling and
// runway card each in its place.

type V3 = [number, number, number];
afterEach(resetFlights);

const W = 1920;
const info = (o: Partial<SymInfo>) =>
  ({
    S: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    dirs: { up: [0, 1, 0] as V3, north: [0, 0, 1] as V3 },
    ...o,
  }) as SymInfo;
function draw(i: SymInfo, o: { vessel?: VesselId; H?: number; s?: Partial<Settings>; runway?: unknown } = {}) {
  const R = recorder();
  drawn.length = 0;
  drawSymbology({
    ctx: R.ctx,
    W,
    H: o.H ?? 950,
    dpr: 1,
    fov: 60,
    s: { ...defaultSettings(), vessel: o.vessel ?? "f35", ...o.s } as Settings,
    outside: false,
    density: 0,
    top: 60,
    i,
  });
  return R;
}

// ---- a stop burn
const falling = { alt: 120, vVert: -4, vHor: 70, twr: 0.7, gLocal: 1 };
const noStop = (vessel: VesselId, stovl = false) =>
  draw(info({ surface: falling, stovl: stovl ? { on: true, conv: 1, swivel: 1, hover: true, vz: -4, heavy: false } : null }), {
    vessel,
  }).has(/NO STOP/);

test("« NO STOP » is for what lands on its thrust: never an airliner, the Shuttle, nor an F-35 on its wings", () => {
  // (the witness: the Lander falling with too little thrust is told)
  expect(noStop("lander")).toBe(true);
  for (const v of ["f35", "a320", "shuttle"] as const) expect(noStop(v)).toBe(false);
  expect(noStop("f35", true)).toBe(true);
  expect(VESSEL_IDS.filter((v) => landsOnThrust(v, false)).sort()).toEqual(["endurance", "lander", "ranger"]);
});

// ---- an orbit's markers
test("the orbital markers and their edge arrows: a spacecraft's only", () => {
  const dirs = { up: [0, 1, 0] as V3, north: [0, 0, 1] as V3 };
  const orbital = {
    ...dirs,
    radialOut: [0.1, 0.1, 1] as V3,
    radialIn: [-0.1, 0.1, 1] as V3,
    normal: [0.2, 0, 1] as V3,
    antinormal: [-0.2, 0, 1] as V3,
    prograde: [1, 0, 0.1] as V3,
    retrograde: [-1, 0, 0.1] as V3,
  };
  const more = (v: VesselId) =>
    draw(info({ dirs: orbital }), { vessel: v }).points.length - draw(info({ dirs }), { vessel: v }).points.length;
  expect(more("ranger")).toBeGreaterThan(0);
  for (const v of ["f35", "a320", "h145", "ec130", "drone"] as const) expect({ v, n: more(v) }).toEqual({ v, n: 0 });
});

test("the marker loop of the page's HUD asks the same (src/ui/flighthud.ts)", async () => {
  const src = await Bun.file(`${import.meta.dir}/../src/ui/flighthud.ts`).text();
  expect(src).toMatch(/of isSpacecraft\(i\.vessel\) \? ORBITAL_MARKS : \[\]/);
});

// ---- nothing over anything
interface R4 {
  x: number;
  y: number;
  w: number;
  h: number;
  id: string;
}
/** a text's own box: its width as the recorder measures it is not its alignment — centred, right —: read from the font and the place */
const size = (t: DrawnText) => Number(/([\d.]+)px/.exec(t.font)?.[1] ?? 11);
function boxes(ts: DrawnText[], centre: number): R4[] {
  return ts
    .filter((t) => t.text.trim().length > 1)
    .map((t) => {
      const h = size(t),
        w = t.text.length * h * 0.6;
      const x = Math.abs(t.x - centre) < 1 ? t.x - w / 2 : t.x;
      return { x, y: t.y - h / 2, w, h, id: t.text };
    });
}
const over = (a: R4, b: R4) =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2;
const pairs = (rs: R4[]) => rs.flatMap((a, i) => rs.slice(i + 1).flatMap((b) => (over(a, b) ? [`${a.id} × ${b.id}`] : [])));

const TCAS = { level: "TA" as const, name: "AFR 123", dist: 3000, dh: 200, tau: 30, cam: null };
const AAR = {
  ...{ phase: "CLEARED", mode: "assisted" as const, lights: "green" as const, basket: null, tip: null, rim: 0.4, gap: [1, 1, 20] as V3 },
  ...{ closure: 1, takeup: null, flow: [6, 20] as const, whip: 25, given: 0, want: 2000, practice: false },
};
const COMBAT = {
  ...{ title: "INTERCEPT", t: 10, limit: 0, status: "on", result: null, weapon: "aim120", damage: 30, firing: false },
  ...{
    stores: { aim120: 4, aim9x: 2, jdam: 2, jsm: 2, gun: 220, flares: 30 },
    targets: [],
    missiles: [],
    rounds: [],
    booms: [],
    lead: null,
  },
  ...{ zone: { range: 42_000, rMax: 60_000, rMin: 2000, inRange: false }, fall: null, threats: [], gunReady: false, shoot: false },
  ...{ gunHot: false, infinite: false, radar: { contacts: [], missiles: [], decoys: [] } },
} as unknown as NonNullable<SymInfo["combat"]>;

/** what the F-35 flying over Edwards tells its HUD */
const flown = () => {
  const { dirs: _, relief: __, ...i } = f35World().c.flightInfo() as unknown as SymInfo;
  return i as Partial<SymInfo>;
};
const centred = (R: ReturnType<typeof draw>) => boxes(R.texts, W / 2).filter((b) => Math.abs(b.x + b.w / 2 - W / 2) < 1);

test("the F-35's centre: the traffic alert, the refuelling's panel, the fight's lines, none over another — at every window height", () => {
  const av = flown();
  expect(av.avionics).not.toBeNull();
  for (const H of [720, 800, 950, 1080, 1300])
    for (const [name, o] of Object.entries({
      aar: { aar: AAR, tcas: TCAS },
      "aar, the tanker's world": { aar: AAR, tcas: TCAS, combat: { ...COMBAT, title: "RAVITAILLEUR" } },
      "aar, hose taken": { aar: { ...AAR, takeup: 8 }, tcas: TCAS, combat: { ...COMBAT, title: "RAVITAILLEUR" } },
      "aar RA": { aar: AAR, tcas: { ...TCAS, level: "RA" as const, sense: "climb" as const } },
      fight: { combat: COMBAT, tcas: TCAS },
      "fight RA": { combat: COMBAT, tcas: { ...TCAS, level: "RA" as const, sense: "climb" as const } },
    }))
      expect({ H, name, over: pairs(centred(draw(info({ ...av, ...o } as Partial<SymInfo>), { H }))) }).toEqual({ H, name, over: [] });
  // (the witness: two lines at one place are seen)
  const t = { text: "TCAS · TRAFFIC", x: W / 2, y: 285, fill: "", font: "13px x" };
  expect(pairs(boxes([t, { ...t, text: "AAR · CLEARED", y: 288 }], W / 2))).toHaveLength(1);
});

test("the launch scale stands left of the weapons' list", () => {
  const R = draw(info({ ...flown(), combat: COMBAT }), { s: { f35WeaponPanel: true } });
  const range = R.find(/^42\.0$/)!;
  const list = R.find(/^GUN 25MM$/)!;
  expect(range.x).toBeLessThan(list.x - 26 - 8);
});

test("the instructor's panel starts under the avionics' box, whatever its lines", () => {
  draw(info(flown()));
  const box = drawn.find((b) => b.id === "avionics")!;
  expect(box.h).toBeGreaterThan(100);
  expect(insTop(box)).toBeGreaterThanOrEqual(box.y + box.h);
  expect(insTop(undefined)).toBe(200);
  // (at its fixed 200 px it was over the last ones)
  expect(box.y + box.h).toBeGreaterThan(200);
  expect(fleet.active).toBe("f35");
});

// ---- an approach's points on one line of sight
test("down the axis, the names of the touchdown, the pull-up and the aim stand one under the other", () => {
  const d = (y: number): V3 => [0, y, 1];
  const rw = {
    ...{
      corners: [-1, 1].flatMap((x) => [{ d: d(-0.2 - x * 0.001) }, { d: d(-0.2 + x * 0.001) }]),
      line: [],
      gates: [],
      others: [],
      along: -1500,
      across: 0,
    },
    ...{ aim: { d: d(-0.2) }, mls: { azIn: false } },
    fixes: [
      { id: "TD", h: 0, d: d(-0.2) },
      { id: "PU", h: 90, d: d(-0.202) },
    ],
  };
  const names = (R: { texts: DrawnText[] }) => R.texts.filter((q) => /^(AIM|TOUCHDOWN|PULL-UP)/.test(q.text));
  const R = recorder();
  const F = {
    ctx: R.ctx,
    W,
    H: 950,
    dpr: 1,
    fov: 60,
    outside: false,
    density: 0,
    top: 60,
    only: "runway",
    film: true,
    runway: rw,
    i: info({}),
  };
  drawSymbology({ ...F, s: { ...defaultSettings(), vessel: "ranger" } } as unknown as Parameters<typeof drawSymbology>[0]);
  const got = names(R);
  expect(got).toHaveLength(3);
  expect(pairs(boxes(got, Number.NaN))).toEqual([]);
  // (the witness: three names at their own points are one blot)
  expect(
    pairs(
      boxes(
        got.map((q) => ({ ...q, y: got[0]!.y })),
        Number.NaN,
      ),
    ).length,
  ).toBeGreaterThan(0);
});
