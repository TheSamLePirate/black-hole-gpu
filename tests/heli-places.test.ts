import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { putDeck } from "../src/controller/carriers";
import { heliLoss } from "../src/controller/heliflight";
import { CARRIER, readDeck } from "../src/game/carrier";
import { ourGroundPose } from "../src/game/place";
import { heliApi } from "../src/heli/api";
import { t } from "../src/i18n";
import { geoidN, geoidUnder } from "../src/system/geoid";
import type { Vec3 } from "../src/math/vec3";
import { setGroundRelief } from "../src/system/our-surface";
import { setNearBuildingsSolids } from "../src/system/scenery-contact";
import { flight, resetFlights, type Run } from "./helpers/flight";

// H6 (docs/PLAN-NAVETTE-HELICOPTERES.md), in the game: where the H145 lands by itself — a roof, a ship under way, beside what stands there —,
// what it flies over, the water with its floats and without. The buildings through the mesh cells' solids, the ship the carriers' own.
// (a guard against a hang, not a speed: 10 to 30 s of computing, over a minute on a Mac shared by five sessions — 29 Dec 2026)
setDefaultTimeout(180_000);
const LAND = { lat: 34.905, lon: -117.884 };
const SEA = { lat: 42.6, lon: 6.1 };
const GROUND = 702;
const M = 111_195;
afterAll(() => {
  resetFlights();
  setGroundRelief("earth", null);
  setNearBuildingsSolids(null);
});
afterEach(() => setNearBuildingsSolids(null));
beforeAll(async () => putDeck("ford", readDeck(await Bun.file("assets/carriers/ford.deck.bin").arrayBuffer())));

type Block = [x0: number, y0: number, x1: number, y1: number, bottom: number, top: number];
/** buildings about a place, metres east and north of it, heights over the ground */
function build(at: { lat: number; lon: number }, blocks: Block[]) {
  const leaves = blocks.map(([x0, y0, x1, y1, bottom, top]) => ({
    seg: Float32Array.of(...[x0, y0, x1, y0], ...[x1, y0, x1, y1], ...[x1, y1, x0, y1], ...[x0, y1, x0, y0]),
    bottom: GROUND + bottom,
    top: GROUND + top,
  }));
  setNearBuildingsSolids(() => [{ origin: at, leaves }]);
}
let said: string[] = [];
function taken(at: { lat: number; lon: number }, ground: (q: Vec3) => number) {
  resetFlights();
  setGroundRelief("earth", ground);
  const g = ourGroundPose("earth", at.lat, at.lon, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  said = [];
  run.c.onPilotMessage = (m) => void said.push(m);
  run.fly(0.1);
  const api = heliApi(run.c);
  expect(api.fly()).toBeNull();
  return { run, api };
}
const until = (run: Run, s: number, done: () => boolean) => {
  let k = 0;
  while (k < s && !done()) {
    run.fly(1);
    k++;
  }
  return k;
};
const off = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) =>
  Math.hypot((a.lat - b.lat) * M, (a.lon - b.lon) * M * Math.cos((b.lat * Math.PI) / 180));

describe("over the land", () => {
  const there = { lat: LAND.lat + 1500 / M, lon: LAND.lon };
  const go = (blocks: Block[]) => {
    const w = taken(LAND, () => GROUND);
    build(there, blocks);
    w.api.go({ ...there, name: "THERE", land: true });
    let low = Number.POSITIVE_INFINITY;
    until(w.run, 160, () => {
      const S = w.api.state()!;
      if (S.go && S.go.dist < 1100) low = Math.min(low, S.agl);
      return !S.go || !!S.lost;
    });
    w.run.fly(2);
    return { ...w, S: w.api.state()!, low };
  };
  test("a wide roof: down on it, at the place asked", () => {
    const { S } = go([[-15, -15, 15, 15, -2, 22]]);
    expect([S.lost, S.onGround, S.on]).toEqual([null, true, "roof"]);
    expect(S.h - GROUND).toBeWithin(22, 24);
    expect(S.agl).toBeWithin(-0.1, 0.1);
    expect(off(S, there)).toBeLessThan(2.5);
    expect(said).toContain("Landed at THERE");
  });
  test("a mast there: beside it, said so, its rotor clear", () => {
    const { S } = go([[-0.3, 2, 0.3, 2.6, 0, 14]]);

    expect([S.lost, S.on]).toEqual([null, "ground"]);
    expect(off(S, there)).toBeWithin(5.5, 16);
    expect(said.some((x) => x.startsWith("Something stands there"))).toBe(true);
  });
  test("nothing but masts: it stays over them, and says it", () => {
    const wood = Array.from({ length: 20 * 20 }, (_, k): Block => {
      const x = 6 * ((k % 20) - 10),
        y = 6 * (Math.floor(k / 20) - 10);
      return [x, y, x + 0.4, y + 0.4, 0, 9];
    });
    const { S, run, api } = go(wood);
    expect([S.lost, S.onGround]).toEqual([null, false]);
    expect(said).toContain("No clear place to land there: over it, the hover held");
    run.fly(10);
    expect(api.state()!.agl).toBeGreaterThan(9);
  });
  test("a tower on the way is flown over", () => {
    const { S, low } = go([[-20, -420, 20, -380, 0, 130]]);
    expect([S.lost, S.on]).toEqual([null, "ground"]);
    expect(low).toBeLessThan(1);
  });
  test("its protections on, a wall ahead: over it by itself, untouched", () => {
    const { run, api } = taken(LAND, () => GROUND);
    build(there, [[-60, 10, 60, 30, 0, 60]]);
    api.air({ lat: there.lat - 300 / M, lon: there.lon, h: GROUND + 30, hdg: 0, speed: 30 });
    let acted = false,
      most = 0;
    until(run, 25, () => {
      const N = api.state()!;
      acted ||= N.shield;
      most = Math.max(most, N.h - GROUND);
      return !!N.lost || N.lat > there.lat + 80 / M;
    });
    expect([api.state()!.lost, acted]).toEqual([null, true]);
    expect(most).toBeGreaterThan(62);
  });
  test("flown into a wall, its protections off: lost, and what it struck is said", () => {
    const { run, api } = taken(LAND, () => GROUND);
    run.s.heliProtect = false;
    build(there, [[-60, 10, 60, 30, 0, 60]]);
    api.air({ lat: there.lat - 200 / M, lon: there.lon, h: GROUND + 30, hdg: 0, speed: 30 });
    until(run, 20, () => !!api.state()!.lost);
    expect(api.state()).toMatchObject({ lost: "rotor", struck: "structure", engines: [false, false] });
    expect(heliLoss(run.c.heliRun!.flight)).toBe("The main rotor struck a structure");
    expect(run.c.airFlight.failure).toBe("The main rotor struck a structure");
  });
});

