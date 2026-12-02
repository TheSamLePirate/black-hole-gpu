import { describe, expect, test } from "bun:test";
import {
  AIRPORT_SHOTS,
  type AirportShot,
  AirportDirector,
  autoShot,
  framedTogether,
  framing,
  type Lander,
  type RunwayWay,
} from "../src/cine/airport";
import { add3, dot3, len3, scale3, sub3, unit3, type V3 } from "../src/cine/rig";
import {
  AirportSequence,
  nextMovement,
  criticalMovement,
  type Arrival,
  arrivalsOf,
  departuresOf,
  etaOf,
  movementsOf,
} from "../src/controller/airportview";
import type { TrafficCraft } from "../src/controller/traffic";

// The airport view (docs/PLAN-AEROPORT-AAA.md V1–V2): its director films an airliner landing — every frame the
// aircraft in the frame, the shots held three seconds at least, Auto's phases in their order (the tower far out, the
// chase on final, the threshold on short final, the touchdown zone, the chase rolling out), the ground cameras on one
// side of the runway —; its arrivals, those lined up on final or rolling out, by their seconds to touchdown.

const D = Math.PI / 180;
/** a runway landing east at 0° N 0° E (its threshold on the equator), 3 km long: up x, east y, north z */
const W: RunwayWay = { o: [6_378_137, 0, 0], d: [0, 1, 0], r: [0, 0, -1], up: [1, 0, 0], len: 3000, name: "TEST 09" };
const place = (a: number, c: number, h: number): V3 => add3(add3(add3(W.o, W.d, a), W.r, c), W.up, h);

/** An A320 on a 3° final at 70 m/s, its touchdown 400 m past the threshold at t = 0, braking at 2.6 m/s² after. */
function lander(t: number): Lander {
  const gs = 70,
    k = Math.tan(3 * D);
  let a: number, h: number, v: number, vs: number;
  if (t < 0) {
    a = 400 + gs * t;
    h = -gs * t * k;
    v = gs;
    vs = -gs * k;
  } else {
    const tt = Math.min(t, gs / 2.6);
    a = 400 + gs * tt - 1.3 * tt * tt;
    h = 0;
    v = Math.max(gs - 2.6 * t, 0);
    vs = 0;
  }
  const p = place(a, 0, h + 3.9);
  return {
    p,
    v: add3(scale3(W.d, v), W.up, vs),
    fwd: W.d,
    up: W.up,
    right: W.r,
    len: 37.6,
    gnd: t >= 0,
    over: h,
    eta: -t,
  };
}

