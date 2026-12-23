import { expect, test } from "bun:test";
import {
  automaticQuality,
  demotionEligible,
  dynamicResolutionOn,
  earthMapQuality,
  effectiveFpsCap,
  effectiveQuality,
  promotionEligible,
  skyBlockFloor,
} from "../src/quality-policy";
import { defaultSettings, QUALITY } from "../src/settings";
import { cappedRatio, tierAt } from "../src/tier";
import { MACHINE_CLASSES } from "../src/quality/profiles";

// (Sam, 18 Dec 2026: « Plafond 60fps sur M1 » — the M1 Max's class bounds the game at 60 when the player's cap is « Auto »)
test("the frame rate cap: the player's, else with Auto the machine class's", () => {
  const m1 = MACHINE_CLASSES.find((c) => c.id === "m1max");
  expect(m1?.fpsCap).toBe(60);
  expect(effectiveFpsCap({ fpsCap: 0 }, m1?.fpsCap)).toBe(60);
  // the player's choice wins, higher or lower
  expect(effectiveFpsCap({ fpsCap: 120 }, 60)).toBe(120);
  expect(effectiveFpsCap({ fpsCap: 30 }, 60)).toBe(30);
  // a machine with no cap of its class, or not recognised: the display's rate
  expect(effectiveFpsCap({ fpsCap: 0 }, MACHINE_CLASSES.find((c) => c.id === "kerr-mini")?.fpsCap)).toBe(0);
  expect(effectiveFpsCap({ fpsCap: 0 }, undefined)).toBe(0);
  expect(defaultSettings().fpsCap).toBe(0);
});

test("the Earth's sky over the raster's ground: a ray a block, finer with the stars out, no floor where the trace draws more", () => {
  const sky = { altKm: 2, farGround: true, cloudPass: true, stars: false };
  expect(skyBlockFloor(sky)).toBe(4);
  expect(skyBlockFloor({ ...sky, altKm: 60 })).toBe(4);
  // the Milky Way kept sharp
  expect(skyBlockFloor({ ...sky, stars: true })).toBe(2);
  // the ground past the raster's rings or the clouds the trace's own: the governor's choice alone
  expect(skyBlockFloor({ ...sky, farGround: false })).toBe(1);
  expect(skyBlockFloor({ ...sky, cloudPass: false })).toBe(1);
  // near the ground the raster's last ring passes the horizon by itself
  expect(skyBlockFloor({ ...sky, altKm: 1.49, farGround: false })).toBe(16);
  expect(skyBlockFloor({ ...sky, altKm: 1.5 })).toBe(4);
});

// (the Game quality as its preset sets it: automatic)
const game = () => ({
  ...defaultSettings(),
  ...QUALITY.game,
  quality: "game" as const,
  dynamicResolution: true,
  realtimeSubsampling: "auto" as const,
});
// (and its precision raised by hand)
const manual = () => ({ ...game(), realtimeSteps: 1000, realtimeEps: 0.05, targetSpp: 256, noiseThreshold: 0.01 });

test("weak GPU: Game automatic caps cost and exposes the effective sample target", () => {
  expect(effectiveQuality(game(), tierAt(1, "test"))).toEqual({
    realtimeSteps: 250,
    realtimeEps: 0.14,
    targetSpp: 16,
    noiseThreshold: 0.03,
    capped: true,
  });
});

test("manual precision and disabled noise convergence survive every hardware tier, Game automatic included (audit M8)", () => {
  for (const level of [0, 1, 2, 3, 4] as const) {
    for (const patch of [{}, { dynamicResolution: false }, { realtimeSubsampling: 1 as const }, { quality: "ultra" as const }]) {
      const s = { ...manual(), ...patch };
      expect(automaticQuality(s)).toBe(Object.keys(patch).length === 0);
      expect(effectiveQuality(s, tierAt(level, "test"))).toEqual({
        realtimeSteps: 1000,
        realtimeEps: 0.05,
        targetSpp: 256,
        noiseThreshold: 0.01,
        capped: false,
      });
    }
    expect(effectiveQuality({ ...game(), noiseThreshold: 0 }, tierAt(level, "test")).noiseThreshold).toBe(0);
  }
});

test("Game automatic caps only the values its preset set: one raised by hand is kept, the others capped", () => {
  expect(effectiveQuality({ ...game(), targetSpp: 128 }, tierAt(1, "test"))).toEqual({
    realtimeSteps: 250,
    realtimeEps: 0.14,
    targetSpp: 128,
    noiseThreshold: 0.03,
    capped: true,
  });
});

test("the dynamic resolution works at any quality it is turned on for, not only Game (audit M8)", () => {
  for (const quality of ["low", "medium", "high", "ultra", "realtime", "game"] as const) {
    const s = { ...game(), quality };
    expect(dynamicResolutionOn(s)).toBe(true);
    expect(dynamicResolutionOn({ ...s, dynamicResolution: false })).toBe(false);
    expect(dynamicResolutionOn({ ...s, realtimeSubsampling: 2 })).toBe(false);
  }
});

test("1080p tier 2 can lift its precision cap even without a pixel cap", () => {
  const tier = tierAt(2, "test");
  const s = game();
  const state = {
    automatic: true,
    benching: false,
    stable: true,
    pixelCapped: cappedRatio(1, 1920, 1080, tier.capMpx) < 1,
    precisionCapped: effectiveQuality(s, tier).capped,
    tier,
    scale: 1,
    block: 2,
    sinceDemotionMs: 61000,
    measuredMs: 5,
    budgetMs: 16,
  };
  expect(state.pixelCapped).toBe(false);
  expect(promotionEligible(state)).toBe(true);
  for (const patch of [
    { automatic: false },
    { benching: true },
    { stable: false },
    { scale: 0.5 },
    { block: 8 },
    { sinceDemotionMs: 60000 },
    { measuredMs: 0 },
    { measuredMs: 9 },
  ]) {
    expect(promotionEligible({ ...state, ...patch })).toBe(false);
  }
});

test("over budget at the floor demotes the tier, never while a Kerr Bench runs", () => {
  const state = { automatic: true, benching: false, stable: true, scale: 0.5, block: 8, measuredMs: 30, budgetMs: 16 };
  expect(demotionEligible(state)).toBe(true);
  for (const patch of [{ automatic: false }, { benching: true }, { stable: false }, { scale: 0.625 }, { block: 6 }, { measuredMs: 20 }]) {
    expect(demotionEligible({ ...state, ...patch })).toBe(false);
  }
});

test("Earth camera/vessel requests share the live cap; exports and manual mode retain high maps", () => {
  const weak = tierAt(1, "test");
  expect(earthMapQuality("high", true, false, weak, "high")).toBe("med");
  expect(earthMapQuality("high", true, true, weak, "high")).toBe("high");
  expect(earthMapQuality("high", false, false, weak, "high")).toBe("high");
  expect(earthMapQuality("high", true, true, weak, "med")).toBe("med");
  expect(earthMapQuality("high", true, true, weak, "none")).toBeNull();
  expect(earthMapQuality(null, false, true, weak, "high")).toBeNull();
});
