import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// @class: contract
// The weather's panel (PLAN-METEO W2): opened by the HUD's Weather button (a real click), a preset chosen
// (a real click) — the setting, what is in force at the place below (its flight category) and the
// vertical cut drawn follow; the choice saved with the flight; the pause menu opens it too; the planisphere's weather layer toggled by a
// real click on the map's Weather button (PLAN-J7 J7-4: the map's bar took its clicks); in the image (W3), overcast reaches the tracer.
// Duration: ~2 min on kerr-mini.
// Done when: the weather in the image checked, the last test.

describe.skipIf(!E2E)("the weather's panel", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: 1440, height: 900, lang: "fr", hash: "scene=game:artemis" });
  });
  afterAll(() => {
    app?.close();
    stopServer();
  });

  const seen = () =>
    app.js<{ weather: string; category: string; ink: number }>(`(() => {
      const cv = document.querySelector("[data-testid=weather-cut]");
      const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
      let ink = 0;
      for (let i = 3; i < d.length; i += 16) ink += d[i] > 0 ? 1 : 0;
      return { weather: __bh.settings.weather, category: document.querySelector("[data-testid=weather-category]").dataset.category, ink };
    })()`);

  test("opened from the HUD; fair, then fog and storm chosen: the category, the cut, the save", async () => {
    await app.click("[data-testid=hud-weather]");
    await app.waitFor(`!!document.querySelector("[data-testid=weather-panel]")`, 5000);
    await Bun.sleep(600);
    const fair = await seen();
    expect(fair.weather).toBe("fair");
    expect(fair.category).toBe("VFR");
    expect(fair.ink).toBeGreaterThan(200);
    await app.click("[data-testid=weather-fog]");
    await Bun.sleep(700);
    const fog = await seen();
    expect(fog.weather).toBe("fog");
    expect(fog.category).toBe("LIFR");
    await app.click("[data-testid=weather-storm]");
    await Bun.sleep(700);
    const storm = await seen();
    expect(storm.category).toBe("IFR");
    // (more drawn: the decks, the rain)
    expect(storm.ink).toBeGreaterThan(fair.ink);
    // (the flight saved: its weather with it)
    expect(await app.js<string>(`__bh.game.snapshot("wx").settings.weather`)).toBe("storm");
    await app.scenario("Cloud and atmospheric settings in the weather panel");
    const edit = (key: string, value: string) =>
      app.js(`(() => {
      const field = document.querySelector('[data-testid="weather-${key}"]');
      field.value = "${value}";
      field.dispatchEvent(new Event(field.type==="range"?"input":"change",{bubbles:true}));
      return __bh.settings.${key};
    })()`);
    expect(await edit("cloudForm", "supercell")).toBe("supercell");
    expect(await edit("cloudDetail", "ultra")).toBe("ultra");
    expect(await edit("earthClouds", "0.65")).toBe(0.65);
    await app.click("[data-testid=weather-volumetricClouds]");
    expect(await app.js<boolean>("__bh.settings.volumetricClouds")).toBe(false);
    await app.click(".wx-air summary");
    expect(await edit("wind", "3")).toBe(3);
    expect(await app.js<number>("document.querySelectorAll('.wx-field').length")).toBe(43);
    expect(await app.js<string>("document.querySelector('.wx-band').textContent")).toContain("400–9000 m");
    await app.click("[data-testid=weather-volumetricClouds]");
    await app.shot("remote-results/weather-panel/cloud-controls.png");
    await app.click("[data-testid=weather-reset-clouds]");
    expect(
      await app.js<(string | number | boolean)[]>(
        "[__bh.settings.cloudForm,__bh.settings.cloudDetail,__bh.settings.volumetricClouds,__bh.settings.wind,__bh.settings.weather]",
      ),
    ).toEqual(["auto", "balanced", true, 3, "storm"]);
    await edit("wind", "1");
    await app.js('__bh.game.set("cloudForm","cirrus")');
    await app.waitFor('document.querySelector("[data-testid=weather-cloudForm]").value === "cirrus"', 3000);
    await app.click("[data-testid=weather-reset-clouds]");
    // (29 Dec 2026 — Sam: « ajouter des réglages pour la mer, activer, désactiver, qualité, peut-être dans le panneau météo »)
    await app.scenario("The sea: its state, its swell's way, up close or not, and reset");
    const held = (key: string) => app.js<boolean>(`document.querySelector('[data-testid="weather-${key}"]').disabled`);
    expect(await held("reset-sea")).toBe(true);
    expect(await held("seaFrom")).toBe(true);
    expect(await edit("seaState", "rough")).toBe("rough");
    expect(await held("seaFrom")).toBe(false);
    expect(await edit("seaFrom", "90")).toBe(90);
    // (Sam, 30 Dec 2026: the water's resolution here, 75 % at first)
    expect(await app.js<number>("__bh.settings.nearSeaRes")).toBe(0.75);
    for (const share of [0.6, 1]) expect(await edit("nearSeaRes", String(share))).toBe(share);
    expect(await held("nearSeaRes")).toBe(false);
    expect(await edit("nearSea", "off")).toBe("off");
    expect(await held("nearSeaRes")).toBe(true);
    // (what it does to the water itself: near-sea.e2e.test.ts)
    await app.js('document.querySelector("[data-testid=weather-sea]").scrollIntoView({ block: "center" })');
    await app.shot("remote-results/weather-panel/sea.png");
    await app.click("[data-testid=weather-reset-sea]");
    expect(await app.js<(string | number | boolean)[]>("[__bh.settings.seaState,__bh.settings.seaFrom,__bh.settings.nearSea,__bh.settings.nearSeaRes]")).toEqual([
      "auto",
      270,
      "medium",
      0.75,
    ]);
    expect(await held("reset-sea")).toBe(true);
    await app.scenario("Manual layers, visibility, wind and reset");
    await app.click(".wx-air summary");
    await app.click("[data-testid=weather-custom]");
    expect(await edit("wxSpeed", "12.5")).toBe(12.5);
    expect(await edit("wxFrom", "210")).toBe(210);
    await app.click("[data-testid=weather-group-1]");
    expect(await edit("wxVisibility", "600")).toBe(600);
    expect(await edit("wxFogTop", "120")).toBe(120);
    expect((await seen()).category).toBe("LIFR");
    await app.shot("remote-results/weather-panel/air.png");
    await app.click("[data-testid=weather-group-2]");
    expect(await edit("wx1Base", "850")).toBe(850);
    expect(await edit("wx1Cover", "85")).toBe(85);
    expect(await edit("sunShafts", "130")).toBe(130);
    expect(await app.js<number>("__bh.game.snapshot('manual').settings.wx1Base")).toBe(850);
    await app.shot("remote-results/weather-panel/layers.png");
    await app.click("[data-testid=weather-fair]");
    expect(await app.js<boolean>("document.querySelector('.wx-editor').hidden")).toBe(true);
    await app.click("[data-testid=weather-custom]");
    expect(await app.js<number>("__bh.settings.wxSpeed")).toBe(12.5);
    await app.click("[data-testid=weather-reset-conditions]");
    expect(await app.js<number>("__bh.settings.wxSpeed")).toBe(6);
    expect(await app.js<number>("__bh.settings.sunShafts")).toBe(130);
    await app.click("[data-testid=weather-reset-clouds]");
    await app.click("[data-testid=weather-storm]");
    await app.press("Escape");
    await app.waitFor(`!document.querySelector("[data-testid=weather-panel]")`, 3000);
  }, 60_000);

  test("the pause menu opens it", async () => {
    await app.press("Escape");
    // (since PLAN-TITRE-AAA E8 the entry is in its group's drawer)
    await app.waitFor(`!!document.querySelector("[data-testid=pause-group-world]")`, 5000);
    await app.click("[data-testid=pause-group-world]");
    await app.waitFor(`!!document.querySelector("[data-testid=pause-weather]")`, 5000);
    await app.click("[data-testid=pause-weather]");
    await app.waitFor(`!!document.querySelector("[data-testid=weather-panel]")`, 5000);
    await app.press("Escape");
  }, 30_000);

  test("the planisphere's weather layer: toggled by a real click, kept, drawn over the map", async () => {
    const ink = () =>
      app.js<number>(`(() => {
        // (the planisphere's 2D layer: the HUD's ground track, its canvas laid over the GPU's)
        const cv = [...document.querySelectorAll(".fl-root .gt-stage canvas.gt-canvas")].find((c) => c.getBoundingClientRect().width > 200);
        const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
        let s = 0;
        for (let i = 0; i < d.length; i += 64) s += d[i] + d[i + 1] + d[i + 2];
        return s;
      })()`);
    await app.js(`(__bh.settings.weather = "random", true)`);
    await app.press("KeyM");
    await Bun.sleep(800);
    await app.shot("remote-results/weather-panel/planisphere-meteo.png");
    await app.click("[data-testid=map-weather]");
    await Bun.sleep(1500);
    expect(await app.js<boolean>(`document.querySelector("[data-testid=map-weather]").classList.contains("on")`)).toBe(true);
    expect(await app.js<string>(`localStorage.getItem("kerr.map-weather")`)).toBe("1");
    const on = await ink();
    await app.click("[data-testid=map-weather]");
    await Bun.sleep(1500);
    const off = await ink();
    // (the zones, the arrows, the symbols: more drawn on the 2D layer)
    expect(on).toBeGreaterThan(off * 1.05);
    await app.press("KeyM");
  }, 60_000);

  test("in the image (W3): on the ground, overcast reaches the tracer — its layers, its kernel —; fair leaves it out", async () => {
    const wx = () =>
      app.js<{ p: number[]; key: number }>(`(() => {
        const r = __bh.renderer;
        return { p: Array.from(r.weatherBlock), key: r.featureKey };
      })()`);
    await app.js(`(__bh.settings.weather = "fair", __bh.game.land("earth", 28.573, -80.649), true)`);
    await app.waitFor(`!!__bh.renderer.earthMaps?.tier`, 90_000);
    await app.js(`(__bh.settings.weather = "overcast", true)`);
    await Bun.sleep(1500);
    const over = await wx();
    // (its weight, its two decks above the sea — the ground's height added —, their covers; the weather's kernel)
    expect(over.p[0]).toBe(1);
    // (the deck's base over the ground the block carries — p[16]: over the sea, the geoid's N, −29 m at Cape Canaveral; the absolute
    // 600 m read 571 there since the sea lies on the geoid, 23 Oct 2026)
    // (single floats: 599.99998, 29 Dec 2026)
    expect(over.p[4]! - over.p[16]!).toBeGreaterThanOrEqual(599.99);
    expect(over.p[6]).toBeCloseTo(0.95, 5);
    expect(over.p[10]).toBeCloseTo(0.5, 5);
    expect(over.key & 1024).toBe(1024);
    await app.js(`(__bh.settings.weather = "fair", true)`);
    await Bun.sleep(1500);
    const fair = await wx();
    expect(fair.p.slice(0, 16).every((x) => x === 0)).toBe(true);
    expect(fair.key & 1024).toBe(0);
  }, 150_000);

  test("the rain (W5): on the ground in the rain, the drops falling past the camera; fair, none", async () => {
    await app.js(`(__bh.settings.weather = "rain", true)`);
    await Bun.sleep(800);
    const r = await app.js<{ rain: number; v: number[] } | null>(`__bh.renderer.rain`);
    expect(r).not.toBeNull();
    expect(r!.rain).toBeCloseTo(0.6, 5);
    // (falling past a still camera — 7.2 m/s, the chase camera's axes near level —, carried by the wind)
    expect(r!.v[1]).toBeLessThan(-5);
    expect(Math.hypot(...r!.v)).toBeLessThan(25);
    await app.js(`(__bh.settings.weather = "fair", true)`);
    await Bun.sleep(800);
    expect(await app.js<unknown>(`__bh.renderer.rain`)).toBeNull();
  }, 60_000);

  test("Mars's dust storm (W6): on Mars, the Dust preset thickens its air and blows its grains; fair, none", async () => {
    await app.js(`(__bh.game.land("mars", 18.44, -102.55), __bh.settings.weather = "dust", true)`);
    await Bun.sleep(3000);
    const st = await app.js<{ dust: number; key: number; grains: boolean; rain: boolean }>(`(() => {
      const r = __bh.renderer;
      return { dust: r.paramsF[61 * 4 + 2], key: r.featureKey, grains: !!r.rain?.dust, rain: !!r.rain };
    })()`);
    expect(st.dust).toBe(1);
    expect(st.key & 1024).toBe(1024);
    expect(st.grains).toBe(true);
    await app.js(`(__bh.settings.weather = "rain", true)`);
    await Bun.sleep(800);
    // (no rain on Mars)
    expect(await app.js<unknown>(`__bh.renderer.rain`)).toBeNull();
    await app.js(`(__bh.settings.weather = "fair", true)`);
    await Bun.sleep(800);
    expect(await app.js<number>(`__bh.renderer.paramsF[61 * 4 + 2]`)).toBe(0);
  }, 90_000);
});