describe("the airport's director", () => {
  test("the lens frames the aircraft: its length a share of the field, within limits", () => {
    expect(framing(37.6, 1000, 0.5, 1, 60)).toBeCloseTo((2 * Math.atan(37.6 / 1000)) / D, 3);
    expect(framing(37.6, 1e6, 0.5, 1.2, 60)).toBe(1.2);
    expect(framing(37.6, 5, 0.5, 1.2, 60)).toBe(60);
  });

  test("Auto by the phase: the tower far out, the chase on final, the threshold on short final, the touchdown zone, the chase rolling out", () => {
    expect(autoShot(lander(-90))).toBe("tower");
    expect(autoShot(lander(-30))).toBe("chase");
    expect(autoShot(lander(-10))).toBe("threshold");
    expect(autoShot(lander(-3))).toBe("touchdown");
    expect(autoShot(lander(4))).toBe("touchdown");
    expect(autoShot(lander(15))).toBe("chase");
  });

  test("Auto filming a landing at 30 images a second: the aircraft in the frame every image, each shot held 3 s, the ground cameras on one side", () => {
    const dir = new AirportDirector();
    dir.follow("a");
    const shots: { shot: AirportShot; at: number }[] = [];
    let worst = 0,
      shortest = 1e9,
      wrongSide = 0;
    let last: { shot: AirportShot; at: number } | null = null;
    for (let t = -80; t < 25; t += 1 / 30) {
      const L = lander(t);
      const V = dir.step(1 / 30, W, place, L);
      if (!last || V.shot !== last.shot) {
        if (last) shortest = Math.min(shortest, t - last.at);
        last = { shot: V.shot, at: t };
        shots.push(last);
      }
      // (the aircraft's centre within the field: its angle off the look under half the field — the vertical one;
      // the frame's wider)
      const look = unit3(sub3(V.aim, V.eye));
      const to = unit3(sub3(add3(L.p, L.up, 0.15 * L.len), V.eye));
      const off = Math.acos(Math.min(1, dot3(look, to))) / D;
      if (V.shot !== "cockpit") worst = Math.max(worst, off / (V.fov / 2));
      if (["tower", "threshold", "touchdown"].includes(V.shot) && dot3(sub3(V.eye, W.o), W.r) <= 0) wrongSide++;
    }
    console.log(
      `  ${shots.map((s) => `${s.shot}@${s.at.toFixed(1)}`).join(" → ")}; the aircraft at ${(worst * 100).toFixed(0)} % of the half field off the centre at worst; the shortest shot ${shortest.toFixed(1)} s`,
    );
    expect(shots.map((s) => s.shot)).toEqual(["tower", "chase", "threshold", "touchdown", "chase"]);
    expect(worst).toBeLessThan(0.8);
    expect(shortest).toBeGreaterThanOrEqual(3);
    expect(wrongSide).toBe(0);
  });

  test("Cinema filming a landing (V9): its shots drawn by turns — four at least, never the same twice running, each 3 s at least —, the threshold and the touchdown never missed, the aircraft in the frame", () => {
    const dir = new AirportDirector();
    dir.mode = "cinema";
    dir.follow("DAL2534");
    const shots: { shot: AirportShot; at: number }[] = [];
    let worst = 0,
      shortest = 1e9;
    let last: { shot: AirportShot; at: number } | null = null;
    for (let t = -150; t < 20; t += 1 / 30) {
      const L = lander(t);
      const V = dir.step(1 / 30, W, place, L);
      if (!last || V.shot !== last.shot) {
        if (last) shortest = Math.min(shortest, t - last.at);
        last = { shot: V.shot, at: t };
        shots.push(last);
      }
      const look = unit3(sub3(V.aim, V.eye));
      const to = unit3(sub3(add3(L.p, L.up, 0.15 * L.len), V.eye));
      const off = Math.acos(Math.min(1, dot3(look, to))) / D;
      if (V.shot !== "cockpit" && t > last.at + 1) worst = Math.max(worst, off / (V.fov / 2));
    }
    console.log(
      `  ${shots.map((s) => `${s.shot}@${s.at.toFixed(0)}`).join(" → ")}; worst ${(worst * 100).toFixed(0)} %, shortest ${shortest.toFixed(1)} s`,
    );
    const names = shots.map((s) => s.shot);
    expect(new Set(names).size).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < names.length; i++) expect(names[i]).not.toBe(names[i - 1]);
    expect(shortest).toBeGreaterThanOrEqual(3);
    // (on short final under it at the threshold, then the touchdown from the runway's side: there at the moments that matter)
    const at = (t: number) => [...shots].reverse().find((s) => s.at <= t)!.shot;
    expect(at(-8)).toBe("threshold");
    expect(at(1)).toBe("touchdown");
    expect(worst).toBeLessThan(1);
  });

  test("each shot on its own: the aircraft framed from far final to the rollout", () => {
    for (const shot of AIRPORT_SHOTS) {
      if (shot === "cockpit") continue;
      const dir = new AirportDirector();
      dir.mode = shot;
      dir.follow("a");
      let worst = 0;
      for (let t = -60; t < 20; t += 1 / 30) {
        const L = lander(t);
        const V = dir.step(1 / 30, W, place, L);
        const look = unit3(sub3(V.aim, V.eye));
        const to = unit3(sub3(add3(L.p, L.up, 0.15 * L.len), V.eye));
        if (t > -59) worst = Math.max(worst, Math.acos(Math.min(1, dot3(look, to))) / D / (V.fov / 2));
      }
      console.log(`  ${shot}: the aircraft at ${(worst * 100).toFixed(0)} % of the half field off the centre at worst`);
      expect(worst).toBeLessThan(0.9);
    }
  });

  test("none landing: the tower looking down the approach", () => {
    const V = new AirportDirector().step(1 / 30, W, place, null);
    expect(V.shot).toBe("tower");
    expect(dot3(unit3(sub3(V.aim, V.eye)), W.d)).toBeLessThan(-0.5);
    expect(len3(sub3(V.eye, W.o))).toBeGreaterThan(400);
  });
});

