import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The Charles de Gaulle (docs/PLAN-GUERRE-AAA.md, W7 — the asset supplied, built by scripts/build-carriers.ts: its model, its deck map,
// its map; its landing area, wires and two catapults measured on its deck): off Toulon, steaming into the wind; seen whole; the F-35C on
// its bow catapult — run up, fired, off and climbing —; then on its final 2.5 km out, the autopilot down the glide path on the ball, a
// wire caught, stopped, graded; the F-35B set down on its deck; then the carrier chosen as an approach by instruments (Sam: « les
// porte-avions sélectionnables comme piste d'atterrissage, approche aux instruments ILS »): the F-35C 45 km south, the CdG picked in the
// approach's airfields (R91), the approach armed — flown to it at angels 6, its Case III recovery taken over within 35 km.
//
// Done when: the carrier at sea; off the catapult over 60 m and climbing; a wire caught, graded OK, Fair or _OK_; the B on its deck;
// R91 among the approach's airfields, selected, armed inbound, its Case III recovery engaged within 35 km.
// Duration: about 4 min (kerr-mini).

const SEA = { lat: 42.95, lon: 6.0 };

describe.skipIf(!E2E)("the Charles de Gaulle off Toulon: its catapult, its wires, its deck", () => {
  let app: App;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-cdg";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  const around = async (yaw: number, pitch: number, dist: number) => {
    await app.js(`(() => { __bh.settings.shipMount = "around"; return 1; })()`);
    await Bun.sleep(300);
    await app.js(`(() => { Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }); return 1; })()`);
    await Bun.sleep(900);
  };
  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", traffic: false, weather: "fair", wind: 2, sound: false, wingmen: 0 }); __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("at sea, on its catapult, on its wires, the B on its deck", async () => {
    await app.scenario("Large de Toulon · le Charles de Gaulle · catapulte, brins, pont");
    app.steps([
      "le porte-avions en mer",
      "catapulte (F-35C)",
      "appontage sur les brins",
      "le F-35B posé sur le pont",
      "approche aux instruments du porte-avions (Case III)",
    ]);
    await app.step("le porte-avions en mer");
    await app.js(
      `(() => { Object.assign(__bh.settings, { f35Variant: "C" }); __bh.game.flyAt(${SEA.lat}, ${SEA.lon}, 300, 20, 140); for (let i = 0; i < 10; i++) __bh.step(1 / 30); const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: 300, hdg: (20 * Math.PI) / 180, spd: 140 }); return 1; })()`,
    );
    await Bun.sleep(1000);
    await app.js(`__bh.camera.carrierSpawn("cdg")`);
    await app.waitFor(`__bh.camera.carrierNow().some((c) => c.sp.kind === "cdg")`, 10_000);
    await app.waitFor(`!!__bh.camera.catLaunch(0)?.startsWith("Catapult")`, 30_000);
    await app.settled(90_000);
    await around(215, 22, 300);
    await shot("c1-cdg-whole");
    await app.stepDone("Charles de Gaulle en mer, F-35C sur la catapulte avant");

    await app.step("catapulte (F-35C)");
    await around(250, 8, 45);
    await shot("c2-cat-tension");
    await app.js(`(() => { __bh.settings.shipMount = "chase"; return 1; })()`);
    // (the shot fired while the scene settled — a slow tile load — is over by now: airborne, or already off and climbing)
    await app.waitFor(`__bh.camera.catRun?.phase === "airborne" || (!__bh.camera.catRun && __bh.camera.geoNow().alt > 30)`, 20_000);
    await Bun.sleep(2500);
    await shot("c3-cat-off");
    await app.waitFor(`!__bh.camera.catRun`, 30_000);
    const g = await app.js<{ alt: number; vs: number }>(`__bh.camera.geoNow()`);
    console.log(`  off the catapult, ${g.alt.toFixed(0)} m, ${g.vs.toFixed(1)} m/s up`);
    expect(g.alt).toBeGreaterThan(60);
    await app.stepDone(`${g.alt.toFixed(0)} m, +${g.vs.toFixed(1)} m/s`);

    await app.step("appontage sur les brins");
    await app.js(
      `(() => { __bh.settings.shipMount = "cockpit"; const r = __bh.camera.carrierFinal("cdg", 2500, 75); __bh.fleet.fuel.f35 = 3000; return r; })()`,
    );
    await Bun.sleep(300);
    const said = await app.js<string>(`__bh.camera.trapLand("cdg")`);
    console.log(`  ${said}`);
    expect(said).toContain("Carrier landing on");
    await app.waitFor(`__bh.camera.trapRun?.ball === true`, 60_000);
    await Bun.sleep(4000);
    await shot("c4-ball");
    await app.waitFor(`!!__bh.camera.trapWire || !__bh.camera.trapRun`, 60_000);
    await around(215, 20, 90);
    await shot("c5-wire");
    await app.waitFor(`!!__bh.camera.trapLast`, 30_000);
    const last = await app.js<{ grade: string; wire: number }>(`__bh.camera.trapLast`);
    console.log(`  the ${last.wire}-wire — ${last.grade}`);
    expect(last.wire).toBeGreaterThan(0);
    expect(["_OK_", "OK", "Fair"]).toContain(last.grade);
    await app.stepDone(`brin ${last.wire}, ${last.grade}`);

    await app.step("le F-35B posé sur le pont");
    await app.js(
      `(() => { __bh.settings.f35Variant = "B"; __bh.game.flyAt(${SEA.lat}, ${SEA.lon}, 300, 20, 140); for (let i = 0; i < 10; i++) __bh.step(1 / 30); const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: 300, hdg: (20 * Math.PI) / 180, spd: 140 }); return 1; })()`,
    );
    await Bun.sleep(600);
    await app.waitFor(`__bh.camera.carrierLand("cdg", { x: -14, z: -40 }).startsWith("On")`, 30_000);
    await Bun.sleep(1500);
    await around(200, 25, 120);
    await shot("c6-b-on-deck");
    expect(await app.js<boolean>(`!!__bh.camera.ourLanded || !!__bh.camera.landed`)).toBeTrue();
    await app.stepDone("sur le pont");

    await app.step("approche aux instruments du porte-avions (Case III)");
    const cv = await app.js<{ lat: number; lon: number }>(
      `(() => { const c = __bh.camera.carrierNow().find((x) => x.sp.kind === "cdg"); return { lat: c.P.lat, lon: c.P.lon }; })()`,
    );
    await app.js(
      `(() => { __bh.settings.f35Variant = "C"; __bh.game.flyAt(${cv.lat - 0.405}, ${cv.lon}, 1830, 0, 200); for (let i = 0; i < 10; i++) __bh.step(1 / 30); const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: 1830, hdg: 0, spd: 200 }); __bh.settings.shipMount = "cockpit"; return 1; })()`,
    );
    await Bun.sleep(600);
    const fields = await app.js<{ code: string; why: string; dist: number }[]>(`__bh.camera.approachFields()`);
    console.log(`  approach fields: ${fields.map((f) => `${f.code} (${f.why}, ${(f.dist / 1000).toFixed(0)} km)`).join(", ")}`);
    expect(fields.some((f) => f.code === "R91" && f.why === "carrier")).toBeTrue();
    const sel = await app.js<string>(`__bh.camera.approachSelect({ field: "R91" }, "e2e")`);
    console.log(`  ${sel}`);
    expect(sel).toContain("Case III");
    const armed = await app.js<string>(`__bh.camera.ilsStart()`);
    console.log(`  ${armed}`);
    expect(armed).toContain("km");
    expect(await app.js<boolean>(`!!__bh.camera.cvTransit`)).toBeTrue();
    await shot("c7-cv-inbound");
    await app.waitFor(`!__bh.camera.cvTransit && __bh.camera.trapRun?.case === "III"`, 90_000);
    const leg = await app.js<{ leg: string; d: number }>(
      `(() => { const c = __bh.camera.carrierNow().find((x) => x.sp.kind === "cdg"); const o = __bh.camera.netOwn(); return { leg: __bh.camera.trapRun.leg, d: Math.hypot(c.P.p[0] - o.p[0], c.P.p[1] - o.p[1], c.P.p[2] - o.p[2]) }; })()`,
    );
    console.log(`  Case III engaged at ${(leg.d / 1000).toFixed(1)} km, leg ${leg.leg}`);
    expect(leg.d).toBeLessThan(36_000);
    await Bun.sleep(3000);
    await shot("c8-cv-case3");
    await app.stepDone(`Case III à ${(leg.d / 1000).toFixed(1)} km, ${leg.leg}`);
  }, 540_000);
});
