import { describe, expect, test } from "bun:test";
import { PROFILES } from "../src/quality/profiles-data";
import {
  type EnvCosts,
  FLOOR_MARGIN,
  MACHINE_CLASSES,
  type MachineFingerprint,
  optimise,
  profileFor,
  proposeClass,
  recogniseMachine,
} from "../src/quality/profiles";
import { KNOBS } from "../src/quality/knobs";
import { MachineNow } from "../src/quality/machine";
import { displayRefresh, governedBudget, profiled, profiledView } from "../src/quality-policy";
import { defaultSettings, QUALITY, type Settings } from "../src/settings";

// PLAN-REGLAGES-MACHINES D3–D4: the machine recognised, the optimiser's choices, the profiles' data (precision only — D6).

const fp = (o: Partial<MachineFingerprint>): MachineFingerprint => ({
  vendor: "apple",
  architecture: "metal-3",
  description: "",
  cores: 10,
  memoryGB: 8,
  screen: [1512, 982],
  dpr: 2,
  refreshMs: 16.7,
  ...o,
});
const m1max = MACHINE_CLASSES.find((c) => c.id === "m1max")!;
const mini = MACHINE_CLASSES.find((c) => c.id === "kerr-mini")!;

describe("D4 — the machine recognised", () => {
  test("the M1 Max and kerr-mini told apart; an unknown machine has no class", () => {
    expect(recogniseMachine(fp({}))?.id).toBe("m1max");
    // (the mini's fingerprint as read on it, 15 Dec 2026 — its refresh read at the boot's slow frames)
    expect(recogniseMachine(fp({ cores: 8, memoryGB: 16, screen: [1920, 1080], dpr: 1, refreshMs: 50 }))?.id).toBe("kerr-mini");
    expect(recogniseMachine(fp({ vendor: "nvidia", cores: 16 }))).toBeNull();
    // (the mini's cores on a Retina screen — an 8-core laptop —: not the lab's mini)
    expect(recogniseMachine(fp({ cores: 8, dpr: 2 }))).toBeNull();
  });
});

const sheet = (p95: number, costs: EnvCosts["costs"]): EnvCosts => ({
  id: "orbit",
  env: "E-ORB",
  base: { p50: p95 / 1.2, p95 },
  costs,
});

