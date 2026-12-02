import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The mission editor's tools (docs/PLAN-GUERRE-AAA.md W11d — Sam: « tous les outils nécessaires pour prévisualiser, planifier, mesurer,
// placer des objets… afin de pouvoir facilement créer des missions »). By real clicks: an airfield found by its code (LFTH) and the start
// set there; the ruler from Toulon to Nice (its total checked against the WGS84 geodesic); a tank dropped by the Route Napoléon — on the
// road, a convoy's —, duplicated, the duplicate undone and redone; the preview played (the tank moving along its road); the timeline; the
// game's own view over the tank, and back to the editor.
//
// Done when: each tool acts as said, its figures checked. Duration: about 1.5 min (kerr-mini).

describe.skipIf(!E2E)("the mission editor's tools: find, measure, snap, duplicate, undo, preview, timeline, the game's view", () => {
  let app: App;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-editor-tools";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  const E = `__bh.flight.missions.editor`;
  /** a real click on the editor's map at a place */
  const clickAt = async (lat: number, lon: number) => {
    const p = await app.js<{ x: number; y: number }>(`(() => { const mv = ${E}.map; const [x, y] = mv.toScreen(${lat}, ${lon});
      const r = mv.canvas.getBoundingClientRect(); return { x: r.left + x, y: r.top + y }; })()`);
    await app.mouse("move", p.x, p.y);
    await app.mouse("down", p.x, p.y);
    await app.mouse("up", p.x, p.y);
    await Bun.sleep(200);
  };

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, lang: "fr", hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, sound: false }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("each tool, by real clicks", async () => {
    await app.scenario("Outils de l'éditeur · chercher, mesurer, accrocher, dupliquer, annuler, aperçu, chronologie, voir dans le jeu");
    app.steps([
      "chercher LFTH",
      "la règle Toulon → Nice",
      "un char accroché à la route",
      "dupliquer, annuler, refaire",
      "l'aperçu, la chronologie",
      "voir dans le jeu",
    ]);

    await app.step("chercher LFTH");
    await app.js(`(() => { __bh.flight.challenges.open(); return 1; })()`);
    await app.click(`[data-testid="chp-msn-new"]`);
    await app.waitFor(`!!document.querySelector('[data-testid="mission-editor"]')`, 5000);
    const wide = await app.js<number>(`document.querySelector('[data-testid="mission-editor"]').getBoundingClientRect().width`);
    console.log(`  the editor: ${Math.round(wide)} px wide of 1600`);
    expect(wide).toBeGreaterThan(1400);
    await app.js(`(() => { const i = document.querySelector('[data-testid="me-search"]'); i.value = "LFTH"; return 1; })()`);
    await app.click(`[data-testid="me-search-go"]`);
    await app.waitFor(`document.querySelectorAll('.me-found').length >= 1`, 15_000);
    await app.js(
      `(() => { [...document.querySelector('.me-found').querySelectorAll('button')].find((b) => /Départ ici|Start here/.test(b.textContent)).click(); return 1; })()`,
    );
    const st = await app.js<{ lat: number; lon: number }>(`${E}.draft.start`);
    console.log(`  the start at LFTH: ${st.lat.toFixed(4)}, ${st.lon.toFixed(4)}`);
    expect(Math.abs(st.lat - 43.097)).toBeLessThan(0.02);
    expect(Math.abs(st.lon - 6.146)).toBeLessThan(0.02);
    await app.stepDone(`départ à ${st.lat.toFixed(3)}, ${st.lon.toFixed(3)}`);

    await app.step("la règle Toulon → Nice");
    await app.js(`(() => { ${E}.map.flyTo(43.4, 6.6, 8, 0.1); return 1; })()`);
    await Bun.sleep(600);
    await app.click(`[data-testid="me-tool-measure"]`);
    await clickAt(43.1242, 5.928);
    await clickAt(43.7102, 7.262);
    const ruler = await app.js<{ n: number; km: string }>(
      `(() => ({ n: ${E}.ruler.length, km: document.querySelector('[data-testid="me-ruler-clear"]')?.parentElement?.querySelector('b')?.textContent ?? "" }))()`,
    );
    console.log(`  the ruler: ${ruler.n} points, ${ruler.km}`);
    expect(ruler.n).toBe(2);
    const km = Number.parseFloat(ruler.km);
    // (clicked on the map — a pixel or two off each end at this zoom: the geodesic's 126.1 km within 2 km)
    expect(Math.abs(km - 126.1)).toBeLessThan(2);
    await shot("t1-regle");
    await app.click(`[data-testid="me-ruler-clear"]`);
    await app.stepDone(`règle ${ruler.km}`);

    await app.step("un char accroché à la route");
    await app.js(`(() => { ${E}.map.flyTo(43.864, 6.486, 13, 0.1); return 1; })()`);
    await Bun.sleep(600);
    await app.click(`[data-testid="me-tool-tank"]`);
    await clickAt(43.8642, 6.4864);
    const tank = await app.js<{ road: { id: string; s: number } | null; n: number }>(
      `(() => { const u = ${E}.draft.units.at(-1); return { road: u.road ?? null, n: ${E}.draft.units.length }; })()`,
    );
    console.log(`  the tank: ${JSON.stringify(tank)}`);
    expect(tank.road?.id).toBe("napoleon");
    await app.stepDone(`sur la route ${tank.road?.id} à ${tank.road?.s} m`);

    await app.step("dupliquer, annuler, refaire");
    await app.js(
      `(() => { [...document.querySelectorAll('.me-card')].at(-1).querySelector('button[title="Dupliquer"], button[title="Duplicate"]').click(); return 1; })()`,
    );
    await app.waitFor(`${E}.draft.units.length === ${tank.n + 1}`, 3000);
    await app.click(`[data-testid="me-undo"]`);
    await app.waitFor(`${E}.draft.units.length === ${tank.n}`, 3000);
    await app.click(`[data-testid="me-redo"]`);
    await app.waitFor(`${E}.draft.units.length === ${tank.n + 1}`, 3000);
    await app.stepDone("dupliqué, annulé, refait");

    await app.step("l'aperçu, la chronologie");
    const s0 = await app.js<{ lat: number; lon: number }>(
      `(() => { const d = ${E}.draft; return { lat: d.units[0].lat, lon: d.units[0].lon }; })()`,
    );
    await app.click(`[data-testid="me-preview-play"]`);
    await app.waitFor(`(${E}.previewT ?? 0) > 120`, 15_000);
    await shot("t2-apercu");
    await app.click(`[data-testid="me-preview-play"]`);
    const T = await app.js<number>(`${E}.previewT`);
    console.log(`  the preview at T+${Math.round(T)} s; the tank from ${s0.lat.toFixed(4)}, ${s0.lon.toFixed(4)} along its road`);
    await app.click(`[data-testid="me-tab-triggers"]`);
    await app.waitFor(`!!document.querySelector('[data-testid="me-timeline"]')`, 3000);
    await shot("t3-chronologie");
    await app.click(`[data-testid="me-tab-map"]`);
    await app.stepDone(`aperçu joué jusqu'à T+${Math.round(T)} s`);

    await app.step("voir dans le jeu");
    await app.js(`(() => { ${E}.sel = ${E}.draft.units[0].id; ${E}.refresh(); return 1; })()`);
    await app.click(`[data-testid="me-view"]`);
    await app.waitFor(`!!document.querySelector('[data-testid="me-back"]')`, 5000);
    await app.settled(60_000);
    await shot("t4-vue-jeu");
    await app.click(`[data-testid="me-back"]`);
    await app.waitFor(
      `!document.querySelector('[data-testid="me-back"]') && document.querySelector('[data-testid="mission-editor"]').getBoundingClientRect().width > 0`,
      5000,
    );
    await app.stepDone("vu dans le jeu, retour à l'éditeur");
  }, 300_000);
});