describe("at sea", () => {
  const D = Math.PI / 180;
  const sea = (q: Vec3) => geoidUnder(q);
  let w: ReturnType<typeof taken>;
  beforeEach(() => {
    w = taken(SEA, sea);
  });
  test("taken there, it hovers over it", () => {
    const S = w.api.state()!;
    expect([S.wet, S.onGround]).toEqual([true, false]);
    expect(S.h - geoidN(SEA.lat * D, SEA.lon * D)).toBeWithin(10, 17);
    w.run.fly(5);
    expect(w.api.state()!.lost).toBeNull();
    expect(w.api.relaunch()).toBe(t("Water there: the helicopter hovers over it"));
  });
  const down = () => {
    w.api.ap({ vs: -1.5 });
    w.api.ap({ vs: null });
    w.run.c.codes.clear();
    w.run.c.keys.add("ArrowDown");
    until(w.run, 40, () => !!w.api.state()!.lost || w.api.state()!.onGround);
    w.run.c.keys.clear();
    w.run.fly(4);
    return w.api.state()!;
  };
  test("no floats: it goes under, and that is said", () => {
    const S = down();
    expect(S.struck).toBe("water");
    expect(w.run.c.airFlight.failure).toBe("It went under: its floats were not out");
  });
  test("armed, they go off by themselves on the water: afloat", () => {
    expect(w.api.floats()).toBe("The floats are not armed: their switch first");
    w.api.switch("floats", 1);
    const S = down();
    expect([S.lost, S.on, S.floats]).toEqual([null, "water", 1]);
    expect(said).toContain("Emergency floats out");
    expect(w.api.floats()).toBe("Its floats are out: folded again on the ground only");
  });
  test("by hand, under 150 km/h only", () => {
    w.api.switch("floats", 1);
    w.api.air({ lat: SEA.lat, lon: SEA.lon, h: 300, speed: 55 });
    w.run.fly(0.2);
    expect(w.api.floats()).toBe("The floats: under 150 km/h only");
    w.api.air({ lat: SEA.lat, lon: SEA.lon, h: 300, speed: 20 });
    w.run.fly(0.2);
    expect(w.api.floats()).toBe("Emergency floats out");
    w.run.fly(2);
    expect(w.api.state()!.floats).toBe(1);
  });
  test("onto a carrier under way: it lands on its deck, rides it, is set there again by ⇧X", () => {
    expect(w.api.ship()).toBe("No carrier at sea: send one first");
    w.run.c.seaHs = 1.5;
    w.run.c.carrierSpawn("ford", { lat: SEA.lat + 2500 / M, lon: SEA.lon + 0.01, heading: 70, speed: 12, seed: 3 });

    w.run.fly(0.2);
    expect(w.api.land()).toContain(CARRIER.ford.name);
    until(w.run, 240, () => !w.api.state()!.go || !!w.api.state()!.lost);
    w.run.fly(3);
    const a = w.api.state()!;

    expect([a.lost, a.onGround, a.on]).toEqual([null, true, "deck"]);
    w.run.fly(20);
    const b = w.api.state()!;
    expect([b.lost, b.on]).toEqual([null, "deck"]);
    expect(off(a, b)).toBeWithin(230, 250);
    expect(Math.hypot(b.ahead, b.right)).toBeLessThan(0.1);
    // (set on it by the carrier tool: ⇧X there again, wherever it now is)
    w.run.c.carrierLand("ford");
    w.run.fly(8);
    w.api.takeoff();
    until(w.run, 20, () => !w.api.state()!.go);
    expect(w.api.state()!.onGround).toBe(false);
    expect(w.api.relaunch()).toBe(t("The helicopter set down again on the ship"));
    w.run.fly(2);
    expect(w.api.state()).toMatchObject({ lost: null, on: "deck" });
  });
});
