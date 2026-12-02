import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { CrewFrame } from "./lib/crew";

// The fleet and the fight from a crew tablet (docs/PLAN-CREW-COCKPIT.md CK4 — Sam: « flotte sur carte, ordres au doigt, plans de chaque
// membre, interceptions, ravitaillement »). An F-35 over Toulon with two AI wingmen; one tablet joined as the flight lead (LEAD), on
// its map. Each step a menu opened as a touch opens it (a member's track, a place, a target) and its order pressed by a real click: Two
// sent to orbit where it is, Three sent to a place touched — their orders drawn on the map —; the fight: a hostile given to Two; an
// A320 added to the fleet and intercepted by the pilot's F-35; the tanker called from the tablet's AAR panel.
//
// Done when: at the pilot's, Two orbiting, Three on its goto, Two given the hostile, the F-35's intercept running on the A320, the
// refuelling engaged; the tablet's map holding the members' orders and the target line. Duration: ~3 min (kerr-mini).

describe.skipIf(!E2E)("the fleet and the fight from the flight lead's tablet", () => {
  let app: App;
  let code = "";
  const F = new CrewFrame({} as App, "crew-lead");
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/crew-fleet-map";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  const order = async (sel: string) => {
    const r = await F.order(sel);
    console.log(`    ${sel}: ${r.ok ? "✓" : "✗"} ${r.what} — ${r.msg}`);
    expect(r.ok).toBeTrue();
    return r;
  };
  const wing = (k: number) =>
    app.js<{ order: string | null; target: string | null }>(
      `(() => { const c = __bh.camera, w = c.wing?.list.find((x) => x.k === ${k}); return { order: w?.order?.kind ?? null, target: c.assigns?.get('wng:${k}')?.name ?? null }; })()`,
    );

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, lang: "fr", hash: "scene=game:artemis", tiles: true });
    (F as { app: App }).app = app;
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, sound: false, wingmen: 2, f35Invulnerable: true, f35EnemyMissiles: false }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await app.js(`(() => { __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.game.flyAt(43.0, 6.1, 3000, 0, 230); const c = __bh.camera;
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: 0, spd: 230 });
      Object.assign(__bh.settings, { shipMount: "cockpit", shipLookPitch: -14 }); return 1; })()`);
    await app.waitFor(`(__bh.camera.wing?.list.length ?? 0) >= 2`, 30_000);
    await app.js(`(() => { __bh.net.setName("Sam"); return 1; })()`);
    await app.js(`__bh.net.create("Patrouille")`);
    await app.waitFor(`!!__bh.net.net?.room`, 20_000);
    code = await app.js<string>(`__bh.net.net.room.code`);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("orbit, goto, a target given, an intercept, the tanker — from the tablet", async () => {
    await app.scenario("Crew · la flotte et le combat depuis la tablette du chef de patrouille : carte, ordres au doigt");
    app.steps([
      "la tablette LEAD, sa carte",
      "Deux en orbite, Trois envoyé",
      "une cible donnée à Deux",
      "une interception",
      "le ravitailleur",
    ]);

    await app.step("la tablette LEAD, sa carte");
    await app.js(`(() => { const f = document.createElement('iframe'); f.id = 'crew-lead'; f.src = '/crew/';
      f.style.cssText = 'position:fixed;right:0;top:0;width:900px;height:1000px;border:0;z-index:99999'; document.body.append(f); return 1; })()`);
    await app.waitFor(`!!${F.w("__crew")}`, 20_000);
    await F.js(`(document.getElementById('station').value = 'fleet', __crew.join('${code}', 'Cal'))`);
    await app.waitFor(F.w(`!!__crew.net.room && __crew.post().station === 'fleet'`), 20_000);
    await F.js(`__crew.setView('map')`);
    await app.waitFor(F.w(`(__crew.views.fleet ?? []).filter((m) => !m.you).length >= 2`), 15_000);
    console.log(
      `  the tablet's fleet: ${await F.js<string>(`JSON.stringify(__crew.views.fleet.map((m) => m.k + ' ' + m.name + ' ' + m.order))`)}`,
    );
    await app.stepDone("flotte reçue sur la carte");

    await app.step("Deux en orbite, Trois envoyé");
    // (Two's track touched: its menu, « Orbite ici »)
    await F.js(`__crew.views.onContact('wng:2', 300, 300)`);
    await order("#ctx-fleet-orbit");
    // (a place touched 15 km north-east: « Envoyer Trois ici »)
    const g = await app.js<{ lat: number; lon: number }>(`__bh.camera.geoNow()`);
    await F.js(`__crew.views.onGround({ lat: ${g.lat + 0.1}, lon: ${g.lon + 0.12} }, 450, 250)`);
    await order("#ctx-fleet-goto-3");
    const w2 = await wing(2),
      w3 = await wing(3);
    console.log(`  at the pilot's: Two ${JSON.stringify(w2)}, Three ${JSON.stringify(w3)}`);
    expect(w2.order).toBe("orbit");
    expect(w3.order).toBe("goto");
    await app.waitFor(F.w(`__crew.views.fleet.filter((m) => m.path).length >= 2`), 10_000);
    await F.js(`(__crew.views.zoom = 10, __crew.views.request(), 1)`);
    await app.settled(30_000);
    await shot("c1-ordres-flotte-carte");
    await app.stepDone(`Deux ${w2.order}, Trois ${w3.order}`);

    await app.step("une cible donnée à Deux");
    await app.js(`(() => { __bh.game.fight("cuers-base"); return 1; })()`);
    await app.waitFor(`__bh.camera.combat?.status === "run"`, 30_000);
    await app.js(
      `(() => { const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: c.geoNow().track, spd: 230 }); return 1; })()`,
    );
    // (a hostile the tablet holds: its track touched, « Donner à Deux »)
    const hostile = `(__crew.model.contacts().find((t) => t.side === 'hostile')?.id ?? null)`;
    await app.waitFor(F.w(`!!${hostile}`), 20_000);
    const hid = await F.js<string>(hostile);
    await F.js(`__crew.views.onContact(${JSON.stringify(hid)}, 300, 300)`);
    await order("#ctx-fleet-give-2");
    const t2 = await wing(2);
    console.log(`  Two given: ${t2.target} (${hid})`);
    expect(t2.target).not.toBeNull();
    await app.waitFor(F.w(`!!__crew.views.fleet.find((m) => m.k === 2)?.tgt`), 10_000);
    await shot("c2-cible-donnee-carte");
    await app.stepDone(`Deux → ${t2.target}`);

    await app.step("une interception");
    // (an A320 added to the fleet from the tablet, then its track touched: « Intercepter » — the pilot's F-35 flies the intercept)
    const add = await F.js<{ ok: boolean; msg?: string }>(
      `__crew.actions.send('tool.run', { name: 'fleet', args: JSON.stringify({ action: 'add', type: 'a320' }) })`,
    );
    expect(add.ok).toBeTrue();
    await app.waitFor(`!!__bh.camera.wing?.list.find((w) => w.k >= 5)`, 15_000);
    const k = await app.js<number>(`__bh.camera.wing.list.find((w) => w.k >= 5).k`);
    await app.waitFor(F.w(`!!__crew.model.contacts().find((t) => t.id === 'wng:${k}')`), 15_000);
    await F.js(`__crew.views.onContact('wng:${k}', 300, 300)`);
    await order("#ctx-intercept");
    await app.waitFor(`!!__bh.camera.icpt`, 10_000);
    console.log(
      `  the F-35's intercept: ${await app.js<string>(`JSON.stringify(__bh.camera.icpt, (k, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v)).slice(0, 200)`)}`,
    );
    await app.stepDone(`interception de n°${k}`);

    await app.step("le ravitailleur");
    await F.click(".ctx-close").catch(() => undefined);
    await F.js(`__crew.setView('pfd')`);
    await app.waitFor(F.w(`!!document.getElementById('mcp-tanker')`), 10_000);
    await F.openPop("#mcp-tanker");
    await order("#mcp-tanker");
    await app.waitFor(`!!__bh.camera.aar || __bh.camera.tankerPending != null`, 10_000);
    console.log(
      `  refuelling: ${await app.js<string>(`JSON.stringify({ aar: __bh.camera.aar?.phase ?? null, pending: __bh.camera.tankerPending ?? null })`)}`,
    );
    await F.js(`__crew.setView('map')`);
    await app.settled(30_000);
    await shot("c3-interception-ravitailleur");
    await app.stepDone("ravitailleur appelé");
  }, 360_000);
});
