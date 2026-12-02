// W13d (docs/PLAN-GUERRE-AAA.md): the radar warning (game/rwr.ts) — who lights us, searching, tracking, guiding a missile —, and the
// air-to-ground solution (game/attack.ts) — a GBU-32 released now flown by the bombs' own guidance to its aim, its reach along the line.
import { expect, test } from "bun:test";
import { jdamFall, jdamReach } from "../src/game/attack";
import type { Missile, Player, Target } from "../src/game/combat";
import { rwrScan, rwrSymbol } from "../src/game/rwr";

type V3 = [number, number, number];
const P: Player = { p: [0, 0, 3000], v: [0, 230, 0], fwd: [0, 1, 0], up: [0, 0, 1] };
const tgt = (o: Partial<Target> & Pick<Target, "id" | "kind" | "name" | "p">): Target =>
  ({ v: [0, 0, 0], fwd: [0, 1, 0], up: [0, 0, 1], hp: 100, alive: true, diedAt: 0, rcs: 5, ...o }) as Target;

test("the RWR: a site searching far, tracking within its reach, a launch guided at us; a fighter's lock by its nose; friends and IR missiles unheard", () => {
  const site = tgt({ id: 1, kind: "sam", name: "SA-11 CUERS", p: [0, 60_000, 0], site: { nextShot: 0, missiles: 4 } });
  const near = tgt({ id: 2, kind: "sam", name: "SA-6", p: [20_000, 0, 0], site: { nextShot: 0, missiles: 4 } });
  // (a fighter behind us, its nose on us, engaging: a lock; another beside, its nose away: a search)
  const lock = tgt({
    id: 3,
    kind: "fighter",
    name: "BANDIT 1",
    p: [0, -25_000, 3000],
    fwd: [0, 1, 0],
    ai: { mode: "engage" } as Target["ai"],
  });
  const away = tgt({
    id: 4,
    kind: "fighter",
    name: "BANDIT 2",
    p: [-30_000, 0, 3000],
    fwd: [-1, 0, 0],
    ai: { mode: "engage" } as Target["ai"],
  });
  const friend = tgt({ id: 5, kind: "fighter", name: "TWO", p: [0, 2000, 3000], friendly: true });
  const far = tgt({ id: 6, kind: "sam", name: "SA-11", p: [0, 200_000, 0], site: { nextShot: 0, missiles: 4 } });
  const msl = (from: number, kind: Missile["kind"]): Missile =>
    ({ id: 90 + from, kind, owner: "red", from, p: [0, 0, 0], v: [0, 0, 0], t: 1, target: -1, alive: true, seen: new Set() }) as Missile;
  let E = rwrScan([site, near, lock, away, friend, far], [], P, 3000);
  expect(E.map((e) => [e.name, e.mode])).toEqual([
    ["SA-6", "track"],
    ["BANDIT 1", "track"],
    ["BANDIT 2", "search"],
    ["SA-11 CUERS", "search"],
  ]);
  // (BANDIT 1 behind: its bearing off the nose ±180°; SA-6 at 3 o'clock)
  expect(Math.abs(E[1]!.brg)).toBeCloseTo(Math.PI, 5);
  expect(E[0]!.brg).toBeCloseTo(Math.PI / 2, 5);
  // (the SA-6 guiding its missile at us: a launch, first; BANDIT 1's R-73 — infrared —: no launch heard)
  E = rwrScan([site, near, lock, away], [msl(2, "sam"), msl(3, "r73")], P, 3000);
  expect(E[0]!.name).toBe("SA-6");
  expect(E[0]!.mode).toBe("launch");
  expect(E.find((e) => e.name === "BANDIT 1")!.mode).toBe("track");
  // (under 150 m over the ground: the site does not track)
  expect(rwrScan([near], [], P, 100)[0]!.mode).toBe("search");
  expect(rwrSymbol(site)).toBe("11");
  expect(rwrSymbol({ kind: "ship", name: "Frigate 1" })).toBe("SH");
});

test("the JDAM's solution: guided onto an aim within reach, its time of fall; its reach along the line, none behind", () => {
  const gz = () => 0;
  const aim: V3 = [0, 8000, 0];
  const f = jdamFall(P, aim, gz);
  expect(f.inReach).toBe(true);
  expect(f.miss).toBeLessThan(5);
  expect(f.tof).toBeGreaterThan(20);
  expect(f.tof).toBeLessThan(60);
  const R = jdamReach(P, aim, gz);
  expect(R.rMin!).toBeLessThan(8000);
  expect(R.rMax!).toBeGreaterThan(8000);
  // (beyond its farthest: missed)
  expect(jdamFall(P, [0, R.rMax! * 1.2, 0], gz).inReach).toBe(false);
  expect(jdamFall(P, [0, R.rMax! * 0.97, 0], gz).inReach).toBe(true);
  // (higher, faster: farther)
  const hi = jdamReach({ ...P, p: [0, 0, 8000], v: [0, 280, 0] }, [0, 8000, 0], gz);
  expect(hi.rMax!).toBeGreaterThan(R.rMax!);
  // (behind the craft: out of reach whatever the range)
  expect(jdamReach(P, [0, -5000, 0], gz)).toEqual({ rMin: null, rMax: null });
});

test("the fusion's quality: more sensors and fresher, better; a carried-on track loses it with its age; the datalink alone capped", async () => {
  const { trackQuality, sourcesOf } = await import("../src/f35/fusion");
  const { SENSOR } = await import("../src/radar/picture");
  const radar = trackQuality(SENSOR.RADAR, "firm", 0);
  const fused = trackQuality(SENSOR.RADAR | SENSOR.EOTS | SENSOR.DATALINK, "firm", 0);
  expect(fused).toBeGreaterThan(radar);
  expect(fused).toBe(100);
  expect(trackQuality(SENSOR.RADAR, "coast", 20)).toBeLessThan(trackQuality(SENSOR.RADAR, "coast", 2));
  expect(trackQuality(SENSOR.DATALINK | SENSOR.TCAS | SENSOR.BRIEF, "datalink", null)).toBeLessThanOrEqual(60);
  expect(sourcesOf(SENSOR.RADAR | SENSOR.DAS | SENSOR.AIS)).toEqual(["R", "DAS", "AIS"]);
});

test("the defence: break into an infrared missile with flares; the beam nearer our heading with chaff against a radar one", async () => {
  const { defenseCue } = await import("../src/game/defense");
  const D = Math.PI / 180;
  // (heading north; an R-73 at 4 o'clock: break right, towards it, flares)
  const ir = defenseCue(120 * D, "ir", 0);
  expect(ir.kind).toBe("break");
  expect(ir.turn).toBe("R");
  expect(Math.round(ir.hdg / D)).toBe(120);
  expect(ir.text).toBe("BREAK R 120 · FLARES");
  // (an SA-11 dead ahead from 010: the beams 100 and 280 — the nearer to 030 is 100, right; chaff)
  const rd = defenseCue(10 * D, "radar", 30 * D);
  expect(Math.round(rd.hdg / D)).toBe(100);
  expect(rd.turn).toBe("R");
  expect(rd.cm).toBe("chaff");
  const rl = defenseCue(10 * D, "radar", 300 * D);
  expect(Math.round(rl.hdg / D)).toBe(280);
  expect(rl.turn).toBe("L");
});
