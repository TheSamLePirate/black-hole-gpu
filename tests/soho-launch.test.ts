// SOHO's launch about its pad (docs/PLAN-SOHO-AAA.md SO9): the pad fits the rocket and lets it go, its effects are a function of the date, its sound
// comes when it should — src/soho/pad36.ts, launch.ts.
import { beforeAll, describe, expect, test } from "bun:test";
import { dirToEarth, toEarth, toPad } from "../src/launch/sites";
import { flameLight, flameShape } from "../src/launch/fx";
import { PAD_36B, RADIUS, STATION, stationX } from "../src/soho/atlas";
import { FLOW_36, flames36, FX_TO, ground36, rocketOnPad, SohoEar, SohoLaunchFx } from "../src/soho/launch";
import {
  BASE_36,
  BOOM,
  DUCT,
  GROUND_36,
  LEVELS_36,
  MST_AT,
  overGround,
  pad36Dir,
  pad36Home,
  pad36Now,
  pad36Parts,
} from "../src/soho/pad36";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { setGeoid } from "../src/system/geoid-grid";
import { loadHeights } from "../src/system/heights-file";
import { addSohoOrbit, sceneOf } from "../src/system/soho";
import { addSohoAscent, LAUNCH_MS } from "../src/system/soho-launch";
import { M_METRES } from "../src/system/solar";

const ROOT = `${import.meta.dir}/..`;
beforeAll(async () => {
  setGeoid(await loadHeights("", async () => new Response(await Bun.file(`${ROOT}/assets/earth/geoid-egm2008-15.bin`).arrayBuffer())));
  try {
    addSohoOrbit(await Bun.file(`${ROOT}/assets/soho/orbit.bin`).arrayBuffer());
  } catch {
    // (already in: another test of the same run)
  }
  addSohoAscent(await Bun.file(`${ROOT}/assets/soho/ascent.bin`).arrayBuffer());
});
const off = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

