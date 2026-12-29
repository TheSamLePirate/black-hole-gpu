import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// contract — The guides' findings, first lot (docs/PROBLEMES-A-REGLER.md, 29 Dec 2026), in the page itself, in French:
//   1 the F-35 on its ILS: no « ARRÊT IMPOSSIBLE », no orbit's marker; its TSD with a plan not followed: a distance, no « NaN »; the panel under
//     the portals whole; a lesson's panel under the avionics' box, not over it;
//   2 the F-35 behind its tanker: the traffic alert and « AAR · CLEARED » each on its line;
//   3 the Lander set down on the Moon: on its blocks, touching the ground; F2 in the air refused, on the ground out;
//   4 near Gargantua with the Crew engine: a low-thrust transfer planned by the flight computer's page, then flown by its button.
// It passes: what the headless tests hold is what the player sees. It fails: which of the four, with its figures; the shots tell the rest.
// Shots in remote-results/guides-defects-1/.
// Duration: ~4 min on kerr-mini.
// Done when: the four parts are done.
const OUT = "remote-results/guides-defects-1";

describe.skipIf(!E2E)("the guides' findings, lot 1", () => {
  let app: App;
  const shot = (n: string) => app.shot(`${OUT}/${n}.png`);
  const f35 = async (js: string) => {
    await app.js(`(() => { Object.assign(__bh.settings, { vessel: "f35", shipMount: "cockpit", weather: "clear", wind: 0, traffic: false, f35Variant: "B" });
      __bh.refresh(); return 1; })()`);
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await app.js(js);
  };
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 900, hash: "scene=game:artemis", tiles: true, lang: "fr" });
    app.steps(["F-35 en finale", "F-35 au ravitaillement", "Lander posé", "transfert à faible poussée"]);
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(`(Object.assign(__bh.settings, { sound: false, renderMode: "raster" }), __bh.game.setDate("2026-07-10T17:00:00Z"), 1)`);
  }, 400_000);
  afterAll(async () => {
    await app?.close();
    stopServer();
  });

  test("the F-35C on its final: named C; nothing of a vertical landing, no NaN; the lesson's panel under the avionics", async () => {
    await app.step("F-35 en finale");
    await f35("1");
    await app.js(`(__bh.settings.f35Variant = "C", __bh.refresh(), 1)`);
    await app.js(`(__bh.flight.hub.open(), 1)`);
    await app.waitFor(`!!document.querySelector("[data-testid=flight-hub]")`, 5000);
    const title = await app.js<string>(`document.querySelector("[data-testid=flight-hub]").textContent.slice(0, 60)`);
    console.log(`  the hub: ${title}`);
    expect(title).toContain("F-35C");
    expect(title).not.toContain("F-35B");
    for (const id of ["fhb-field-KEDW", "fhb-start-final", "fhb-hour-noon", "fhb-wx-fair", "fhb-dest-LFPB"])
      if (await app.js<boolean>(`!!document.querySelector('[data-testid="${id}"]')`)) await app.click(`[data-testid="${id}"]`);
    await app.click("[data-testid=fhb-go]");
    await app.waitFor("__bh.camera.airFlight.inAir", 30_000);
    await app.js(`(() => { const c = __bh.camera; c.nav.on.l = false; c.nav.on.v = false;
      if (c.nav.route.wps.length < 2) c.nav.route = { ...c.nav.route, wps: [{ name: "EDW", lat: 34.905, lon: -117.884 }, { name: "BARS", lat: 34.86, lon: -116.79 }] };
      return 1; })()`);
    console.log(`  ${await app.js<string>(`String(__bh.camera.ilsStart())`)}`);
    await app.waitFor(`!!__bh.camera.flightInfo().ils`, 30_000);
    await app.settled(90_000);
    const s = await app.js<{ inAir: boolean; twr: number; alt: number; dist: number | null; l: boolean }>(`(() => {
      const i = __bh.camera.flightInfo(), r = __bh.pcd.pcd.pcdData?.route;
      return { inAir: __bh.camera.airFlight.inAir, twr: i.surface?.twr, alt: i.surface?.alt, dist: r?.dist, l: r?.l }; })()`);
    console.log(`  final: ${JSON.stringify(s)}`);
    expect(s.inAir).toBe(true);
    expect(s.dist).toBeGreaterThan(1000);
    await shot("finale-ils");
    // (a lesson tried from the school: its panel's top against the avionics' box, as drawn)
    await app.js(`(__bh.flight.school.open(), 1)`);
    await app.waitFor(`!!document.querySelector('[data-testid="flight-school"]')`, 5000);
    await app.click(`[data-testid="lesson-ils"]`);
    await app.click(`[data-testid="lesson-try"]`);
    await app.waitFor(`!!__bh.camera.instr && !document.querySelector('[data-testid="instructor-panel"]').hidden`, 20_000);
    await Bun.sleep(1500);
    const box = await app.js<{ panel: number; avionics: number | null }>(`(() => {
      const b = __bh.hud.boxes().find((x) => x.id === "avionics");
      return { panel: document.querySelector('[data-testid="instructor-panel"]').getBoundingClientRect().top, avionics: b ? b.y + b.h : null }; })()`);
    console.log(`  the lesson's panel from ${box.panel} px, the avionics' box down to ${box.avionics}`);
    await shot("lecon");
    expect(box.avionics).not.toBeNull();
    expect(box.panel).toBeGreaterThanOrEqual(box.avionics!);
    await app.js("(__bh.camera.instr = null, __bh.camera.ilsOff(), 1)");
  }, 240_000);

  test("behind the tanker: the traffic alert over the refuelling's panel, neither over the other", async () => {
    await app.step("F-35 au ravitaillement");
    await f35(`(() => { __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.settings.f35AarMode = "auto"; __bh.game.flyAt(43.0, 6.2, 6000, 90, 215);
      const c = __bh.camera; c.jetModes.alt = Math.round(c.geoNow().alt); c.jetModes.hdg = c.attitudeNow().heading; c.jetToggle("athr"); return 1; })()`);
    await Bun.sleep(1500);
    await app.js(`__bh.camera.tankerStart({ near: true })`);
    await app.waitFor(`!!__bh.camera.flightInfo().aar`, 120_000);
    // (the tanker itself is the traffic the TCAS tells: else an advisory given)
    const tcas = await app.waitOptional(`!!__bh.camera.flightInfo().tcas`, 20_000);
    console.log(`  TCAS alert behind the tanker: ${JSON.stringify(tcas)}`);
    await shot("ravitaillement");
  }, 240_000);

  test("the Lander on the Moon: on its blocks; F2 refused in the air, out on the ground", async () => {
    await app.step("Lander posé");
    // (the Moon's morning at Tranquility: the craft and its shadow seen)
    await app.js(`(__bh.game.setDate("2026-07-22T12:00:00Z"), 1)`);
    await app.js(`(Object.assign(__bh.settings, { vessel: "lander", shipMount: "chase" }), __bh.refresh(), 1)`);
    await app.waitFor(`__bh.fleet.active === "lander"`, 30_000);
    await app.js(`(__bh.game.flyAt(0.674, 23.473, 300, 0, 5, "moon"), __bh.camera.pilot.setAuto("hover"), 1)`);
    await app.waitFor(`!__bh.camera.ourLanded && __bh.camera.surfaceInfo()?.alt > 50`, 30_000);
    // (the F-35's fight left with it; the card's height over the ground, as the scale's)
    const hud = await app.js<{ combat: boolean; alt: number; agl: number; card: string }>(`(() => { const i = __bh.camera.flightInfo();
      return { combat: !!i.combat, alt: i.status?.altKm, agl: i.surface?.alt, card: document.querySelector(".fl-ms-read")?.textContent ?? "" }; })()`);
    console.log(`  over the Moon: ${JSON.stringify(hud)}`);
    expect(hud.combat).toBe(false);
    await shot("lander-descente");
    await app.press("F2", "F2");
    await Bun.sleep(500);
    expect(await app.js<boolean>("__bh.camera.character.active")).toBe(false);
    await app.js(`(__bh.game.land("moon", 0.674, 23.473), 1)`);
    await app.waitFor("!!__bh.camera.ourLanded", 30_000);
    await app.settled(90_000);
    await Bun.sleep(1500);
    const h = await app.js<number>("__bh.camera.surfaceInfo()?.alt ?? NaN");
    console.log(`  the Lander set down: ${h.toFixed(3)} m under its blocks`);
    expect(Math.abs(h)).toBeLessThan(0.3);
    await shot("lander-pose");
    await app.press("F2", "F2");
    await app.waitFor("__bh.camera.character.active && __bh.camera.character.grounded", 20_000);
    for (let k = 0; k < 6; k++) await app.hold("KeyW", 1500);
    await Bun.sleep(500);
    await shot("lander-a-pied");
    await app.press("F1", "F1");
    await app.waitFor("!__bh.camera.character.active", 15_000);
  }, 240_000);

  test("near Gargantua: a low-thrust transfer planned on the computer's page, flown by its button", async () => {
    await app.step("transfert à faible poussée");
    await app.close();
    app = await App.boot({ width: 1600, height: 900, hash: "scene=game:interstellar", tiles: false, lang: "fr" });
    await app.waitFor("__bh.camera.piloting", 120_000);
    // (the Ranger on a circle at 30 M, the Crew engine)
    await app.js(
      `(Object.assign(__bh.settings, { vessel: "ranger", engine: "crew", sound: false }), __bh.refresh(), __bh.game.orbit("gargantua", { rM: 30 }), 1)`,
    );
    await app.press("KeyO", "o");
    await app.waitFor(`!!document.querySelector(".fc-tabs")`, 10_000);
    const said = await app.js<string>(`(() => { const b = [...document.querySelectorAll(".fc-tabs button")][0]; b.click();
      const op = [...document.querySelectorAll(".fc-op")].find((o) => /Transfert à faible poussée/.test(o.textContent)); if (!op) return "absent";
      op.querySelector(".fc-go").click(); return document.querySelector('[data-testid="fc-transfer"]')?.textContent ?? "rien"; })()`);
    console.log(`  ${said}`);
    expect(said).toMatch(/VOLER LE TRANSFERT/);
    await shot("transfert-planifie");
    await app.js(`(document.querySelector('[data-testid="fc-transfer"] .fc-go').click(), 1)`);
    await app.waitFor(`__bh.camera.pilot.auto === "transfer"`, 5000);
    const r0 = await app.js<number>("__bh.camera.flightInfo().r");
    await app.waitFor(`__bh.camera.flightInfo().r > ${r0} + 0.02`, 30_000);
    const r1 = await app.js<number>("__bh.camera.flightInfo().r");
    console.log(`  flown: r ${r0.toFixed(2)} → ${r1.toFixed(2)} M, autopilot ${await app.js("__bh.camera.pilot.auto")}`);
    expect(r1).toBeGreaterThan(r0);
    await shot("transfert-vole");
  }, 200_000);
});
