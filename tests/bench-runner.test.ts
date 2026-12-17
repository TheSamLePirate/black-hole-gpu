import { describe, expect, test } from "bun:test";
import { type BenchHost, KerrBench, SILENT } from "../src/bench/runner";
import { probesOf, envPlace } from "../src/quality/env-places";
import { defaultSettings, type Settings } from "../src/settings";

// The Kerr Bench's run on a fake game (its clock, its frames, a GPU frame that follows the settings): the environments placed and
// played, judged against the floor; every sound off while it runs and given back after (Sam, 17 Dec 2026); the complete run's costs —
// each knob of the environment, A B B A —, its positive witness (a quarter of the pixels must lighten the frame: seen on a frame that
// follows the pixels, not seen on one that does not — rule 3), the optimiser's profiles; a cancel ends with a partial report and the
// settings given back. What it learns: passing, the run's logic holds on any host; failing, which step broke.

interface Fake {
  host: BenchHost;
  soundDuring: boolean[];
  hushed: number;
  settings: Settings;
  presets: string[];
}

function fake(o: { gpu?: (s: Settings) => number; intervalMs?: number; onFrame?: (n: number) => void } = {}): Fake {
  const settings = { ...defaultSettings(), sound: true, voice: true, music: true, tarsRemarks: true, pixelRatio: 1 } as Settings;
  let t = 0;
  let frames = 0;
  let settleAt = 0;
  const gpu: number[] = [];
  const jet = { alt: null as number | null, hdg: null as number | null, spd: null as number | null };
  let craft = "ranger";
  let ours = true;
  const presets: string[] = [];
  let at = { lat: 0, lon: 0, alt: 0, track: 0 };
  const cost = o.gpu ?? ((s: Settings) => 6 + 10 * (s.pixelRatio as number) ** 2 + (s.denoise ? 1 : 0));
  const f: Fake = { soundDuring: [], hushed: 0, settings, presets, host: null as unknown as BenchHost };
  f.host = {
    settings,
    hasScene: (n) => n.length > 0,
    preset: (n) => {
      settleAt = frames + 5;
      ours = !/^Interstellar/.test(n);
      presets.push(n);
    },
    ourUniverse: () => ours,
    set: (k, v) => {
      (settings as unknown as Record<string, unknown>)[k] = v;
      settleAt = frames + 3;
    },
    setDate: () => {},
    flyAt: (lat, lon, agl, hdg) => {
      at = { lat, lon, alt: agl, track: hdg };
      jet.alt = jet.hdg = jet.spd = null;
      settleAt = frames + 5;
    },
    refresh: () => {
      if (settings.vessel === "f35") craft = "f35";
    },
    touch: () => {},
    craft: () => craft,
    jet: {
      modes: () => jet,
      toggle: (w) => {
        if (w === "ap") jet.alt = at.alt;
        else jet.spd = 200;
        return "on";
      },
      hold: (alt, hdg, spd) => Object.assign(jet, { alt, hdg, spd }),
      throttle: () => {},
    },
    geo: () => (craft === "f35" ? at : null),
    attitude: () => (craft === "f35" ? { pitch: 0.01, bank: 0 } : null),
    viewReset: () => {},
    kernelsIn: () => frames >= settleAt,
    compiling: () => "",
    earthSettled: () => true,
    frame: async () => {
      f.soundDuring.push(settings.sound as boolean);
      frames++;
      const g = cost(settings);
      gpu.push(g);
      t += o.intervalMs ?? Math.max(16.7, g);
      o.onFrame?.(frames);
    },
    now: () => t,
    completedFrames: () => frames,
    gpuDurations: () => gpu.slice(-512),
    disturbance: () => null,
    env: () => "E-ESP",
    machine: () => ({
      fingerprint: {
        vendor: "acme",
        architecture: "x",
        description: "",
        cores: 8,
        memoryGB: 8,
        screen: [1920, 1080],
        dpr: 1,
        refreshMs: 16.7,
      },
      class: null,
      profile: null,
    }),
    tier: () => ({ level: 2, label: "mid" }),
    block: () => 2,
    budgetMs: () => 16.7,
    canvas: () => [1920, 1080],
    profiler: () => {},
    loads: () => ({ spans: [], stages: [] }),
    tilesPending: () => 0,
    compilingCount: () => 0,
    vramMiB: () => ({ mib: 900, peakMiB: 1000 }),
    hush: () => {
      f.hushed++;
    },
    system: () => ({
      browser: { platform: "Windows", engine: "Chrome 143" },
      gpu: { vendor: "acme", architecture: "x", description: "", fallback: false },
      features: [],
      limits: {},
      screen: { css: [1920, 1080], dpr: 1, gamut: "srgb", hdr: false },
    }),
    firstImageMs: () => 1000,
    bootStages: () => [],
    build: () => "test",
    lost: () => null,
    gpuErrors: () => 0,
    caughtErrors: () => ({}),
  };
  return f;
}