describe("D3 — the optimiser", () => {
  test("a frame under the budget keeps the game's values, its budget set", () => {
    const p = optimise(sheet(14, [{ key: "realtimeEps", light: 0.2, heavy: 0.12, saving: 2, noise: 0.1 }]), m1max, "t");
    expect(p.settings).toEqual({ realtimeBudget: 17 });
  });
  test("the governed knob (the blocks) never pinned: its saving is the governor's margin", () => {
    const p = optimise(sheet(36, [{ key: "realtimeSubsampling", light: 8, heavy: 6, saving: 10, noise: 0.2 }]), m1max, "t");
    expect(p.settings).toEqual({ realtimeBudget: 17 });
    // (10 ms × 1.2)
    expect(p.governorsMs).toBeCloseTo(12, 1);
    expect(p.p95Estimated).toBeCloseTo(24, 1);
  });
  test("the Earth's resolution and shading rate are the profile's (no governor turns them on its material): kerr-mini at 9 km", () => {
    // (D2's sheet, kerr-mini high: p50 47.8, p95 71)
    const p = optimise(
      {
        id: "high",
        env: "E-HAUT",
        base: { p50: 47.8, p95: 71 },
        costs: [
          { key: "pixelRatio", light: 0.75, heavy: 1, saving: 16.55, noise: 1.2 },
          { key: "denoise", light: false, heavy: true, saving: -2.45, noise: 1 },
          { key: "earthRasterShading", light: "quarter", heavy: "half", saving: 5.6, noise: 0.3 },
          { key: "earthRasterScale", light: 0.6, heavy: 0.75, saving: 10.55, noise: 1.6 },
        ],
      },
      mini,
      "t",
    );
    // (the rate first — 0.5 a ms per 5.6 —, then the pixel ratio — 3 per 16.55 against the scale's 2 per 10.55 —, then the scale:
    // under 90 % of 41.7 ms)
    expect(p.settings).toEqual({ realtimeBudget: 33, earthRasterShading: "quarter", pixelRatio: 0.75, earthRasterScale: 0.6 });
    expect(p.p95Estimated).toBeLessThan(FLOOR_MARGIN * (1000 / mini.floorFps));
  });
  test("past the governors, over the floor: the cheapest loss per millisecond first, noise and tiny savings ignored, stopped once under", () => {
    const p = optimise(
      sheet(48, [
        { key: "realtimeSubsampling", light: 8, heavy: 6, saving: 6, noise: 0.2 },
        { key: "realtimeEps", light: 0.2, heavy: 0.12, saving: 3, noise: 0.2 },
        { key: "denoise", light: false, heavy: true, saving: 0.2, noise: 0.05 },
        { key: "realtimeSteps", light: 200, heavy: 300, saving: 2, noise: 1.5 },
        { key: "motionDetail", light: "off", heavy: "low", saving: 4, noise: 0.2 },
      ]),
      m1max,
      "t",
    );
    // (governors 7.2: 40.8 > 30 (90 % of 33.3); motionDetail 0.5/4 first → 36; then eps 1/3 → 32.4; denoise and steps not counted —
    // still over: the weaker steps — 2 ms over a 1.5 ms noise — → 30.0, stopped)
    expect(p.settings).toEqual({ realtimeBudget: 17, motionDetail: "off", realtimeEps: 0.2, realtimeSteps: 200 });
    expect(p.p95Estimated).toBeCloseTo(30, 1);
  });
  test("still over after the sure savings: the weaker ones (above their noise) — the M1 Max's storm; never those under their noise", () => {
    const p = optimise(
      {
        id: "storm",
        env: "E-METEO",
        base: { p50: 29.3, p95: 55.1 },
        costs: [
          { key: "pixelRatio", light: 0.75, heavy: 1, saving: 7.15, noise: 6.3 },
          { key: "earthRasterScale", light: 0.6, heavy: 0.75, saving: 5.55, noise: 3 },
          { key: "earthRasterShading", light: "quarter", heavy: "half", saving: 2.65, noise: 2.6 },
          { key: "denoise", light: false, heavy: true, saving: -0.3, noise: 2.7 },
          { key: "cloudDetail", light: "performance", heavy: "balanced", saving: 1, noise: 3.7 },
        ],
      },
      m1max,
      "t",
    );
    expect(p.settings).toEqual({ realtimeBudget: 17, earthRasterShading: "quarter", earthRasterScale: 0.6, pixelRatio: 0.75 });
  });
  test("kerr-mini aims at 30 images/s (D19, its screen at 60 Hz): a 33 ms budget, not the Game quality's 16", () => {
    expect(optimise(sheet(30, []), mini, "t").settings.realtimeBudget).toBe(33);
  });
});

describe("the profiles' data", () => {
  test("only precision knobs and the budget (D6: content never gives way by itself)", () => {
    for (const p of PROFILES)
      for (const k of Object.keys(p.settings))
        expect(k === "realtimeBudget" || KNOBS[k as keyof typeof KNOBS]?.cls === "precision").toBe(true);
  });
  test("each profile's machine is a class, its environment found by profileFor", () => {
    for (const p of PROFILES) {
      expect(MACHINE_CLASSES.some((c) => c.id === p.machine)).toBe(true);
      expect(profileFor(p.machine, p.env, PROFILES)).toBe(p);
    }
    expect(profileFor(null, "E-ORB", PROFILES)).toBeNull();
  });
});

