// The Space Shuttle's launch aborts (docs/PLAN-NAVETTE-HELICOPTERES.md, N6f): their equations alone (src/shuttle/aborts.ts), what two engines
// allow and when, what is refused, a low orbit, a save on the way back. The two that land are flown in shuttle-aborts-landing.test.ts.
import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { captureCraft, checkCraft, restoreCraft } from "../src/controller/craftsave";
import { place } from "../src/controller/ascent";
import { fleet } from "../src/fleet";
import { overGround } from "../src/game/tools";
import { M_SECONDS } from "../src/units";
import { ATO, acrossSpeed, backSpeed, cutLow, leftAt, type Out, RTLS, steerBack } from "../src/shuttle/aborts";
import { MASS, type State } from "../src/shuttle/ascent";
import { medsData } from "../src/shuttle/du/data";
import { MedsPages } from "../src/shuttle/du/pages";
import { launched } from "./helpers/climb";
import { resetFlights } from "./helpers/flight";

setDefaultTimeout(180_000);
afterAll(resetFlights);
const RE = 6_373_300;

/** its displays' climb, every figure a number */
const shown = (run: ReturnType<typeof launched>, mode: number) => {
  const d = medsData(run.c, run.s, {}, pages, new Date(0), { mode, elevon: [0, 0], flap: 34, rudder: 0, brakeCmd: 0, orbit: null })!;
  const K = d.climb!;
  for (const [k, v] of Object.entries(K)) if (typeof v === "number" && !Number.isFinite(v)) throw new Error(`${k} ${v}`);
  return K;
};
const pages = new MedsPages();

test("its displays: the count, the boosters, the engines to the way they see, a return to Kennedy with its distance and its speed", async () => {
  const run = launched();
  const { c } = run;
  let K = shown(run, 101);
  expect([K.stage, K.t < 0, K.altNm > 90]).toEqual(["pad", true, true]);
  await run.at(60);
  K = shown(run, 102);
  expect(K.stage).toBe("boosters");
  // (NASA's reference at 60 s: 1 330 ft/s, 36 000 ft)
  expect(K.vrel).toBeWithin(1150, 1500);
  expect(K.h).toBeWithin(30_000, 42_000);
  expect(K.vi).toBeGreaterThan(K.vrel);
  await run.at(200);
  K = shown(run, 103);
  expect(K.stage).toBe("engines");
  const end = K.ahead.at(-1)!;
  expect(end[0]).toBeWithin(25_000, 26_500);
  expect(end[1]).toBeWithin(330_000, 400_000);
  expect(K.back).toBeNull();
  c.ascentOut(1);
  c.ascentAbort("rtls");
  run.fly(2);
  K = shown(run, 601);
  expect(K.out).toEqual([1]);
  expect(K.abort?.mode).toBe("rtls");
  expect(K.back!.v).toBeLessThan(-3000);
  expect(K.back!.nm).toBeGreaterThan(80);
  expect(c.orbiter.rtls).toBe(true);
  resetFlights();
});

describe("the equations", () => {
  test("the speed the glide needs grows with the way back; the way across with the speed at the cut-off", () => {
    expect(backSpeed(470e3)).toBe(2000);
    expect(backSpeed(300e3)).toBeLessThan(backSpeed(500e3));
    expect(backSpeed(0)).toBeGreaterThanOrEqual(600);
    expect(acrossSpeed(5370e3)).toBe(6900);
    expect(acrossSpeed(4e6)).toBeLessThan(acrossSpeed(7e6));
    expect(acrossSpeed(1e8)).toBe(7300);
  });
  // (1.7 km/s out, 85 km up, 310 km down: where a launch with an engine lost early turns about)
  const out = (over: Partial<State> = {}, d = 310e3): Out => ({
    s: { r: RE + 87e3, vr: -30, vt: 1977, m: 520e3, ...over },
    d,
    ground: 290,
  });
  const two = { power: 109, n: 2 };
  test("the way back found from cold: at 70 km, climbing 60 m/s, at the speed its distance asks; none from too far, too fast", () => {
    const g = steerBack(out(), { a: 0.6, b: -0.001, left: 0 }, two, RE + RTLS.h);
    expect(g.ok).toBe(true);
    expect(g.left).toBeWithin(300, 400);
    expect(g.burnt).toBeWithin(300e3, 400e3);
    // (twice as far out, twice as fast: more than a full tank)
    const far = steerBack(out({ vt: 4500 }, 900e3), { a: 0.6, b: -0.001, left: 0 }, two, RE + RTLS.h);
    expect(far.ok && far.burnt < 400e3).toBe(false);
  });
  test("what a burn leaves in the tank: less from slower, none when the speed is out of reach", () => {
    const s: State = { r: RE + 100e3, vr: 300, vt: 3500, m: 420e3 };
    const to = cutLow(RE + 110e3, 6_378_137);
    const g = { a: 0.3, b: -0.0008, left: 0 };
    const prop = 295e3;
    const left = leftAt(s, to, g, two, prop);
    expect(left).toBeWithin(0, prop - MASS.left);
    expect(leftAt({ ...s, vt: 3300 }, to, g, two, prop)).toBeLessThan(left);
    expect(leftAt({ ...s, vt: 500 }, to, g, two, prop)).toBeLessThan(0);
  });
});

