import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// __bh.verify in the real page (docs/PLAN-VERIFICATION-REELLE.md V3): the monitor of the game's invariants wired to the frame loop and
// to __bh.step, its witness, and its line in the Labo. An F-35 placed frozen 3 000 m over Edwards (no tiles: the world map's relief),
// flown by steps: an orbit, then the ILS (the last order wins) — the monitor clean, its guidance steps counted, the state "f35:ils";
// two automations then written behind the arbiter's back — the monitor reports FLT-1 with its frames; Backspace's release, clean
// again; the Labo opened (⇧M) on "invariants": the line shows the monitor, its Witness button clicked by a real pointer — caught.
// What it learns: passing, the page watches its own invariants and the e2e journeys can trust verifyClean; failing, which link broke
// (the loop's tick, the step's, the Labo's line, the witness).
// Done when: the clean flight, the injected fault reported, the release clean, and the Labo's witness caught — 0 JS error.
// Duration: ~40 s on this Mac.

const OUT = "remote-results/verify-monitor";

describe.skipIf(!E2E)("__bh.verify: the game's invariants watched in the real page", () => {
  let app: App;
  const report = () =>
    app.js<{ ok: boolean; frames: number; state: string; steps: number; violations: { id: string; why: string; frames: number }[] }>(
      "__bh.verify.report()",
    );
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1440, height: 900, hash: "scene=game:artemis", tiles: false });
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.waitFor(`__bh.relief("earth", 34.905, -117.884) > 100`, 60_000);
  }, 180_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("1. an F-35 flown by steps through an orbit then the ILS: the monitor clean, its steps counted", async () => {
    // (rule 13 of E2E-VOLS: frozen the whole test, flown by steps — no glide at idle, nothing left to the wall clock)
    const placed = await app.js<{ craft: string; alt: number }>(`(() => {
      __bh.freeze(true); __bh.game.setDate("2026-06-21T18:00:00Z"); __bh.settings.vessel = "f35"; __bh.settings.wind = 0;
      for (let i = 0; i < 5; i++) __bh.step(1 / 30);
      __bh.game.flyAt(34.905, -117.884, 3000, 90, 200);
      const c = __bh.camera; c.pilot.throttle = 0.7; c.pilot.engineNow = 0.7;
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      __bh.verify.reset();
      return { craft: __bh.fleet.active, alt: Math.round(c.geoNow().alt) };
    })()`);
    console.log(`  placed: ${JSON.stringify(placed)}`);
    expect(placed.craft).toBe("f35");
    expect(placed.alt).toBeGreaterThan(2000);
    const said = await app.js<string[]>(`(() => {
      const c = __bh.camera, out = [];
      out.push(c.orbitStart()); for (let i = 0; i < 30; i++) __bh.step(1 / 30);
      out.push(String(c.ilsStart())); for (let i = 0; i < 30; i++) __bh.step(1 / 30);
      return out;
    })()`);
    console.log(`  said: ${said.join(" · ")}`);
    const r = await report();
    console.log(`  monitor: ${r.frames} frames, ${r.steps} steps, now ${r.state}, ${r.violations.length} violation(s)`);
    expect(r.violations).toEqual([]);
    expect(r.frames).toBeGreaterThanOrEqual(60);
    expect(r.steps).toBeGreaterThanOrEqual(2);
    expect(r.state).toBe("f35:ils");
    await app.shot(`${OUT}/1-ils.png`);
  }, 60_000);

  test("2. two automations written behind the arbiter's back are reported; Backspace's release clean again", async () => {
    const r = await app.js<{ ok: boolean; violations: { id: string; why: string; frames: number }[] }>(`(() => {
      const c = __bh.camera, g = c.geoNow();
      c.orbitMode = { lat: g.lat, lon: g.lon, R: 4000, dir: 1 };
      for (let i = 0; i < 3; i++) __bh.step(1 / 30);
      return __bh.verify.report();
    })()`);
    console.log(`  injected: ${r.violations.map((v) => `${v.id} ${v.why} (${v.frames} frames)`).join(" · ")}`);
    expect(r.ok).toBe(false);
    expect(r.violations.find((v) => v.id === "FLT-1:ONE-GUIDANCE")?.why).toContain("ils + orbit");
    const after = await app.js<{ ok: boolean; state: string }>(`(() => {
      __bh.verify.reset(); __bh.camera.releaseAircraft();
      for (let i = 0; i < 5; i++) __bh.step(1 / 30);
      return __bh.verify.report();
    })()`);
    console.log(`  released: ${JSON.stringify(after.state)} ok ${after.ok}`);
    expect(after.ok).toBe(true);
    expect(after.state).toBe("f35:idle");
  }, 60_000);

  test("3. the Labo's line shows the monitor and its Witness button, clicked, is caught", async () => {
    expect((await app.js<{ caught: boolean }>("__bh.verify.witness()")).caught).toBe(true);
    // (the player's way: the settings' common search finds the Labo's control — ⇧M in flight is the NAV, not the Labo)
    await app.js("(__bh.menu.settings(), 1)");
    await app.waitFor(`!!document.querySelector("[data-testid=settings-search]")`, 5000);
    await app.js(`(() => { const i = document.querySelector("[data-testid=settings-search]"); i.value = "invariants";
      i.dispatchEvent(new Event("input")); return true; })()`);
    await app.waitFor(`!!document.querySelector("[data-testid=settings-lab-verifyWatch]")`, 5000);
    await app.click("[data-testid=settings-lab-verifyWatch]");
    await app.waitFor(`!document.getElementById("panel").classList.contains("collapsed")`, 5000);
    await app.waitFor(`!!document.querySelector("[data-testid=settings-verify-line]")`, 5000);
    await app.click("[data-testid=settings-verify-witness]");
    await app.waitFor(`/caught|détecté/.test(document.querySelector("[data-testid=settings-verify-line]").textContent)`, 5000);
    const line = await app.js<string>(`document.querySelector("[data-testid=settings-verify-line]").textContent`);
    console.log(`  Labo: ${line}`);
    expect(line).toMatch(/Clean|Propre/);
    await app.shot(`${OUT}/3-labo.png`);
    expect(app.cdp.errors).toEqual([]);
  }, 60_000);
});