describe("D4 — the machine each frame (MachineNow)", () => {
  test("nothing before the refresh is measured; then its class, and always its budget where no environment was measured", async () => {
    const m = new MachineNow();
    const adapter = { vendor: "apple", architecture: "metal-3", description: "" };
    expect(m.update(null, 16.7, "E-ORB")).toBeNull();
    const cores = globalThis.navigator?.hardwareConcurrency ?? 0;
    const p = m.update(adapter, 16.7, "E-PISTE");
    expect(m.state.fingerprint?.cores).toBe(cores);
    // (the class follows the fingerprint: on an unknown one, nothing; on the M1 Max — 10 cores —, its budget at least)
    if (m.state.class) expect(p?.settings.realtimeBudget).toBe(Math.round(1000 / m.state.class.aimFps));
    else expect(p).toBeNull();
  });
});

test("the view reads as the copy, every setting, and follows the live ones; the player's never written", () => {
  const s = { ...defaultSettings(), ...QUALITY.game, quality: "game" } as Settings;
  const P = { settings: { denoise: false, motionDetail: "off", pixelRatio: 0.77 } } as Parameters<typeof profiled>[1];
  const before = JSON.stringify(s);
  const copy = profiled(s, P),
    view = profiledView(s, P);
  expect(copy).not.toBe(s);
  for (const k of Object.keys(s) as (keyof Settings)[]) expect(view[k]).toEqual(copy[k]);
  expect(JSON.stringify(s)).toBe(before);
  s.fov += 7;
  expect(view.fov).toBe(s.fov);
  // (nothing to change: the settings themselves, as profiled)
  expect(profiledView(s, null)).toBe(s);
});

describe("D4 — the profile over the frame's settings (profiled)", () => {
  const game = () => ({ ...defaultSettings(), ...QUALITY.game, quality: "game" as const });
  test("the knobs left as Game set them take the profile's; the player's own kept; the player's object never written", () => {
    const s = game();
    const out = profiled(s, { settings: { denoise: false, motionDetail: "off" } });
    expect(out.denoise).toBe(false);
    expect(s.denoise).toBe(true);
    const hand = { ...game(), farFieldLut: false };
    expect(profiled(hand, { settings: { farFieldLut: true } }).farFieldLut).toBe(false);
  });
  test("no profile, nothing different, or not Game's automatic mode: the same object", () => {
    const s = game();
    expect(profiled(s, null)).toBe(s);
    expect(profiled(s, { settings: { denoise: true } })).toBe(s);
    const fixed = { ...game(), dynamicResolution: false };
    expect(profiled(fixed, { settings: { denoise: false } })).toBe(fixed);
  });
  test("the budget: the profile's in automatic mode, a budget set by hand kept", () => {
    expect(governedBudget(game(), { settings: { realtimeBudget: 40 } })).toBe(40);
    expect(governedBudget({ ...game(), realtimeBudget: 30 }, { settings: { realtimeBudget: 40 } })).toBe(30);
  });
});

describe("D4 — the display's refresh (displayRefresh)", () => {
  const n = (v: number, k = 20) => Array.from({ length: k }, () => v);
  test("a slow boot's frames are not the refresh: once the loop runs at the display's pace, the shortest interval is kept", () => {
    // (kerr-mini's boot, 15 Dec 2026: the loop at 50 ms — then the display's 16.7 found, never raised again by slow frames)
    let r = displayRefresh(n(50), 0);
    expect(r).toBe(50);
    r = displayRefresh([...n(50, 10), ...n(16.7, 10)], r);
    expect(r).toBeCloseTo(16.7, 1);
    expect(displayRefresh(n(50), r)).toBeCloseTo(16.7, 1);
  });
  test("a few short intervals among slow frames are the refresh; back-to-back callbacks (< 4 ms) are not", () => {
    expect(displayRefresh([...n(40, 17), 20, 20, 20], 0)).toBe(20);
    expect(displayRefresh([...n(16.7, 18), 0.5, 1], 0)).toBeCloseTo(16.7, 1);
  });
  test("the loop's jitter does not drag it down (a 60 Hz screen read 15.6 ms by a running minimum)", () => {
    const jitter = (k: number) => Array.from({ length: 31 }, (_, i) => 16.67 + (((i * 7 + k) % 9) - 4) * 0.3);
    let r = 0;
    for (let k = 0; k < 200; k++) r = displayRefresh(jitter(k), r);
    expect(r).toBeGreaterThan(16.2);
    expect(r).toBeLessThan(17.1);
  });
  test("negative witness: too few samples change nothing", () => {
    expect(displayRefresh([16.7, 16.7], 20)).toBe(20);
  });
});