describe("pad 36B", () => {
  test("its frame: right-handed, its ways at 28° and 118°, its origin where the rocket stands", () => {
    const F = pad36Now();
    const g = cartToGeodetic(WGS84_A, WGS84_F, F.o);
    expect((g.lat * 180) / Math.PI).toBeCloseTo(PAD_36B.lat, 7);
    const n = toEarth(F, [0, 1000, 0]);
    const h = cartToGeodetic(WGS84_A, WGS84_F, n as [number, number, number]);
    const az = (Math.atan2((h.lon - g.lon) * Math.cos(g.lat), h.lat - g.lat) * 180) / Math.PI;
    expect(Math.abs(az - 28)).toBeLessThan(0.3);
    const [E, N, U] = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ].map((v) => dirToEarth(F, v));
    const c = [E![1]! * N![2]! - E![2]! * N![1]!, E![2]! * N![0]! - E![0]! * N![2]!, E![0]! * N![1]! - E![1]! * N![0]!];
    expect(off(c, U!)).toBeLessThan(1e-9);
    // (and what the visit's eye stands on is the same place)
    const t = sceneOf(LAUNCH_MS - 60e3);
    expect(off(pad36Dir([0, 0, 1], t), rocketAxisHome(t))).toBeLessThan(1e-4);
  });
  const rocketAxisHome = (t: number) => {
    const a = pad36Home([0, 0, 0], t).X,
      b = pad36Home([0, 0, 1000], t).X;
    return b.map((x, i) => ((x - a[i]!) * M_METRES) / 1000);
  };
  test("the rocket stands on it: its engines over the deck, its emblem and its umbilicals' sides to theirs", () => {
    const R = rocketOnPad(pad36Now(), -30)!;
    expect(off(R.at, [0, 0, BASE_36 - stationX(0)])).toBeLessThan(0.02);
    expect(R.ax[0][2]).toBeGreaterThan(0.99999);
    // (the tower behind its umbilicals, along −n; the emblem along −e)
    expect(R.ax[2][1]).toBeLessThan(-0.999);
    expect(R.ax[1][0]).toBeLessThan(-0.999);
  });
  test("its arms reach the rocket's skin, and are clear of it as it leaves", () => {
    const tip = (t: number, k: number) => {
      const b = pad36Parts(t).filter((p) => p.id === "lc36-boom")[k]!;
      // (the mesh's −x is the way it is drawn along)
      return [0, 1, 2].map((i) => b.at[i]! - b.axes[0][i]! * BOOM.length);
    };
    for (const k of [0, 1]) {
      const p = tip(-5, k);
      expect(Math.abs(Math.hypot(p[0]!, p[1]!) - RADIUS.tank)).toBeLessThan(0.1);
      // (the Castors 2.8 m out: passed with a metre to spare)
      const q = tip(3, k);
      expect(Math.hypot(q[0]!, q[1]!)).toBeGreaterThan(RADIUS.srbAt + RADIUS.srb + 1);
    }
    // (one at the fairing's foot, one at the Centaur's: AMPG fig. 5-10)
    const at = BOOM.up.map((u) => u - BASE_36);
    expect(at[0]).toBeGreaterThan(STATION.fairing);
    expect(at[0]).toBeLessThan(STATION.cylinder + 0.2);
    expect(Math.abs(at[1]! - STATION.centaur)).toBeLessThan(1);
    expect(Math.hypot(DUCT.to[0], DUCT.to[1])).toBeCloseTo(RADIUS.fairing, 1);
    // (the rocket has not climbed past an arm still on it)
    expect(rocketOnPad(pad36Now(), 1)!.at[2] - BASE_36 + stationX(0)).toBeLessThan(2);
  });
  test("its parts: the duct gone with the rocket, the service tower clear of the flames", () => {
    expect(pad36Parts(-60).some((p) => p.id === "lc36-duct")).toBe(true);
    expect(pad36Parts(1).some((p) => p.id === "lc36-duct")).toBe(false);
    expect(MST_AT).toBeGreaterThan(80);
    expect(LEVELS_36.length).toBe(15);
    expect(LEVELS_36[14]).toBeCloseTo(49.53, 2);
  });
  test("an eye is kept over the ground, one over it is not moved", () => {
    const t = sceneOf(LAUNCH_MS);
    const put = (p: [number, number, number]) => {
      const X = pad36Home(p, t).X;
      return off(overGround(X, t), X) * M_METRES;
    };
    expect(put([60, 40, GROUND_36 - 10])).toBeCloseTo(11.7, 1);
    expect(put([60, 40, GROUND_36 + 2])).toBe(0);
    expect(put([0, -20, 0.5])).toBeCloseTo(1.2, 1);
  });
});