describe("the airport's arrivals", () => {
  test("its seconds to touchdown: by the way left far out, by its height and sink close in", () => {
    // (far out, 700 m up: by the way; 60 m up — landing 1.5 km long —: by the height; level: by the way)
    expect(etaOf(8000, 70, 700, 3.7)).toBeCloseTo(8000 / 70, 3);
    expect(etaOf(2500, 70, 60, 3.7)).toBeCloseTo((60 + 10) / 3.7 + 2, 0);
    expect(etaOf(2500, 70, 60, 0.5)).toBeCloseTo(2500 / 70, 3);
  });

  /** a craft as the traffic draws it, `a` m past the threshold, `c` across, `h` over the ground, at `v` along `dir` */
  const craft = (
    id: string,
    a: number,
    c: number,
    h: number,
    v: V3,
    gnd = false,
    phase?: TrafficCraft["phase"],
    sinceTd = Number.NaN,
  ): TrafficCraft =>
    ({
      id,
      cs: id.toUpperCase(),
      reg: "",
      type: "A320",
      mesh: "a320t",
      len: 37.6,
      span: 34,
      p: place(a, c, h),
      v,
      fwd: unit3(v),
      up: W.up,
      right: W.r,
      alt: h,
      msl: h,
      gnd,
      phase: phase ?? (gnd ? "landing" : "approach"),
      gear: 1,
      gearWanted: 1,
      runway: null,
      bank: 0,
      age: 0,
      over: h,
      alpha: 0,
      pitch: 0,
      sinceTd: phase ? sinceTd : gnd ? 5 : Number.NaN,
      landing: null,
    }) as TrafficCraft;
  const final = (s: number): V3 => add3(scale3(W.d, s), W.up, -s * Math.tan(3 * D));

  test("those on final by their seconds to touchdown, one rolling out; a departure, one off the axis, one too high, one passing over: left out", () => {
    const list = [
      craft("far", -9000, 120, 470, final(75)),
      craft("near", -2500, 20, 130, final(70)),
      craft("rolling", 900, 2, 0, scale3(W.d, 40), true),
      craft("climbing", 1500, 0, 200, add3(scale3(W.d, 80), W.up, 8)),
      craft("aside", -3000, 1500, 150, final(70)),
      craft("high", -20000, 0, 2600, final(120)),
      // (lined up 2 km short, 340 m up — 9° —: passing over, not landing now)
      craft("over", -2000, 0, 340, final(64)),
    ];
    const A = arrivalsOf(list, [W, { ...W, name: "TEST 27", o: place(3000, 0, 0), d: scale3(W.d, -1), r: scale3(W.r, -1) }], 0);
    console.log(`  ${A.map((x) => `${x.c.id} ${x.way.name} ${x.eta.toFixed(0)} s`).join(" · ")}`);
    expect(A.map((x) => x.c.id)).toEqual(["rolling", "near", "far"]);
    expect(A.every((x) => x.way.name === "TEST 09")).toBe(true);
    expect(A[1]!.eta).toBeCloseTo((130 + 10) / (70 * Math.tan(3 * D)) + 2, 0);
  });

  test("the departures (PLAN-AEROPORT-AAA V7): lined up still, rolling for the take-off, climbing out — by their seconds to lift-off; a landing's rollout, one taxiing across, an arrival: left out", () => {
    const list = [
      craft("lined", 60, 3, 0, [0, 0, 0], true, "parked", 4),
      craft("roll", 600, -2, 0, scale3(W.d, 40), true, "takeoff"),
      craft("climb", 3300, 10, 120, add3(scale3(W.d, 80), W.up, 9), false, "climb"),
      craft("rollout", 1200, 1, 0, scale3(W.d, 45), true, "landing", 8),
      craft("across", 900, 30, 0, scale3(W.r, 8), true, "taxi"),
      craft("near", -2500, 20, 130, final(70)),
    ];
    // (lined up still: lined up but its nose along the runway — its fwd the runway's)
    list[0]!.fwd = W.d;
    const D0 = departuresOf(list, [W]);
    console.log(`  ${D0.map((x) => `${x.c.id} ${x.eta.toFixed(0)} s`).join(" · ")}`);
    expect(D0.map((x) => x.c.id)).toEqual(["climb", "roll", "lined"]);
    expect(D0.every((x) => x.dep)).toBeTrue();
    // (rolling at 40 m/s: (74 − 40) / 2 = 17 s to VR; climbing 120 m up at 9 m/s: 15 s since)
    expect(D0[1]!.eta).toBeCloseTo(17, 0);
    expect(D0[0]!.eta).toBeCloseTo(-(120 / 9 + 2), 0);
    // (the queue: arrivals and departures together, each once, by their seconds)
    const M = movementsOf(list, [W], 0);
    expect(M.map((x) => x.c.id)).toEqual(["climb", "rollout", "roll", "near", "lined"]);
  });
});

