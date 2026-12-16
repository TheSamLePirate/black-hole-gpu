import { expect, test } from "bun:test";
import { PROMO_FLARE_ON, promoDir, promoEnvChecked, promoLabel, promoRender, promoTimeout } from "./e2e/lib/promo-settings";

test("promo settings: the e2e's defaults (720p, raster at 0.5, every pixel, 24 i/s), the 1080p films' with PROMO_FULL", () => {
  expect(promoRender({})).toEqual({
    width: 1280,
    height: 720,
    hdr: false,
    pixelRatio: 1,
    subsampling: "auto",
    shading: "every",
    scale: 0.5,
    fps: 24,
    flare: 0,
    profile: false,
  });
  const full = promoRender({ PROMO_FULL: "1" });
  expect([full.width, full.height, full.scale]).toEqual([1920, 1080, 1]);
  // (PROMO_RES alone: 1080p at its own scale 1, unless said)
  expect(promoRender({ PROMO_RES: "1080" }).scale).toBe(1);
  expect(promoRender({ PROMO_RES: "1080", PROMO_SCALE: "0.75" }).scale).toBe(0.75);
});

test("promo settings: every choice Sam listed read, a value not offered refused by name", () => {
  const r = promoRender({
    PROMO_RES: "1080",
    PROMO_HDR: "1",
    PROMO_PIXEL_RATIO: "1.5",
    PROMO_SUBSAMPLING: "6",
    PROMO_SHADING: "quarter",
    PROMO_SCALE: "0.833",
    PROMO_FPS: "game",
    PROMO_FLARE: "on",
  });
  expect(r).toEqual({
    width: 1920,
    height: 1080,
    hdr: true,
    pixelRatio: 1.5,
    subsampling: 6,
    shading: "quarter",
    scale: 0.833,
    fps: "game",
    flare: PROMO_FLARE_ON,
    profile: false,
  });
  expect(promoRender({ PROMO_SUBSAMPLING: "auto", PROMO_FPS: "30" })).toMatchObject({ subsampling: "auto", fps: 30 });
  expect(() => promoRender({ PROMO_RES: "900" })).toThrow("PROMO_RES=900");
  expect(() => promoRender({ PROMO_SUBSAMPLING: "5" })).toThrow("PROMO_SUBSAMPLING=5");
  expect(() => promoRender({ PROMO_SHADING: "all" })).toThrow("PROMO_SHADING=all");
  expect(() => promoRender({ PROMO_FPS: "23.976" })).toThrow("PROMO_FPS");
  expect(() => promoRender({ PROMO_HDR: "yes" })).toThrow("PROMO_HDR");
});

test("promo settings: the dashboard's environment — only PROMO_* names through, values checked", () => {
  expect(promoEnvChecked({ PROMO_RES: "1080", PROMO_S: "12", PATH: "/x", E2E_SHOTS: "/etc" })).toEqual({
    PROMO_RES: "1080",
    PROMO_S: "12",
  });
  expect(() => promoEnvChecked({ PROMO_S: "1000" })).toThrow("PROMO_S");
  expect(() => promoEnvChecked({ PROMO_SCALE: "0.4" })).toThrow("PROMO_SCALE");
  expect(() => promoEnvChecked({ PROMO_WAIT: "yes" })).toThrow("PROMO_WAIT");
});

