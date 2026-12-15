import { expect, test } from "bun:test";
import { BLIND_MS, classify, LoadRegister, type LoadSample } from "../src/load/register";

// PLAN-REGLAGES-MACHINES A1 (VC5) — the register's witnesses (rule 3): each class seen when its defect is injected (positive),
// nothing seen on a steady run (negative, A/A), and its cost per frame.

/** n frames at `dt` ms, each built by `f(i)` over a steady base */
function run(r: LoadRegister, n: number, dt: number, f: (i: number) => Partial<LoadSample> = () => ({}), t0 = 0) {
  let now = t0;
  for (let i = 0; i < n; i++) {
    now += dt;
    r.frame({ now, fresh: true, simRuns: true, ...f(i) });
  }
  return now;
}

test("negative witness: 10 s of steady frames — every frame I, no episode, no work", () => {
  const r = new LoadRegister();
  run(r, 600, 16.7);
  const rep = r.report();
  expect(rep.worst).toBe("I");
  expect(rep.episodes).toHaveLength(0);
  expect(rep.counts.I).toBe(600);
  expect(rep.longestFrozenMs).toBe(0);
});

test("positive witness A: a compile holds the image 1.5 s while the flight runs — one blind episode, the compile blamed", () => {
  const r = new LoadRegister();
  let t = run(r, 60, 16.7);
  const frozenFrom = t;
  t = run(r, 90, 16.7, () => ({ fresh: false, works: ["the tracer · jet"] }), t);
  run(r, 30, 16.7, () => ({}), t);
  const rep = r.report();
  expect(rep.worst).toBe("A");
  const a = rep.episodes.find((e) => e.cls === "A");
  expect(a).toBeDefined();
  expect(a!.works).toContain("the tracer · jet");
  // (backdated to the last image drawn: the player saw nothing from then)
  expect(Math.abs(a!.start - frozenFrom)).toBeLessThan(20);
  expect(rep.longestFrozenMs).toBeGreaterThanOrEqual(1400);
  const w = rep.works.find((x) => x.id === "the tracer · jet");
  expect(w?.worst).toBe("A");
  expect(w?.end).not.toBeNull();
});

test("a frozen image under a held flight (a menu) is not blind: the player is not flying", () => {
  const r = new LoadRegister();
  run(r, 200, 16.7, () => ({ fresh: false, simRuns: false }));
  expect(r.report().worst).toBe("I");
});

test("frozen under 1 s stays I (the threshold is Sam's)", () => {
  const r = new LoadRegister();
  const t = run(r, 10, 16.7);
  run(r, Math.floor((BLIND_MS - 50) / 16.7), 16.7, () => ({ fresh: false }), t);
  expect(r.report().worst).toBe("I");
});

test("positive witness V: a 250 ms hitch, the waiting sky, a stand-in", () => {
  const r = new LoadRegister();
  let t = run(r, 10, 16.7);
  t += 250;
  r.frame({ now: t, fresh: true, simRuns: true });
  expect(r.report().episodes.at(-1)).toMatchObject({ cls: "V", why: "hitch" });
  expect(r.report().longestHitchMs).toBe(250);
  t = run(r, 5, 16.7, () => ({ waitingSky: true }), t);
  expect(r.report().episodes.at(-1)?.why).toBe("waiting-sky");
  run(r, 5, 16.7, () => ({ standIns: 2 }), t);
  expect(r.report().episodes.at(-1)?.why).toBe("stand-in");
  expect(r.report().worst).toBe("V");
});

test("positive witness B: the veil or the GPU's recovery holds the inputs", () => {
  const r = new LoadRegister();
  run(r, 30, 16.7, () => ({ inputsHeld: true, fresh: false }));
  const rep = r.report();
  expect(rep.worst).toBe("B");
  expect(rep.episodes).toHaveLength(1);
  expect(rep.episodes[0]!.why).toBe("veil/gpu");
});

test("classify orders B over A over V", () => {
  expect(classify({ now: 0, fresh: false, simRuns: true, inputsHeld: true }, 500, 5000).cls).toBe("B");
  expect(classify({ now: 0, fresh: false, simRuns: true }, 500, 5000).cls).toBe("A");
  expect(classify({ now: 0, fresh: true, simRuns: true }, 500, 0).cls).toBe("V");
});

test("a work that runs twice is two works (the second scene-tracer is not lost — GRAPHICS-PIPELINE §9.5)", () => {
  const r = new LoadRegister();
  let t = run(r, 5, 16.7, () => ({ works: ["scene-tracer"] }));
  t = run(r, 5, 16.7, () => ({}), t);
  run(r, 5, 16.7, () => ({ works: ["scene-tracer"] }), t);
  const rep = r.report();
  expect(rep.works.filter((w) => w.id === "scene-tracer")).toHaveLength(2);
  expect(rep.marks.filter((m) => m.name === "work+ scene-tracer")).toHaveLength(2);
});

test("reset forgets; memory bounded over a long session", () => {
  const r = new LoadRegister();
  run(r, 20_000, 16.7, (i) => ({ works: [`w${i % 997}`], fresh: i % 3 !== 0, waitingSky: i % 2 === 0 }));
  const rep = r.report();
  expect(rep.episodes.length).toBeLessThanOrEqual(400);
  expect(rep.works.length).toBeLessThanOrEqual(601);
  r.reset();
  expect(r.report().frames).toBe(0);
});

test("cost: a frame with three works under 20 µs on average", () => {
  const r = new LoadRegister();
  const works = ["the tracer", "tiles", "scene-tracer"];
  const n = 50_000;
  const t0 = performance.now();
  run(r, n, 16.7, () => ({ works }));
  const us = ((performance.now() - t0) * 1000) / n;
  expect(us).toBeLessThan(20);
});

test("B2: frames drawn by stage 0 while a compile runs — class V « stage-0 », never A (the image is new each frame)", () => {
  const r = new LoadRegister();
  let t = run(r, 60, 16.7);
  t = run(r, 180, 16.7, () => ({ stage0: true, works: ["main · rt"] }), t);
  run(r, 60, 16.7, () => ({}), t);
  const rep = r.report();
  expect(rep.worst).toBe("V");
  expect(rep.counts.A).toBe(0);
  expect(rep.episodes.map((e) => e.why)).toEqual(["stage-0"]);
  expect(rep.episodes[0]!.works).toContain("main · rt");
});