test("automatic cameras change view when obstructed, manual cameras stay selected", () => {
  const director = new AirportDirector();
  director.mode = "auto";
  const first = director.step(1, W, place, lander(-100));
  // (R3: a ground camera masked tries its other places along the runway first — the same shot, the eye moved —, then another shot)
  director.avoidObstruction();
  const moved = director.step(1 / 60, W, place, lander(-100));
  expect(moved.shot).toBe(first.shot);
  expect(moved.cut).toBe(true);
  expect(Math.hypot(...sub3(moved.eye, first.eye))).toBeGreaterThan(100);
  for (let k = 0; k < 3; k++) director.avoidObstruction();
  director.avoidObstruction();
  const next = director.step(1 / 60, W, place, lander(-100));
  expect(next.shot).not.toBe(first.shot);
  expect(next.cut).toBe(true);
  director.mode = "tower";
  director.avoidObstruction();
  expect(director.step(1, W, place, lander(-100)).shot).toBe("tower");
});

test("the director prioritises imminent runway events, not a departure waiting for clearance", () => {
  const movement = (eta: number, dep: boolean, speed: number) => ({ eta, dep, c: { v: [speed, 0, 0] } }) as Arrival;
  expect(criticalMovement(movement(10, false, 70))).toBe(true);
  expect(criticalMovement(movement(-3, true, 80))).toBe(true);
  expect(criticalMovement(movement(10, true, 0))).toBe(false);
  expect(criticalMovement(movement(60, false, 70))).toBe(false);
  expect(criticalMovement(movement(-20, false, 30))).toBe(false);
});