describe("on the real controller", () => {
  test("the windows open and shut on the clock: across, back no longer, a low orbit, the orbit wanted — told once each", async () => {
    const w = launched();
    const { c } = w;
    expect(c.ascentAbort("rtls")).toMatch(/not climbing|pas en montée/);
    expect(c.padDo("engine-out")).toMatch(/not running|ne tournent pas/);
    const when: Record<string, number> = {};
    await w.on(400, () => {
      const n = c.ascentNow();
      if (n?.able) {
        if (n.able.tal) when.tal ??= n.t;
        if (!n.able.rtls) when.back ??= n.t;
        if (n.able.ato) when.ato ??= n.t;
        if (n.able.meco) when.meco ??= n.t;
      }
      return (n?.t ?? 0) > 300;
    });
    console.log(`    ${JSON.stringify(when)}`);
    // (as the real calls: across from the boosters' end or soon after; « negative return » about four minutes; an orbit after it)
    expect(when.tal).toBeWithin(123, 160);
    expect(when.ato).toBeWithin(200, 260);
    expect(when.back).toBeWithin(230, 290);
    expect(when.meco).toBeWithin(when.ato!, 300);
    const told = ["Atlantic abort", "low orbit: two", "negative return", "press to MECO"].map((x) =>
      w.radio.filter((m) => m.toLowerCase().includes(x.toLowerCase())),
    );
    expect(told.map((x) => x.length)).toEqual([1, 1, 1, 1]);
    // (too late: refused, nothing changed)
    expect(c.padDo("abort-rtls")).toMatch(/too far|trop loin/);
    expect(c.ascent!.abort).toBeNull();
    // (one engine lost, the two others go on to the orbit, their flames two)
    expect(c.padDo("engine-out")).toMatch(/Left|gauche/);
    // (looked at again at the next frame, not at its time; told once: the power up, then the orbit still theirs)
    expect(c.ascent!.next).toBe(0);
    expect(c.ascentOut(1)).toMatch(/already|déjà/);
    await w.on(3, () => false);
    const once = (x: RegExp) => w.radio.filter((m) => x.test(m)).length;
    expect([once(/109 percent\.?$/), once(/two others take you to your orbit/), once(/Return to the launch site/)]).toEqual([1, 1, 0]);
    expect(c.ascent!.chosen).toBe(true);
    const out = new Float32Array(5);
    c.ascentLevels(out);
    expect([...out].map((x) => x > 0)).toEqual([true, false, true, false, false]);
    expect(c.ascentNow()).toMatchObject({ engineOut: 1, abort: null });
    expect(await w.on(400, () => c.ascent?.cut != null)).toBe(true);
    expect(c.ascent!.now.apo / 1e3).toBeWithin(285, 315);
    expect(c.ascent!.abort).toBeNull();
    resetFlights();
  });

  test("the hour changed in mid-climb: the same flight over the same ground, to the same orbit", async () => {
    const w = launched();
    const { c } = w;
    await w.at(127);
    const was = c.ascentNow()!,
      gone = c.loose.map((q) => Math.hypot(...q.x));
    const t0 = c.nowTime();
    const over = overGround(c, "earth", t0)!;
    c.time = t0 + (6 * 3600) / M_SECONDS;
    c.shipTime = Number.NaN;
    over(c.time);
    c.sync();
    await w.on(1 / 30, () => false);
    const n = c.ascentNow()!;
    expect(Math.abs(n.height - was.height)).toBeLessThan(100);
    expect(Math.abs(n.speed - was.speed)).toBeLessThan(5);
    expect(c.loose.length).toBe(2);
    c.loose.forEach((q, i) => expect(Math.abs(Math.hypot(...q.x) - gone[i]!)).toBeLessThan(100));
    // (the pieces still beside it, not where the Earth was six hours before)
    const here = place(c)!;
    for (const q of c.loose) expect(Math.hypot(...q.x.map((x, i) => x - here.x[i]!))).toBeLessThan(3000);
    expect(await w.on(500, () => c.ascent?.cut != null)).toBe(true);
    expect(c.ascent!.now.apo / 1e3).toBeWithin(290, 310);
    expect(c.ascentNow()!.tank).toBeGreaterThan(0.01);
    resetFlights();
  });

  test("an engine lost after four minutes: a low orbit by itself, the tank not dry, then rounded off", async () => {
    const w = launched();
    const { c } = w;
    await w.at(245);
    c.ascentOut(0);

    await w.on(3, () => !!c.ascent!.abort);
    expect(c.ascentNow()).toMatchObject({ engineOut: 0, abort: { mode: "ato", site: null }, altKm: 195 });
    expect(c.ascent).toMatchObject({ periKm: ATO.periKm, chosen: true });

    await w.on(3, () => false);
    expect(w.radio.filter((m) => /abort to orbit: a low one/i.test(m)).length).toBe(1);
    // (bound for the station before: no longer)
    c.toStation = true;
    // (the abort under way, and the engines cut: what is refused then)
    expect(c.padDo("abort-ato")).toMatch(/already|déjà/);
    expect(await w.on(500, () => c.ascent?.cut != null)).toBe(true);
    expect(c.ascentNow()!.tank).toBeGreaterThan(0.001);
    expect(c.padDo("abort-tal")).toMatch(/already cut|déjà éteints/);
    expect(await w.on(200, () => !c.ascent && w.msgs.some((m) => /^(Circular:|Circulaire)/.test(m)))).toBe(true);
    expect(c.toStation).toBe(false);
    const said = w.msgs.find((m) => /^(Circular:|Circulaire)/.test(m))!;
    const [lo, hi] = [.../(\d+) × (\d+)/.exec(said)!].slice(1).map(Number) as [number, number];
    expect(lo).toBeWithin(185, 200);
    expect(hi).toBeWithin(190, 205);
    expect(w.seen.g).toBeLessThan(3.05);
    resetFlights();
  });

  test("nothing left to choose: said; across: into the plane of its runway", async () => {
    const w = launched();
    const { c } = w;
    await w.at(200);
    const N = [...c.ascent!.N];
    expect(c.padDo("abort-tal")).toMatch(/Atlantic|Atlantique/);
    expect(c.ascent).toMatchObject({ next: 0, chosen: true });
    const turned = Math.acos(
      Math.min(
        1,
        N.reduce((a, x, i) => a + x * c.ascent!.N[i]!, 0),
      ),
    );
    expect(turned).toBeWithin(1e-4, 0.2);
    resetFlights();

    const w2 = launched();
    await w2.at(200);
    // (its tank leaking: too little left for any of them)
    fleet.stack!.tank = MASS.left + 20_000;
    w2.c.ascentOut(1);
    await w2.on(2, () => false);

    expect(w2.c.ascent!.abort).toBeNull();
    expect(w2.radio.filter((m) => /no abort reaches a runway/i.test(m)).length).toBe(1);
    resetFlights();
  });

  test("lost under the boosters: they are waited for, across refused till then; the return saved in its turn and taken up again", async () => {
    const w = launched();
    const { c } = w;
    await w.at(60);
    c.ascentOut(2);
    expect(w.radio.filter((m) => /Return to the launch site once the boosters are gone/.test(m)).length).toBe(1);
    expect(c.padDo("abort-tal")).toMatch(/boosters/);
    // (the crew's own choice, armed at once)
    expect(c.padDo("abort-rtls")).toMatch(/Kennedy/);
    expect(c.ascentNow()).toMatchObject({ stage: "boosters", abort: { mode: "rtls", leg: "out" } });
    expect(await w.on(400, () => c.ascent?.abort?.leg === "back")).toBe(true);
    expect(c.ascent!.t).toBeWithin(300, 400);
    // (turned about: the push backwards, the crew heads up)
    expect(c.ascent!.th).toBeWithin(1.9, 2.4);
    expect(c.padDo("abort-tal")).toMatch(/way back|retour/);
    // (its push turning on between two looks; what else it could do looked at no more)
    const { able } = c.ascent!,
      { a, left } = c.ascent!.abort!.steer;
    c.ascent!.next = c.ascent!.t + 5;
    await w.on(1, () => false);
    expect(c.ascent!.abort!.steer.left).toBeCloseTo(left - 1, 1);
    expect(c.ascent!.abort!.steer.a).not.toBe(a);
    await w.on(6, () => false);
    expect(c.ascent!.able).toBe(able);
    const saved = checkCraft(JSON.parse(JSON.stringify(captureCraft(c))))!;
    expect(saved.ascent).toMatchObject({ out: { engine: 2 }, abort: { mode: "rtls", leg: "back" } });
    const { t, N } = c.ascent!;
    c.ascent = null;
    fleet.stack = null;
    restoreCraft(c, saved);
    expect(c.ascent).toMatchObject({ t, out: { engine: 2 }, abort: { mode: "rtls", leg: "back" } });
    expect((c.ascent as unknown as { abort: { site: { name: string } } }).abort.site.name).toContain("Kennedy");
    expect(c.ascent!.N).toEqual(N);
    await w.on(10, () => false);
    expect(c.ascent!.steer.a).toBeWithin(1, 3);
    // (a save that names no abort of ours, or no runway: refused)
    for (const bad of [
      { mode: "moon", leg: "out", site: null },
      { mode: "aoa", leg: "out", site: null },
      { mode: "tal", leg: "out", site: "Nowhere" },
      { mode: "ato", leg: "out", site: "Zaragoza" },
      { mode: "rtls", leg: "home", site: saved.ascent!.abort!.site },
    ])
      expect(checkCraft({ ...saved, ascent: { ...saved.ascent, abort: bad } })).toBeNull();
    resetFlights();
  });
});
