import { afterAll, describe, expect, test } from "bun:test";
import { beamUniform, type CraftBeam, craftBeamsShader, MAX_BEAMS, turnBeam } from "../src/craft-beams";
import { heliApi } from "../src/heli/api";
import { CABLE_R, type Hung, hungNow, hungWay } from "../src/heli/hung";
import { HOOK, LOADS } from "../src/heli/line";
import { ourGroundPose } from "../src/game/place";
import { t } from "../src/i18n";
import { setGroundRelief } from "../src/system/our-surface";
import { VESSELS } from "../src/vessels";
import { flight, resetFlights } from "./helpers/flight";

// H5 (docs/PLAN-NAVETTE-HELICOPTERES.md): the craft's beams as the shader reads them, the searchlight turned at its motors' pace; what hangs and
// what lies placed in the craft's frame, wherever it turns.
afterAll(() => {
  resetFlights();
  setGroundRelief("earth", null);
});

describe("the beams", () => {
  const beam = (reach: number): CraftBeam => ({ p: [1, 2, 3], d: [0, 0, 1], cone: 0.99, reach });
  const V = {
    up: [0, 1, 0] as [number, number, number],
    runway: null,
    fov: 60,
    light: 2,
    haze: 1e-4,
    mPerM: 1476,
    own: { rect: [5, 6, 7, 8] },
    depthSize: [800, 450] as [number, number],
  };
  test("their uniform is the shader's, field by field; four at the most", async () => {
    const wgsl = await Bun.file("src/shaders/craft-beams.wgsl").text();
    expect(wgsl).toContain(`beams: array<Beam, ${MAX_BEAMS}>`);
    const vec4s = (name: string) => (new RegExp(`struct ${name} \\{([^}]*)\\}`).exec(wgsl)![1]!.match(/: vec4f/g) ?? []).length;
    const u = beamUniform({ ...V, beams: [1, 2, 3, 4, 5].map((k) => beam(100 * k)) }, 2);
    expect(u.length).toBe(4 * (vec4s("U") + MAX_BEAMS * vec4s("Beam")));
    expect([...u.subarray(0, 2)]).toEqual([800, 450]);
    expect(u[2]).toBeCloseTo(2 * Math.tan(Math.PI / 6), 5);
    expect([u[4], u[5], u[6]]).toEqual([1476, 2, 4]);
    expect([...u.subarray(16, 28)].every((x) => x === 0)).toBe(true); // (no runway about: half its width 0, no paint looked for)
    expect([...u.subarray(28, 36)].map((x) => Math.round(x * 100) / 100)).toEqual([1, 2, 3, 100, 0, 0, 1, 0.99]);
    expect(u[28 + 8 * 3 + 3]).toBe(400);
  });
  test("the runway about, field by field; its paint the tracer's own, not the stand-in", () => {
    const runway = { along: [0, 0, 1], across: [1, 0, 0], eye: [250, -3], len: 3000, halfWidth: 22.5, number: 24, dry: 0.5 } as const;
    const u = beamUniform({ ...V, runway: { ...runway, along: [0, 0, 1], across: [1, 0, 0], eye: [250, -3] }, beams: [] }, 2);
    expect([...u.subarray(16, 28)]).toEqual([0, 0, 1, 250, 1, 0, 0, -3, 3000, 22.5, 24, 0.5]);
    const code = craftBeamsShader();
    expect(code.match(/fn runwayPaint\(/g)?.length).toBe(1);
    for (const f of ["designation", "digitPaint", "bandCover", "stripeCover"]) expect(code).toContain(`fn ${f}(`);
    expect(code).not.toContain("BEGIN_RUNWAY_PAINT");
  });
  test("turned to where it is asked, no faster than its motors", () => {
    let d: [number, number, number] = [0, 0, 1];
    d = turnBeam(d, [1, 0, 0], 0.1, 1);
    expect(Math.acos(d[2])).toBeWithin(0.05, 0.13);
    for (let k = 0; k < 40; k++) d = turnBeam(d, [1, 0, 0], 0.1, 1);
    expect(d[0]).toBeCloseTo(1, 6);
    expect(turnBeam(d, d, 1)).toEqual(d);
  });
});

describe("what hangs, in the craft's frame", () => {
  const flown = () => {
    resetFlights();
    setGroundRelief("earth", () => 702);
    const g = ourGroundPose("earth", 34.905, -117.884, 0);
    const R = flight({ ...g, landed: g.landed }, false, "f35");
    R.c.onJetStart = () => {};
    R.s.wind = 0;
    R.fly(0.1);
    const api = heliApi(R.c);
    api.fly();
    api.air({ lat: 34.905, lon: -117.884, h: 713, hdg: 40, speed: 0 });
    return { R, api, run: R.c.heliRun! };
  };
  const one = (L: Hung[], id: string) => L.find((x) => x.id === id)!;
  const len = (v: readonly number[]) => Math.hypot(...v);
  test("the arm always; the cable from the hook to the load, as thin as it is; let go, no cable; lost, nothing", () => {
    const { R, api, run } = flown();
    expect(hungNow(run).map((x) => x.id)).toEqual(["heli-hoist"]);
    expect(hungWay(run)).toBeNull();
    api.hook("crate");
    api.ap({ crht: 25 });
    R.fly(12);
    const L = hungNow(run);
    const cable = one(L, "heli-cable"),
      crate = one(L, "heli-crate");
    expect(cable.p[1]).toBeCloseTo(HOOK.at[2] + VESSELS.h145.com[1], 6);
    // (its far end is the crate's ring)
    for (let k = 0; k < 3; k++) expect(cable.p[k]! - cable.y[k]!).toBeCloseTo(crate.p[k]!, 6);
    expect([len(cable.x), len(cable.z)].map((x) => x / CABLE_R)).toEqual([expect.closeTo(1, 6), expect.closeTo(1, 6)]);
    expect(len(cable.y)).toBeWithin(HOOK.line, HOOK.line + 0.4);
    expect([len(crate.x), len(crate.y), len(crate.z)].map((x) => Math.round(x * 1e6) / 1e6)).toEqual([1, 1, 1]);
    // (the searchlight's way: down, about under it)
    const w = hungWay(run)!;
    expect([len(w), w[1] < -0.7]).toEqual([expect.closeTo(1, 6), true]);
    api.drop();
    expect(one(hungNow(run), "heli-cable")).toBeUndefined();
    R.fly(6);
    const lying = one(hungNow(run), "heli-crate");
    // (on the ground under it: its ring over its foot)
    expect(lying.p[1]).toBeWithin(-26 + LOADS.crate.foot, -20 + LOADS.crate.foot);
    run.flight.lost = "ground";
    expect(hungNow(run)).toEqual([]);
  });
  test("its searchlight: lit, out, asked twice the same, out with its current", () => {
    const { R, api } = flown();
    const on = t("Searchlight on: it looks where you look, or at what hangs");
    expect([api.search(), api.search(true), api.state()!.search]).toEqual([on, on, true]);
    expect([api.search(false), api.search(false)]).toEqual([t("Searchlight off"), t("Searchlight off")]);
    api.search(true);
    for (const k of ["battery", "generator1", "generator2"] as const) api.switch(k, 0);
    R.fly(3);
    expect(api.state()!.search).toBe(false);
    expect(api.search(true)).toBe(t("The searchlight: no current"));
  });
});