describe("complete airport sequences", () => {
  const movement = (dep: boolean, t = -60): Arrival => ({
    c: {
      ...lander(t),
      id: dep ? "departure" : "arrival",
      cs: "TEST",
      reg: "",
      type: "A320",
      mesh: "a320t",
      span: 34,
      alt: 0,
      msl: 0,
      phase: "approach",
      gear: 1,
      gearWanted: 1,
      runway: null,
      bank: 0,
      age: 0,
      alpha: 0,
      pitch: 0,
      sinceTd: NaN,
      landing: null,
    },
    way: W,
    a: 0,
    cross: 0,
    eta: -t,
    dep,
  });
  test("an arrival stays selected through slowdown and a taxiway turn, then releases after taxi", () => {
    const a = movement(false),
      seq = new AirportSequence(a);
    const urgent = { ...movement(true), c: { ...a.c, id: "other" }, eta: 1 };
    expect(seq.step([a.c, urgent.c], [a, urgent], 30)?.c.id).toBe(a.c.id);
    const roll = { ...a.c, ...lander(15) }; // slower than the old 20 m/s cutoff
    expect(seq.step([roll], [], 15)?.c.id).toBe(a.c.id);
    const taxi = { ...roll, p: place(1500, 100, 4), v: scale3(W.r, 7) };
    expect(seq.step([taxi], [], 10)?.c.id).toBe(a.c.id);
    expect(seq.step([taxi], [], 3)).toBeUndefined();
  });
  test("arrival stop is held, missing traffic is released, and go-around is followed", () => {
    const a = movement(false),
      seq = new AirportSequence(a);
    const stopped = { ...a.c, ...lander(40) };
    expect(seq.step([stopped], [], 3)).toBeDefined();
    expect(seq.step([stopped], [], 6)).toBeUndefined();
    expect(new AirportSequence(a).step([], [], 1)).toBeUndefined();
    const climb = { ...a.c, v: add3(scale3(W.d, 85), W.up, 8) };
    const go = new AirportSequence(a);
    expect(go.step([climb], [], 20)).toBeDefined();
    expect(go.step([climb], [], 11)).toBeUndefined();
  });
  test("departure waits aligned, rolls, rotates and keeps the climb despite leaving the queue", () => {
    const a = movement(true);
    a.c = { ...a.c, p: place(100, 0, 4), v: [0, 0, 0], gnd: true };
    const seq = new AirportSequence(a);
    expect(seq.step([a.c], [a], 90)?.c.id).toBe(a.c.id);
    const roll = { ...a.c, v: scale3(W.d, 65) };
    expect(seq.step([roll], [{ ...a, c: roll, eta: 4 }], 20)?.eta).toBe(4);
    const climb = { ...roll, gnd: false, over: 400, v: add3(scale3(W.d, 85), W.up, 8) };
    expect(seq.step([climb], [], 35)?.eta).toBe(-35);
    expect(seq.step([climb], [], 20)?.c.id).toBe(a.c.id);
    expect(seq.step([climb], [], 6)).toBeUndefined();
  });
  test("R1: a sequence's waiting — a departure stopped before its roll, an arrival far out — and none once it rolls", () => {
    const d = movement(true);
    d.c = { ...d.c, p: place(100, 0, 4), v: [0, 0, 0], gnd: true };
    const seq = new AirportSequence(d);
    seq.step([d.c], [d], 20);
    expect(seq.waiting()).toBe(20);
    expect(seq.rollingNow).toBeFalse();
    const roll = { ...d.c, v: scale3(W.d, 30) };
    seq.step([roll], [{ ...d, c: roll, eta: 10 }], 1);
    expect(seq.rollingNow).toBeTrue();
    expect(seq.waiting()).toBe(0);
    // (an arrival 100 s out: 55 s it may give a cutaway; 30 s out: none)
    const far = { ...movement(false, -100) };
    expect(new AirportSequence(far).waiting()).toBe(55);
    expect(new AirportSequence(movement(false, -30)).waiting()).toBe(0);
  });
  test("next sequence catches urgent events, otherwise an aligned departure before a distant final", () => {
    const arrival = movement(false, -90),
      dep = movement(true, -50);
    dep.c = { ...dep.c, gnd: true };
    expect(nextMovement([arrival, dep], new Set())?.c.id).toBe(dep.c.id);
    expect(nextMovement([{ ...arrival, eta: 10 }, dep], new Set())?.c.id).toBe(arrival.c.id);
    expect(nextMovement([arrival, dep], new Set([dep.c.id]))?.c.id).toBe(arrival.c.id);
  });
  test("Auto and Cinema show the aligned aircraft, its roll, rotation and climb in order", () => {
    for (const mode of ["auto", "cinema"] as const) {
      const dir = new AirportDirector();
      dir.mode = mode;
      dir.follow("takeoff");
      const L = { ...lander(0), dep: true, eta: 50, v: [0, 0, 0] as V3 };
      expect(dir.step(4, W, place, L).shot).toBe("lineup");
      const roll = dir.step(4, W, place, { ...L, eta: 22, v: scale3(W.d, 30) }).shot;
      expect(["chase", "wing"]).toContain(roll);
      expect(dir.step(4, W, place, { ...L, eta: 8, v: scale3(W.d, 60) }).shot).toBe("rotation");
      expect(dir.step(4, W, place, { ...L, eta: -8, gnd: false }).shot).toBe("climbout");
      expect(["chase", "wing", "drone"]).toContain(dir.step(20, W, place, { ...L, eta: -30, gnd: false }).shot);
    }
  });
  test("moving-camera composition is invariant to aircraft translation and respects the runway side", () => {
    for (const mode of ["chase", "wing", "drone"] as const) {
      const a = new AirportDirector(),
        b = new AirportDirector();
      a.mode = b.mode = mode;
      let error = 0;
      for (let i = 0; i < 300; i++) {
        const L = lander(-60),
          offset = scale3(W.d, i * 4);
        const A = a.step(1 / 30, W, place, L),
          B = b.step(1 / 30, W, place, { ...L, p: add3(L.p, offset) });
        error = Math.max(error, len3(sub3(sub3(B.aim, B.eye), sub3(A.aim, A.eye))));
        expect(dot3(sub3(A.eye, L.p), W.r)).toBeGreaterThan(0);
      }
      expect(error).toBeLessThan(1e-6);
    }
  });
});