describe("its effects, a function of the date", () => {
  const F = () => pad36Now();
  test("jumped to, they are what playing to it gives", () => {
    const played = new SohoLaunchFx(F());
    for (let t = -20; t < 40; t += 1 / 60) played.at(t);
    const a = played.at(40)!;
    const b = new SohoLaunchFx(F()).at(40)!;
    expect(played.replays).toBe(1);
    const mid = (f: typeof a) => {
      const q = f.puffs;
      return [0, 1, 2].map((k) => q.reduce((s, x) => s + x.at[k]!, 0) / q.length);
    };
    expect(Math.abs(a.puffs.length - b.puffs.length)).toBeLessThan(0.02 * a.puffs.length);
    expect(off(mid(a), mid(b))).toBeLessThan(2);
    // (and again: the same to the last puff)
    const c = new SohoLaunchFx(F()).at(40)!;
    expect(c.puffs).toEqual(b.puffs);
    expect(c.trail).toEqual(b.trail);
  });
  test("gone back to, or past its end: flown again, or none", () => {
    const S = new SohoLaunchFx(F());
    S.at(30);
    const n = S.at(5)!.puffs.length;
    expect(S.replays).toBe(2);
    expect(new SohoLaunchFx(F()).at(5)!.puffs.length).toBe(n);
    expect(S.at(-300)).toBeNull();
    expect(S.at(FX_TO + 1)).toBeNull();
    // (held: nothing more is born)
    const b = S.at(12)!.puffs.length;
    expect(S.at(12)!.puffs.length).toBe(b);
  });
  test("a jump costs no frame its time", () => {
    const jump = () => {
      const t0 = performance.now();
      new SohoLaunchFx(F()).at(120);
      return performance.now() - t0;
    };
    // (a few milliseconds a minute: a wide margin for a busy machine — the best of five, the first pays the code's compilation)
    expect(Math.min(...Array.from({ length: 5 }, jump))).toBeLessThan(400);
  });
  test("what burns when, and where: under its nozzles, down on the pad, the Castors in their pairs", () => {
    const lit = (t: number) => flames36(F(), t).flames.map((f) => f.level > 0.02);
    expect(lit(-5)).toEqual([false, false, false, false, false, false, false]);
    expect(lit(-1)).toEqual([true, true, true, false, false, false, false]);
    expect(lit(2)).toEqual([true, true, true, true, false, true, false]);
    expect(lit(66)).toEqual([true, true, true, false, true, false, true]);
    expect(lit(200)).toEqual([false, false, true, false, false, false, false]);
    const f = flames36(F(), -1).flames[0]!;
    expect(f.at[2]).toBeCloseTo(BASE_36, 1);
    expect(f.dir[2]).toBeLessThan(-0.999);
    // (a Castor's fire: a fraction of a Shuttle booster's, more than a kerosene chamber's)
    const c = flames36(F(), 2).flames[3]!;
    expect(flameLight(c, 1)).toBeGreaterThan(flameLight(f, 1));
    expect(flameLight(c, 1)).toBeLessThan(flameLight({ ...c, kind: "srb" }, 1) / 5);
    expect(flameShape(c, 1).len).toBeLessThan(flameShape({ ...c, kind: "srb" }, 1).len / 2);
  });
  test("its smoke leaves by the bucket, to the north-north-east; nothing under the ground", () => {
    const S = new SohoLaunchFx(F());
    const fx = S.at(6)!;
    const north = fx.puffs.filter((q) => q.at[1] > 8).length,
      south = fx.puffs.filter((q) => q.at[1] < -8).length;
    expect(north).toBeGreaterThan(3 * south);
    expect(fx.lights().length).toBeGreaterThan(3);
    expect(ground36(0, -10)).toBe(0);
    expect(ground36(60, 0)).toBe(GROUND_36);
    expect(FLOW_36.srb.filter((v) => !v.hole).every((v) => v.dir[1] > 0)).toBe(true);
  });
});

describe("its sound (launch/sound.ts)", () => {
  test("late by its way: nothing at two kilometres while it is lit, then the roar from where it was", () => {
    const E = new SohoEar(pad36Now());
    const eye = [1450, 420, -3];
    const d = Math.hypot(...eye);
    let first = Number.NaN;
    for (let t = -6; t < 12; t += 0.05) {
      const h = E.at(t, eye);
      if (h && h.ssme > 0.02 && Number.isNaN(first)) first = t;
    }
    // (the engines lit from T−2.6 s)
    expect(first).toBeGreaterThan(-2.6 + d / 350);
    expect(first).toBeLessThan(-1.2 + d / 330);
  });
  test("set down in the middle of the flight it hears what is on its way, and no old bang", () => {
    const E = new SohoEar(pad36Now());
    const h = E.at(20, [1450, 420, -3])!;
    expect(h.srb).toBeGreaterThan(0.05);
    expect(h.lag).toBeGreaterThan(3);
    expect(h.bangs).toEqual([]);
    expect(E.at(1000, [0, 0, 0])).toBeNull();
  });
  test("beside it as it climbs: heard with it, low where the air is gone; its solids' fall a bang", () => {
    const E = new SohoEar(pad36Now());
    const by = (t: number) => rocketOnPad(pad36Now(), t)!.at.map((x, i) => x + (i === 0 ? 90 : 0));
    const kinds: string[] = [];
    let low = 1;
    for (let t = 70; t < 80; t += 0.05) for (const b of E.at(t, by(t))!.bangs) kinds.push(b.kind);
    for (let t = 200; t < 201; t += 0.1) low = E.at(t, by(t))!.ssme;
    expect(kinds).toEqual(["separation"]);
    expect(low).toBeGreaterThan(0);
    expect(low).toBeLessThan(0.05);
    expect(toPad(pad36Now(), toEarth(pad36Now(), [1, 2, 3]))[2]).toBeCloseTo(3, 6);
  });
});