describe("RM13 — the machine kit's proposal (proposeClass)", () => {
  test("a class that recognises its own fingerprint, not another's; the floor and aim left at the M1 Max's for Sam to set", () => {
    const pc = fp({ vendor: "nvidia", architecture: "blackwell", cores: 32, dpr: 1, refreshMs: 6.9 });
    const c = proposeClass(pc, "test-pc");
    expect(recogniseMachine(pc, [c])?.id).toBe("test-pc");
    expect(recogniseMachine({ ...pc, cores: 16 }, [c])).toBeNull();
    expect(recogniseMachine({ ...pc, vendor: "apple" }, [c])).toBeNull();
    expect([c.floorFps, c.aimFps]).toEqual([30, 60]);
  });
  test("a vendor with regex characters is matched literally", () => {
    const odd = fp({ vendor: "a.b (x)" });
    expect(recogniseMachine(odd, [proposeClass(odd, "odd")])?.id).toBe("odd");
    expect(recogniseMachine(fp({ vendor: "aXb (x)" }), [proposeClass(odd, "odd")])).toBeNull();
  });
});

describe("the ladder (a knob at two lighter values) and the heat", () => {
  const ladder = (p95: number): EnvCosts => ({
    id: "sea",
    env: "E-MER",
    base: { p50: p95 / 1.2, p95 },
    costs: [
      { key: "pixelRatio", light: 0.75, heavy: 1, saving: 10, noise: 0.2 },
      { key: "pixelRatio", light: 0.6, heavy: 1, saving: 16, noise: 0.2 },
    ],
  });
  test("the first step when it is enough; the deeper one only beyond, its saving never counted twice", () => {
    // (mini's target 37.5: 45 − 12 = 33 → 0.75 enough)
    expect(optimise(ladder(45), mini, "t").settings.pixelRatio).toBe(0.75);
    // (55 − 12 = 43 > 37.5 → 0.6: 55 − 16·1.2 = 35.8, not 55 − 26·1.2)
    const deep = optimise(ladder(55), mini, "t");
    expect(deep.settings.pixelRatio).toBe(0.6);
    expect(deep.p95Estimated).toBeCloseTo(35.8, 1);
  });

  test("the M1 Max's heat: its floor judged hot — a cool 25 ms frame (under 30) not enough", () => {
    const p = optimise(ladder(25), m1max, "t");
    expect(m1max.heat).toBe(1.5);
    expect(p.settings.pixelRatio).toBeDefined();
  });
});