test("R4: the touchdown felt — aboard, the aim jolted at the wheels' contact, settled a second later", () => {
  const D0 = new AirportDirector();
  D0.mode = "cockpit";
  const dt = 1 / 60;
  // (the aim's turn from its line along the nose, each frame, from 0.5 s before the touchdown to 2 s after)
  const off: { t: number; a: number }[] = [];
  for (let t = -0.5; t < 2; t += dt) {
    const L = lander(t);
    const P = D0.step(dt, W, place, L);
    const look = unit3(sub3(P.aim, P.eye));
    off.push({ t, a: Math.acos(Math.min(1, dot3(look, unit3(add3(scale3(L.fwd, 200), L.up, -6))))) });
  }
  const before = Math.max(...off.filter((x) => x.t < 0).map((x) => x.a));
  const jolt = Math.max(...off.filter((x) => x.t >= 0 && x.t < 0.4).map((x) => x.a));
  const after = Math.max(...off.filter((x) => x.t > 1.8).map((x) => x.a));
  expect(before).toBeLessThan(1e-3);
  expect(jolt).toBeGreaterThan(2e-3);
  expect(after).toBeLessThan(jolt / 4);
});

test("a subject masked from everywhere (inside a cloud): the views changed every 4 s at most, never back and forth each second", () => {
  const D0 = new AirportDirector();
  D0.mode = "cinema";
  D0.follow("a");
  const shots: { t: number; shot: string }[] = [];
  let t = -40;
  for (let k = 0; k < 20 * 30; k++) {
    const V = D0.step(1 / 30, W, place, lander(t));
    // (masked all along: the view's report every 0.8 s, as airportview.ts makes it)
    if (k % 24 === 23) D0.avoidObstruction();
    if (shots.at(-1)?.shot !== V.shot) shots.push({ t, shot: V.shot });
    t += 1 / 30;
  }
  const gaps = shots.slice(1).map((x, i) => x.t - shots[i]!.t);
  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(3);
});

test("several aircraft framed together: each one inside the field, the one filmed nearer the centre", () => {
  const eye = place(1500, -900, 75);
  const main = lander(-30);
  const others = [
    { p: place(-2500, 40, 260), len: 37.6 },
    { p: place(2200, 300, 4), len: 70 },
    { p: place(600, -150, 4), len: 45 },
  ];
  const G = framedTogether(eye, main.p, main.len, others);
  const look = unit3(sub3(G.aim, eye));
  const off = (p: V3) => (Math.acos(Math.min(1, dot3(look, unit3(sub3(p, eye))))) * 180) / Math.PI;
  // (those that fit with it framed — at least one here —, each inside the field; one too far round left out, never cut by the frame's edge)
  const inside = others.filter((o) => off(o.p) < G.fov / 2);
  expect(G.kept).toBeGreaterThanOrEqual(1);
  expect(inside.length).toBe(G.kept);
  expect(off(main.p)).toBeLessThan(G.fov / 2);
  expect(G.fov).toBeGreaterThanOrEqual(8);
  expect(G.fov).toBeLessThanOrEqual(70);
});