describe("the Kerr Bench's run", () => {
  test("two environments played and judged; every sound off while it runs, given back after", async () => {
    const f = fake();
    const r = await new KerrBench(f.host).run({ depth: "quick", envs: ["gargantua", "high"], seconds: 1 });
    expect(r.envs.map((e) => e.id)).toEqual(["gargantua", "high"]);
    for (const e of r.envs) {
      expect(e.status).toBe("ok");
      expect(e.play!.images).toBeGreaterThan(30);
      expect(e.verdict).toBe("held");
    }
    // (the flight placed: the F-35 over its place, its holds engaged — from our universe: the game's start taken again after the
    // black hole's, Gargantua's side)
    expect(r.envs[1]!.place).toMatchObject({ lat: 45.85, lon: 6.75 });
    expect(f.presets).toEqual(["Interstellar: along the disk (the film's close pass)", "game:artemis"]);
    expect(f.soundDuring.length).toBeGreaterThan(100);
    expect(f.soundDuring.every((s) => s === false)).toBe(true);
    expect(f.hushed).toBeGreaterThan(0);
    for (const k of Object.keys(SILENT)) expect((f.settings as unknown as Record<string, unknown>)[k]).toBe(true);
    // (an unknown machine: the class the kit would propose, its floor 30)
    expect(r.class).toMatchObject({ id: "volunteer-acme-8c", recognised: false, floorFps: 30 });
    expect(r.score.measured).toBe(2);
    expect(r.cancelled).toBe(false);
  });

  test("the complete run: each knob's A B B A, the positive witness seen, the optimiser's profiles", async () => {
    const f = fake({ gpu: (s) => 30 + 20 * (s.pixelRatio as number) ** 2 + (s.denoise ? 3 : 0) });
    const r = await new KerrBench(f.host).run({ depth: "complete", envs: ["high"], seconds: 1, flight: false });
    const c = r.envs[0]!.costs!;
    expect(c.rows.map((k) => k.key)).toEqual(probesOf(envPlace("high")).map((p) => p[0]));
    const pr = c.rows.find((k) => k.key === "pixelRatio")!;
    expect(pr.saving).toBeGreaterThan(5);
    expect(pr.noise).toBe(0);
    expect(r.witness).toMatchObject({ seen: true });
    expect(r.proposed!.classId).toBe("volunteer-acme-8c");
    expect(r.proposed!.profiles[0]!.env).toBe("E-HAUT");
    // (a 50 ms frame for a 30 images/s floor: the optimiser lowers precision)
    expect(Object.keys(r.proposed!.profiles[0]!.settings).length).toBeGreaterThan(1);
    // (the knobs given back once measured)
    expect(f.settings.pixelRatio).toBe(1);
  });

  test("the negative witness: a frame that does not follow the pixels is said blind", async () => {
    const f = fake({ gpu: () => 20 });
    const r = await new KerrBench(f.host).run({ depth: "complete", envs: ["gargantua"], seconds: 1, flight: false });
    expect(r.witness).toMatchObject({ seen: false });
  });

  test("a cancel: a partial report, the settings and the sound given back", async () => {
    let b: KerrBench | null = null;
    const f = fake({ onFrame: (n) => n === 200 && b?.cancel() });
    b = new KerrBench(f.host);
    const r = await b.run({ depth: "standard", seconds: 2 });
    expect(r.cancelled).toBe(true);
    expect(r.envs.length).toBeLessThan(10);
    expect(f.settings.sound).toBe(true);
    expect(b.running).toBe(false);
  });
});