test("RM12 — PROMO_PROFILE: the machine's real profile, the settings it chooses refused when asked over it, its label", () => {
  const r = promoRender({ PROMO_PROFILE: "1", PROMO_FPS: "game", PROMO_FLARE: "1" });
  expect(r).toMatchObject({ profile: true, fps: "game", flare: PROMO_FLARE_ON, hdr: false });
  // (a quality setting asked over the profile: another game than the player's — refused, by name; SDR said explicitly is the same)
  expect(() => promoRender({ PROMO_PROFILE: "1", PROMO_PIXEL_RATIO: "1" })).toThrow("PROMO_PIXEL_RATIO");
  expect(() => promoRender({ PROMO_PROFILE: "1", PROMO_SCALE: "0.5", PROMO_SHADING: "every" })).toThrow("PROMO_SHADING, PROMO_SCALE");
  expect(() => promoRender({ PROMO_PROFILE: "1", PROMO_HDR: "1" })).toThrow("PROMO_HDR");
  expect(promoRender({ PROMO_PROFILE: "1", PROMO_HDR: "0" }).profile).toBe(true);
  expect(() => promoRender({ PROMO_PROFILE: "yes" })).toThrow("PROMO_PROFILE=yes");
  // (without it, the asked settings as before: negative witness)
  expect(promoRender({ PROMO_PROFILE: "0", PROMO_PIXEL_RATIO: "1.5" })).toMatchObject({ profile: false, pixelRatio: 1.5 });
  expect(promoLabel(r, undefined, "kerr-mini")).toBe(
    "720p SDR · la cadence du jeu, plan par plan · profil réel de kerr-mini · reflets 0.02",
  );
  expect(promoLabel(r, undefined, null)).toContain("machine inconnue");
  expect(promoEnvChecked({ PROMO_PROFILE: "1", PROMO_FPS: "game" })).toEqual({ PROMO_PROFILE: "1", PROMO_FPS: "game" });
  expect(() => promoEnvChecked({ PROMO_PROFILE: "1", PROMO_SUBSAMPLING: "2" })).toThrow("PROMO_SUBSAMPLING");
});

test("promo settings: label and folder", () => {
  expect(promoLabel(promoRender({ PROMO_FPS: "game" }), 31)).toContain("31 i/s (le jeu)");
  expect(promoLabel(promoRender({ PROMO_HDR: "1" }))).toContain("720p HDR10");
  expect(promoDir("bridges", {})).toBe("remote-results/promo-bridges");
  expect(promoDir("bridges", { E2E_SHOTS: "remote-results/dash/x/promo" })).toBe("remote-results/dash/x/promo");
});

test("any e2e filmed (E2E_RECORD): only the settings given applied, the page's size only when asked, the game's cadence by default", async () => {
  const { filmRate, filmSettings, filmSize } = await import("./e2e/lib/page-film");
  expect(filmSettings({})).toEqual({});
  expect(filmSize({})).toBeNull();
  expect(filmRate({})).toEqual({ fps: 60, game: true });
  expect(filmSettings({ PROMO_SHADING: "quarter", PROMO_SCALE: "0.75", PROMO_FLARE: "1", PROMO_SUBSAMPLING: "4" })).toEqual({
    earthRasterShading: "quarter",
    earthRasterScale: 0.75,
    lensFlare: 0.02,
    realtimeSubsampling: 4,
  });
  expect(filmSize({ PROMO_RES: "1080" })).toEqual({ width: 1920, height: 1080 });
  expect(filmRate({ PROMO_FPS: "24" })).toEqual({ fps: 24, game: false });
  expect(filmRate({ PROMO_FPS: "game" })).toEqual({ fps: 60, game: true });
});

test("a film's settings ride in the page's link (read at its start): the test's hash kept as written, nothing added when none asked", async () => {
  const { filmHash } = await import("./e2e/lib/page-film");
  const scene = `scene=${encodeURIComponent("Jupiter: from orbit")}`;
  expect(filmHash(scene, {})).toBe(scene);
  expect(filmHash("", { lensFlare: 0.02 })).toBe("lensFlare=0.02");
  const h = filmHash(scene, { earthRasterShading: "quarter", realtimeSubsampling: 4 });
  expect(h).toBe(`${scene}&earthRasterShading=quarter&realtimeSubsampling=4`);
  // (as the page reads it: urlstate's loadFromUrl over URLSearchParams — the scene's name whole)
  const p = new URLSearchParams(h);
  expect(p.get("scene")).toBe("Jupiter: from orbit");
  expect(p.get("realtimeSubsampling")).toBe("4");
});

test("a film's time limit counts its canvas's pixels: a test at ratio 1 keeps its own, a final at ratio 2 four times it", () => {
  expect(promoTimeout(7_200_000, {})).toBe(7_200_000);
  expect(promoTimeout(7_200_000, { PROMO_PIXEL_RATIO: "0.5" })).toBe(7_200_000);
  expect(promoTimeout(7_200_000, { PROMO_PIXEL_RATIO: "1.5" })).toBe(16_200_000);
  expect(promoTimeout(2_400_000, { PROMO_PIXEL_RATIO: "2" })).toBe(9_600_000);
});