describe("D10: one runway association, one sense per movement", () => {
  /** a parallel runway 230 m to the right of W (KSFO's 28L/28R spacing), and the reciprocal of W */
  const W2: RunwayWay = { ...W, o: add3(W.o, W.r, 230), name: "TEST 09R" };
  const Wr: RunwayWay = { ...W, o: add3(W.o, W.d, 3000), d: scale3(W.d, -1), r: scale3(W.r, -1), name: "TEST 27" };
  const base = (over: Partial<TrafficCraft>): TrafficCraft =>
    ({
      id: "x",
      cs: "X",
      reg: "",
      type: "A320",
      mesh: "a320t",
      len: 37.6,
      span: 34,
      p: place(-2000, 115, 110),
      v: add3(scale3(W.d, 70), W.up, -3.7),
      fwd: W.d,
      up: W.up,
      right: W.r,
      alt: 110,
      msl: 110,
      gnd: false,
      bank: 0,
      age: 0,
      over: 110,
      alpha: 0,
      pitch: 0,
      sinceTd: Number.NaN,
      phase: "approach",
      gear: 1,
      gearWanted: 1,
      runway: null,
      landing: null,
      ...over,
    }) as TrafficCraft;
  const ownerWay = (R: RunwayWay) =>
    ({ key: R.name, o: R.o, d: R.d, r: R.r, len: R.len, hdg: 90, halfWidth: 22 }) as NonNullable<TrafficCraft["runway"]>["way"];

  test("the runway the traffic's owner lines it up with — not its neighbour, even nearer its axis here", async () => {
    const { waysFor } = await import("../src/controller/airportview");
    // (115 m off both axes: the view alone took the first; the owner says 09R)
    const c = base({ runway: { key: "09R", a: -2000, c: -115, pull: 1, way: ownerWay(W2) } });
    expect(waysFor(c, [W, W2, Wr]).map((x) => x.name)).toEqual(["TEST 09R"]);
    expect(arrivalsOf([c], [W, W2, Wr], 0)[0]?.way.name).toBe("TEST 09R");
    // (none from the owner: all tried; another airport's: none)
    expect(waysFor(base({}), [W, W2, Wr]).length).toBe(3);
    const far = { ...ownerWay(W), o: add3(W.o, W.d, 50_000) };
    expect(waysFor(base({ runway: { key: "far", a: 0, c: 0, pull: 1, way: far } }), [W, W2, Wr]).length).toBe(0);
  });

  test("a craft drawn before its first report: no movement told from it (DAL2691 at KATL, carried back from its rollout)", () => {
    const roll = base({ p: place(1200, 0, 4), v: scale3(W.d, 45), gnd: true, over: 0, phase: "takeoff", sinceTd: Number.NaN });
    expect(departuresOf([roll], [W]).length).toBe(1);
    expect(movementsOf([{ ...roll, unheard: 12 }], [W], 0).length).toBe(0);
  });

  test("a sequence's subject told the other way in the air, steadily: relabelled after FLIP, not before", async () => {
    const { FLIP } = await import("../src/controller/airportview");
    // (taken for a departure, then sinking on a final 100 m up: an arrival)
    const c = base({ p: place(-1900, 0, 100), v: add3(scale3(W.d, 70), W.up, -3.7), over: 100, phase: "approach" });
    const asDep: Arrival = { c, way: W, eta: 5, a: -1900, cross: 0, dep: true };
    const asArr: Arrival = { c, way: W, eta: 27, a: -1900, cross: 0 };
    const seq = new AirportSequence(asDep);
    expect(seq.step([c], [asArr], FLIP / 2)?.dep).toBeTrue();
    // (seen its way again: the count starts over)
    expect(seq.step([c], [asDep], 0.1)?.dep).toBeTrue();
    expect(seq.step([c], [asArr], FLIP / 2)?.dep).toBeTrue();
    const m = seq.step([c], [asArr], FLIP);
    expect(m?.dep).toBeFalsy();
    expect(m?.eta).toBe(27);
  });

  test("on the ground, never relabelled: a take-off roll read a moment as a rollout stays a departure (DAL1004 at KATL)", async () => {
    const { FLIP } = await import("../src/controller/airportview");
    const c = base({ p: place(1200, 0, 4), v: scale3(W.d, 60), gnd: true, over: 0, phase: "landing" });
    const seq = new AirportSequence({ c, way: W, eta: 5, a: 1200, cross: 0, dep: true });
    for (let k = 0; k < 5; k++) expect(seq.step([c], [{ c, way: W, eta: -6, a: 1200, cross: 0 }], FLIP)?.dep).toBeTrue();
  });
});
