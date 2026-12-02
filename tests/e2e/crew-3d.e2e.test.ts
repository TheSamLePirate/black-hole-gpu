import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { CrewFrame } from "./lib/crew";

// A little useful 3D on the crew's tablet (docs/PLAN-CREW-COCKPIT.md CK6 — Sam: « un peu de rendu 3D si besoin », « sans la vue du
// jeu »). An F-35 over Toulon with two AI wingmen, turning (its bank to read); one copilot tablet on its « Vue 3D »: ATTITUDE (the craft
// close, banked as the pilot's), FORMATION (the wingmen about it at their heights), APPROACH (Hyères's chosen from the tablet, the
// slope and the relief under the final, from the side). Each framing's drawing timed on the tablet, frame by frame, for 4 s.
//
// Done when: each framing drawn (segments > 0); the wingmen in FORMATION; the approach's runway named in APPROACH; the drawing's cost
// printed per framing (median, 95th, max [ms], the segments). Duration: ~2 min (kerr-mini).

describe.skipIf(!E2E)("the crew tablet's 3D view: attitude, formation, approach — its cost", () => {
  let app: App;
  let code = "";
  const F = new CrewFrame({} as App, "crew-3d");
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/crew-3d";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  /** the framing set by its button, its drawing timed every frame for 4 s: median, 95th, max [ms], segments */
  const frame = async (f: string) => {
    await F.click(`[aria-label="Cadrage"] button:nth-child(${{ attitude: 1, formation: 2, approach: 3 }[f]})`);
    await app.waitFor(F.w(`__crew.views.cam3d.frame === '${f}'`), 5000);
    const r = await F.js<{
      ms: number[];
      segs: number;
    }>(`new Promise((ok) => { const ms = []; let last = null; const t0 = performance.now();
      const tick = () => { const c = __crew.views.cost3d; if (c !== last) { ms.push(c.ms); last = c; }
        if (performance.now() - t0 < 4000) requestAnimationFrame(tick); else ok({ ms, segs: c.segs }); }; requestAnimationFrame(tick); })`);
    const s = [...r.ms].sort((a, b) => a - b);
    const q = (p: number) => s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? Number.NaN;
    const out = { frame: f, n: s.length, median: q(0.5), p95: q(0.95), max: s.at(-1) ?? Number.NaN, segs: r.segs };
    console.log(`  COST ${JSON.stringify(out)}`);
    return out;
  };

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, lang: "fr", hash: "scene=game:artemis", tiles: true });
    (F as { app: App }).app = app;
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, sound: false, wingmen: 2 }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await app.js(`(() => { __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.game.flyAt(42.95, 6.0, 1500, 60, 200); const c = __bh.camera;
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: 1500, hdg: Math.PI / 3, spd: 200 });
      Object.assign(__bh.settings, { shipMount: "cockpit", shipLookPitch: -14 }); return 1; })()`);
    await app.waitFor(`(__bh.camera.wing?.list.length ?? 0) >= 2`, 30_000);
    await app.js(`(() => { __bh.net.setName("Sam"); return 1; })()`);
    await app.js(`__bh.net.create("Vue 3D")`);
    await app.waitFor(`!!__bh.net.net?.room`, 20_000);
    code = await app.js<string>(`__bh.net.net.room.code`);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("attitude, formation, approach — drawn, timed", async () => {
    await app.scenario("Crew · la vue 3D de la tablette : attitude, formation, approche — son coût");
    app.steps(["la tablette, sa vue 3D", "ATTITUDE en virage", "FORMATION", "APPROCHE de Hyères"]);

    await app.step("la tablette, sa vue 3D");
    await app.js(`(() => { const f = document.createElement('iframe'); f.id = 'crew-3d'; f.src = '/crew/';
      f.style.cssText = 'position:fixed;right:0;top:0;width:900px;height:1000px;border:0;z-index:99999'; document.body.append(f); return 1; })()`);
    await app.waitFor(`!!${F.w("__crew")}`, 20_000);
    await F.js(`(document.getElementById('station').value = 'copilot', __crew.join('${code}', 'Ana'))`);
    await app.waitFor(F.w(`!!__crew.net.room && __crew.post().station === 'copilot'`), 20_000);
    await F.js(`__crew.setView('v3d')`);
    await app.waitFor(F.w(`__crew.views.view === 'v3d' && __crew.views.cost3d.segs > 0`), 15_000);
    await app.stepDone("vue 3D ouverte");

    await app.step("ATTITUDE en virage");
    // (a turn of 90° asked: the craft banked, its bank read in 3D)
    await app.js(`(() => { const c = __bh.camera; c.apSet({ hdg: Math.PI / 3 + Math.PI / 2 }); return 1; })()`);
    await app.waitFor(
      F.w(`Math.abs(__crew.views.model?.own?.()?.snapshot?.flight?.bank ?? __crew.model.own()?.snapshot?.flight?.bank ?? 0) > 0.15`),
      15_000,
    );
    const a = await frame("attitude");
    expect(a.segs).toBeGreaterThan(10);
    await shot("c1-attitude");
    await app.stepDone(`médiane ${a.median.toFixed(2)} ms, ${a.segs} segments`);

    await app.step("FORMATION");
    await app.waitFor(F.w(`(__crew.views.fleet ?? []).filter((m) => !m.you).length >= 2`), 15_000);
    const f = await frame("formation");
    expect(f.segs).toBeGreaterThan(30);
    await shot("c2-formation");
    await app.stepDone(`médiane ${f.median.toFixed(2)} ms, ${f.segs} segments`);

    await app.step("APPROCHE de Hyères");
    const sel = await F.js<{ ok: boolean; msg?: string }>(`__crew.actions.send('app.select', { field: 'LFTH' })`);
    expect(sel.ok).toBeTrue();
    await app.waitFor(F.w(`!!__crew.model.own()?.snapshot?.apprMap`), 20_000);
    const p = await frame("approach");
    expect(p.segs).toBeGreaterThan(20);
    console.log(
      `  the approach drawn: ${await F.js<string>(`(() => { const A = __crew.model.own().snapshot.apprMap; return A.field + ' ' + A.rwy + ' · ' + A.label; })()`)}`,
    );
    await shot("c3-approche");
    await app.stepDone(`médiane ${p.median.toFixed(2)} ms, ${p.segs} segments`);
  }, 300_000);
});
