import { expect, test } from "bun:test";
import { NO_WAIT, type WaitInputs, waitState } from "../src/load/wait-state";

// PLAN-REGLAGES-MACHINES C1 (LOAD-5) — the one wait state (src/load/wait-state.ts). Witnesses: each kind seen when its cause is there
// (positive), none behind a full image with only background work (negative).

const base: WaitInputs = {
  now: 1000,
  veil: false,
  gpuRecovering: false,
  stages: [],
  compiles: 0,
  compilingNow: [],
  compileEtaS: null,
  stage0: false,
  waitingSky: false,
  standIns: 0,
  imageHeld: false,
  tiles: 0,
};

test("negative: a full image, a background compile and tiles — no wait, the works counted as background", () => {
  const s = waitState({ ...base, compiles: 2, compilingNow: ["main · 516"], tiles: 30 });
  expect(s.waiting).toBe(false);
  expect(s.world).toBe("full");
  expect(s.background).toBe(3);
  expect(s.since).toBeNull();
});

test("compile: stage 0 drawing — the compiles waited for, their time announced, the world « stage0 »", () => {
  const s = waitState({ ...base, compiles: 1, compilingNow: ["main · 516"], compileEtaS: 12, stage0: true });
  expect([s.waiting, s.kind, s.world, s.etaS]).toEqual([true, "compile", "stage0", 12]);
  expect(s.what).toEqual(["main · 516"]);
});

test("the image held (no stage 0): world « held »; the waiting sky or stand-ins: « partial »", () => {
  expect(waitState({ ...base, imageHeld: true }).world).toBe("held");
  expect(waitState({ ...base, waitingSky: true }).world).toBe("partial");
  expect(waitState({ ...base, standIns: 2 }).kind).toBe("compile");
});

test("the GPU's recovery first, then the veil with its stages, then the data's stages and their time left", () => {
  expect(waitState({ ...base, gpuRecovering: true, veil: true, stage0: true }).kind).toBe("gpu");
  const v = waitState({ ...base, veil: true, stages: [{ id: "earth-maps", label: "", startedAt: 0 }] });
  expect([v.kind, v.what[0]]).toEqual(["veil", "earth-maps"]);
  const d = waitState({ ...base, now: 3000, stages: [{ id: "scene-tracer", label: "", startedAt: 1000, eta: 10 }] });
  expect([d.kind, d.etaS]).toEqual(["data", 8]);
});

test("since: kept while the same wait goes on, reset when it changes kind or ends", () => {
  let s = waitState({ ...base, now: 100, stage0: true }, NO_WAIT);
  s = waitState({ ...base, now: 900, stage0: true }, s);
  expect(s.since).toBe(100);
  s = waitState({ ...base, now: 1000, veil: true }, s);
  expect(s.since).toBe(1000);
  s = waitState({ ...base, now: 1100 }, s);
  expect(s.since).toBeNull();
});