// EW1 (Sam's D30, 16 Dec 2026): a Windows PC with a small graphics card — a dedicated NVIDIA/AMD card measured down to tier 2 or under —
// is the class « windows-small », floor 30, aim 60; no such machine measured: kerr-mini's profiles, its own budget, estimated.
describe("EW1 — the estimated class of a Windows PC with a small graphics card", () => {
  const win = (o: Partial<MachineFingerprint>) =>
    fp({ vendor: "nvidia", architecture: "turing", cores: 12, dpr: 1, screen: [1920, 1080], windows: true, tierLevel: 2, ...o });
  test("recognised by Windows, an NVIDIA or AMD card, the tier measured at 2 or under", () => {
    expect(recogniseMachine(win({}))?.id).toBe("windows-small");
    expect(recogniseMachine(win({ vendor: "amd", architecture: "rdna-2", tierLevel: 1 }))?.id).toBe("windows-small");
    // (negative: the guessed tier of a dedicated card — 3 —, a Mac, an Intel iGPU, a tier not known yet)
    expect(recogniseMachine(win({ tierLevel: 3 }))).toBeNull();
    expect(recogniseMachine(win({ windows: false }))).toBeNull();
    expect(recogniseMachine(win({ vendor: "intel" }))).toBeNull();
    expect(recogniseMachine(win({ tierLevel: undefined }))).toBeNull();
    // (the lab's Macs still theirs, whatever their tier)
    expect(recogniseMachine(fp({ tierLevel: 1 }))?.id).toBe("m1max");
  });
  test("its profiles kerr-mini's precision values, its own budget (60 images/s), said estimated, one object each", () => {
    const c = MACHINE_CLASSES.find((x) => x.id === "windows-small")!;
    expect(c.floorFps).toBe(30);
    expect(c.estimated).toBe(true);
    for (const mini of PROFILES.filter((p) => p.machine === "kerr-mini")) {
      const p = profileFor("windows-small", mini.env, PROFILES)!;
      expect(p.machine).toBe("windows-small");
      expect({ ...p.settings, realtimeBudget: 0 }).toEqual({ ...mini.settings, realtimeBudget: 0 });
      expect(p.settings.realtimeBudget).toBe(17);
      expect(p.source).toContain("estimated");
      expect(profileFor("windows-small", mini.env, PROFILES)).toBe(p);
    }
    // (negative: a class that borrows nothing has no profile where it was not measured)
    expect(profileFor("m1max", "E-PISTE" as never, [])).toBeNull();
  });
});

// EW3 (Sam, 22 Dec 2026): the lab's Windows laptop, louis-pc — RTX 4060 Laptop, 12 threads, 1× screen — is its own class, floor 30, aim
// 60, its profiles from its machine kit's sheet (orbit, Gargantua; the relief left out, unsettled).
describe("EW3 — louis-pc's class", () => {
  const louis = (o: Partial<MachineFingerprint>) =>
    fp({
      vendor: "nvidia",
      architecture: "lovelace",
      description: "",
      cores: 12,
      dpr: 1,
      screen: [1366, 768],
      windows: true,
      tierLevel: 3,
      ...o,
    });
  test("recognised by its card, its threads, its screen's ratio, Windows — at any tier", () => {
    const c = recogniseMachine(louis({}));
    expect(c).toMatchObject({ id: "louis-pc", floorFps: 30, aimFps: 60 });
    expect(c?.estimated).toBeUndefined();
    expect(recogniseMachine(louis({ tierLevel: 2 }))?.id).toBe("louis-pc");
    // (negative: another NVIDIA generation is windows-small at a small tier, nothing at tier 3; its Intel, a Mac, another screen ratio)
    expect(recogniseMachine(louis({ architecture: "turing", tierLevel: 2 }))?.id).toBe("windows-small");
    expect(recogniseMachine(louis({ architecture: "turing" }))).toBeNull();
    expect(recogniseMachine(louis({ vendor: "intel", architecture: "gen-12lp" }))).toBeNull();
    expect(recogniseMachine(louis({ windows: false }))).toBeNull();
    expect(recogniseMachine(louis({ dpr: 1.25 }))).toBeNull();
  });
  test("its profiles: the orbit and Gargantua measured, their budget its aim's", () => {
    const orbit = profileFor("louis-pc", "E-ORB", PROFILES);
    expect(orbit?.settings.realtimeBudget).toBe(17);
    expect(orbit?.source).toContain("louis-pc-2026-12-22");
    expect(profileFor("louis-pc", "E-ESP", PROFILES)?.machine).toBe("louis-pc");
    // (negative: the relief, unsettled on its sheet, has no profile)
    expect(profileFor("louis-pc", "E-RELIEF", PROFILES)).toBeNull();
  });
});
