import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { CrewFrame } from "./lib/crew";

// A failure handled end to end from a crew tablet (docs/PLAN-CREW-COCKPIT.md CK3 — Sam: « pages systèmes vivantes, pannes et
// checklists, actions des checklists »). An A320 over the Paris region at 3 000 m by day; one tablet joined as the flight engineer, on
// its systems' view. Engine 1 catches fire (its failure set as the game's school does): the tablet shows MASTER WARN, the ECAM's ENG 1
// FIRE and its procedure; the thrust lever is the pilot's (his hand: idle); the rest from the tablet by real clicks — ENG MASTER 1 OFF,
// ENG 1 FIRE P/B PUSH, AGENT 1 DISCH when it turns cyan (AGENT 2 if the fire still burns, as the ECAM asks) —; the fire out, the
// warning gone from the pilot's ECAM and the tablet's; MASTER WARN silenced, STS: the STATUS page on the tablet.
//
// Done when: the eng1-fire failure dropped at the pilot's after the tablet's actions; ENG 1 FIRE no longer on either E/WD; the STATUS
// page shown. Duration: ~3 min (kerr-mini).

describe.skipIf(!E2E)("an A320 engine fire handled from a crew tablet", () => {
  let app: App;
  let code = "";
  const F = new CrewFrame({} as App, "crew-eng");
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/crew-ecam-fire";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  /** the tablet's E/WD lines */
  const tabletEw = () =>
    F.js<string[]>(`[...document.querySelectorAll('#ecam-ew .ecam-col:first-child .ecam-t')].map((e) => e.textContent.trim())`);
  const pilotEw = () => app.js<string[]>(`__bh.camera.a320Ecam.left().map((l) => l.colour + ':' + l.text.trim())`);
  /** the tablet's FAIRE on the line that reads `what` (its index found on the tablet's own E/WD) */
  const doLine = async (what: string) => {
    // (the button on the line that reads `what` — by its words: the list moves as lines are done; the tablet a snapshot behind, a line
    // just changed at the pilot's is refused there — « no longer on the ECAM » —: pressed again once the tablet has caught up, as a crew
    // member would)
    const q = `[...document.querySelectorAll('#ecam-ew .ecam-do')].find((b) => b.dataset.line.includes(${JSON.stringify(what)}))?.dataset.line`;
    const until = performance.now() + 30_000;
    for (let n = 1; ; n++) {
      await app.waitFor(F.w(`!!${q}`), 20_000);
      const line = await F.js<string>(q);
      // (the line gone between the look and the press — the agent's wait began —: looked for again)
      const r = await F.order(`.ecam-do[data-line="${line}"]`).catch((e: Error) => ({
        ok: false,
        what: what,
        msg: `No longer: ${e.message}`,
      }));
      console.log(`    ${what} (#${n}): ${r.ok ? "✓" : "✗"} ${r.what} — ${r.msg}`);
      if (r.ok || !/No longer/.test(r.msg) || performance.now() > until) {
        expect(r.what).toContain(what.replace(/\.+$/, ""));
        return r;
      }
      console.log(`      the pilot's E/WD then: ${(await pilotEw()).join(" | ")}`);
      await Bun.sleep(600);
    }
  };

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, lang: "fr", hash: "scene=game:artemis", tiles: true });
    (F as { app: App }).app = app;
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(`(() => {
      Object.assign(__bh.settings, { vessel: "a320", a320Start: "ready", traffic: false, weather: "fair", wind: 0, earthClouds: 0, sound: false });
      __bh.game.setDate("2026-07-10T11:00:00Z"); return 1; })()`);
    await app.waitFor(`__bh.fleet.active === "a320"`, 30_000);
    await app.js(`(() => { __bh.game.flyAt(48.45, 2.05, 3000, 0, 128); const c = __bh.camera;
      c.gearDown = false; c.airFlight.cfg.flaps = 0; c.pilot.throttle = 0.6; __bh.settings.shipMount = "cockpit"; __bh.refresh(); return 1; })()`);
    const simS = "__bh.sim.time * 4.925490947e-6 * __bh.settings.massSolar";
    const t0 = await app.js<number>(simS);
    await app.waitFor(`${simS} > ${t0 + 6} && !!__bh.camera.a320Fmgc && !!__bh.camera.a320Ecam`, 30_000);
    // (the pilot's holds: AP1 on, so the craft flies on while the engineer works)
    await app.js(`(() => { const c = __bh.camera; if (!c.a320Fmgc.ap) c.a320ApKey("ap"); return c.a320Fmgc.ap; })()`);
    await app.js(`(() => { __bh.net.setName("Sam"); return 1; })()`);
    await app.js(`__bh.net.create("A320")`);
    await app.waitFor(`!!__bh.net.net?.room`, 20_000);
    code = await app.js<string>(`__bh.net.net.room.code`);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("ENG 1 FIRE: the procedure done from the tablet, the fire out, the STATUS read", async () => {
    await app.scenario("Crew · feu moteur 1 de l'A320 traité depuis la tablette du mécanicien : ECAM, procédure, STATUS");
    app.steps(["la tablette du mécanicien", "le feu : l'ECAM", "la procédure depuis la tablette", "le feu éteint", "STATUS"]);

    await app.step("la tablette du mécanicien");
    await app.js(`(() => { const f = document.createElement('iframe'); f.id = 'crew-eng'; f.src = '/crew/';
      f.style.cssText = 'position:fixed;right:0;top:0;width:900px;height:1000px;border:0;z-index:99999'; document.body.append(f); return 1; })()`);
    await app.waitFor(`!!${F.w("__crew")}`, 20_000);
    await F.js(`(document.getElementById('station').value = 'engineer', __crew.join('${code}', 'Ben'))`);
    await app.waitFor(F.w(`!!__crew.net.room && __crew.post().station === 'engineer'`), 20_000);
    await F.js(`__crew.setView('schematic')`);
    await app.waitFor(F.w(`document.getElementById('mcp').dataset.kind === 'jsys' && !!document.getElementById('ecam-ew')`), 15_000);
    console.log(`  the tablet's E/WD: ${JSON.stringify(await tabletEw())}`);
    await app.stepDone("vue systèmes, ECAM");

    await app.step("le feu : l'ECAM");
    await app.js(`(() => { const c = __bh.camera; c.a320Fail.fail(c.a320Props, "eng1-fire"); return 1; })()`);
    await app.waitFor(F.w(`[...document.querySelectorAll('#ecam-ew .ecam-t')].some((e) => e.textContent.trim() === 'ENG 1 FIRE')`), 30_000);
    await app.waitFor(F.w(`document.getElementById('ecam-mw')?.dataset.lit === 'red'`), 5000);
    const ew0 = await tabletEw();
    console.log(`  the tablet's E/WD: ${ew0.join(" | ")}`);
    expect(ew0[0]).toBe("ENG 1 FIRE");
    const pilotTag = await F.js<number>(`document.querySelectorAll('#ecam-ew .ecam-pilot').length`);
    expect(pilotTag).toBeGreaterThan(0);
    await shot("c1-feu-moteur-tablette");
    await app.stepDone(`ENG 1 FIRE, ${ew0.length - 1} lignes ; la manette au pilote`);

    await app.step("la procédure depuis la tablette");
    // (the thrust lever: the pilot's hand — Sam's « tout sauf le manche » keeps the levers his until CK5)
    await app.js(`(() => { const c = __bh.camera; if (c.a320Fmgc.athr) c.a320ApKey("athr"); c.pilot.throttle = 0; return 1; })()`);
    expect((await doLine("ENG MASTER 1")).ok).toBeTrue();
    expect((await doLine("ENG 1 FIRE P/B")).ok).toBeTrue();
    // (AGENT 1 AFT 10 S, white — a wait —, then AGENT 1 cyan: discharged)
    expect((await doLine("AGENT 1..")).ok).toBeTrue();
    await app.stepDone("ENG MASTER 1, FIRE P/B, AGENT 1");

    await app.step("le feu éteint");
    const out = `!__bh.camera.a320Fail.active.has("eng1-fire")`;
    try {
      await app.waitFor(out, 8000);
    } catch {
      // (agent 1 failed it — one time in ten: AGENT 2, as the ECAM asks)
      console.log(`  still burning: ${(await pilotEw()).join(" | ")}`);
      expect((await doLine("AGENT 2..")).ok).toBeTrue();
      await app.waitFor(out, 8000);
    }
    await app.waitFor(
      F.w(`![...document.querySelectorAll('#ecam-ew .ecam-t')].some((e) => e.textContent.trim() === 'ENG 1 FIRE')`),
      10_000,
    );
    const ew1 = await pilotEw();
    console.log(`  the pilot's E/WD: ${ew1.join(" | ")}`);
    expect(ew1.some((l) => l.endsWith(":ENG 1 FIRE"))).toBeFalse();
    await shot("c2-feu-eteint-tablette");
    await app.stepDone(`feu éteint — ${ew1[0] ?? "—"}`);

    await app.step("STATUS");
    expect((await F.order("#ecam-mw")).ok).toBeTrue();
    expect((await F.order("#ecam-sts")).ok).toBeTrue();
    await app.waitFor(F.w(`!!document.querySelector('.ecam-sts')`), 10_000);
    const sts = await F.js<string>(`document.querySelector('.ecam-sts').textContent`);
    console.log(`  the tablet's STATUS: ${sts}`);
    await shot("c3-status-tablette");
    await app.stepDone("STATUS affiché");
  }, 360_000);

  test("its pedestal: the speed brake, the autobrake from the tablet, lit as the pilot's", async () => {
    const at = (group: string, k: number) => `#view-controls [aria-label="${group}"] button:nth-of-type(${k})`;
    const lit = (sel: string) => F.w(`document.querySelector('${sel}')?.getAttribute("aria-pressed") === "true"`);
    const c = "__bh.camera";
    for (const [group, k, so] of [
      ["Aérofreins", 2, `${c}.airBrake === 0.5`],
      ["Aérofreins", 1, `${c}.airBrake === 0`],
      ["Autofrein", 3, `${c}.a320.autobrake === 2`],
    ] as const) {
      const r = await F.order(at(group, k));
      console.log(`  ${r.ok ? "✓" : "✗"} ${r.what} — ${r.msg}`);
      expect([group, k, r.ok, await app.js<boolean>(so)]).toEqual([group, k, true, true]);
      await app.waitFor(lit(at(group, k)), 8000);
      // (held by the game, not only written: still so a second later)
      await Bun.sleep(1000);
      expect([group, k, await app.js<boolean>(so)]).toEqual([group, k, true]);
    }
    // (MAX: the rejected take-off's — refused in the air, in words)
    const max = await F.order(at("Autofrein", 4));
    console.log(`  ✗ ${max.what} — ${max.msg}`);
    expect(max.ok).toBeFalse();
    expect(max.msg).toContain("MAX");
    await shot("c4-leviers-a320");
  }, 90_000);
});
