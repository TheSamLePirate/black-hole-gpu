import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The F-35's ejection (docs/PLAN-GUERRE-AAA.md, W5 — Sam, 1 Dec 2026: « éjection du F-35 » ; his decision: « parachute, puis la roue »).
// Off Toulon over the sea at 1 200 m with a wingman: the handle pulled — the canopy, the seat's rocket, the drogue, the main canopy
// out within 3 s —, the craft left falling to its crash, the eye on the pilot under his canopy at some 7 m/s down, in the water with his
// raft; then the wheel offering Two, taken over: the pilot flying again. Inland with no wingman: landed on the ground, the debrief.
//
// Done when: the canopy filled within 5 s of the pull; the seat's peak load 14–25 g; the descent 5.5–8.5 m/s; landed in the water off
// Toulon, the wreck crashed; the wheel open with « Incarner Deux », Two taken over (the ejection over, an F-35 flown, in the air); inland
// alone: landed on the ground, the ejection's debrief (« PILOT SAFE », its figures, no loss's alarm) with « Ejected — landed safely ».
// Duration: about 3 min (kerr-mini; the descent at ×4).

describe.skipIf(!E2E)("the ejection: the seat, the canopy, the sea, the wheel; alone inland, the debrief", () => {
  let app: App;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-eject";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  type Info = {
    phase: string;
    t: number;
    alt: number;
    agl: number;
    vz: number;
    mainAt: number | null;
    landedAt: number | null;
    water: boolean;
    gPeak: number;
    wreck: { falling: boolean } | null;
    crash: { t: number } | null;
    offered: boolean;
  };
  const info = () => app.js<Info | null>(`__bh.camera.ejectInfo()`);
  /** waits for the ejection's state `cond` (JS over `i`), at most `s` seconds, the banner counting */
  const until = async (cond: string, s: number, label: string) => {
    const end = Date.now() + s * 1000;
    while (Date.now() < end) {
      const i = await info();
      await app.progress(`${label} : ${i ? `${i.phase}, ${i.agl.toFixed(0)} m sol, ${i.vz.toFixed(1)} m/s` : "—"}`);
      if (await app.js<boolean>(`(() => { const i = __bh.camera.ejectInfo(); return !!i && (${cond}); })()`)) return;
      await Bun.sleep(500);
    }
    throw new Error(`${label}: not within ${s} s — ${JSON.stringify(await info())}`);
  };
  /** placed in flight east at 180 m/s, its holds engaged after the steps that settle it (E2E-VOLS rule 13) */
  const place = async (lat: number, lon: number, alt: number) => {
    await app.js(
      `(() => { __bh.game.flyAt(${lat}, ${lon}, ${alt}, 90, 180); for (let i = 0; i < 10; i++) __bh.step(1 / 30); return 1; })()`,
    );
    await app.js(
      `(() => { const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: Math.PI / 2, spd: 180 }); return 1; })()`,
    );
  };

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, damage: true, weather: "fair", wind: 0, sound: false, wingmen: 1 }); __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
  }, 240_000);
  afterAll(() => {
    app?.js(`(__bh.game.warp(1), 1)`).catch(() => {});
    app?.close();
    stopServer();
  });

  test("over the sea with a wingman: ejected, under the canopy, in the water — then Two taken over from the wheel", async () => {
    await app.scenario("Large de Toulon, 1 200 m, 180 m/s · F-35 + Deux · éjection en mer");
    app.steps(["en vol, Deux en patrouille", "la poignée", "sous la voile", "à l'eau", "la roue : Deux incarné"]);
    await app.step("en vol, Deux en patrouille");
    await place(42.9, 6.0, 1200);
    await app.waitFor(`__bh.camera.wing?.list.length === 1 && __bh.camera.wing.list[0].dist < 80`, 120_000);
    await app.settled(90_000);
    await app.stepDone("Deux en place");

    await app.step("la poignée");
    expect(await app.js<string | null>(`__bh.camera.eject()`)).toBeNull();
    await Bun.sleep(450);
    await shot("e1-seat-out");
    await until(`i.mainAt !== null`, 10, "la voile principale");
    const I1 = (await info())!;
    console.log(`  main canopy out at ${I1.mainAt?.toFixed(2)} s · peak ${I1.gPeak} g · ${JSON.stringify(I1)}`);
    expect(I1.mainAt!).toBeLessThan(3);
    expect(I1.gPeak).toBeGreaterThan(14);
    expect(I1.gPeak).toBeLessThan(25);
    await app.stepDone(`voile à ${I1.mainAt?.toFixed(1)} s, ${I1.gPeak} g`);

    await app.step("sous la voile");
    await until(`i.phase === "chute"`, 10, "la voile pleine");
    await Bun.sleep(3000);
    await shot("e2-under-canopy");
    const vz = (await info())!.vz;
    console.log(`  under the canopy: ${vz} m/s`);
    expect(-vz).toBeGreaterThan(5.5);
    expect(-vz).toBeLessThan(8.5);
    await app.stepDone(`${(-vz).toFixed(1)} m/s`);

    await app.step("à l'eau");
    // (the descent at ×4: some 40 s for the 1 000 m left)
    await app.js(`(__bh.game.warp(4), 1)`);
    await until(`i.landedAt !== null`, 90, "la descente (×4)");
    await app.js(`(__bh.game.warp(1), 1)`);
    const I2 = (await info())!;
    console.log(`  landed: ${JSON.stringify(I2)}`);
    expect(I2.water).toBeTrue();
    expect(I2.crash).not.toBeNull();
    await Bun.sleep(1500);
    await shot("e3-in-the-water");
    await Bun.sleep(3500);
    console.log(
      `  5 s after: ${JSON.stringify(await app.js(`(() => { const c = __bh.camera; return { run: c.ejection?.t, landedRun: c.ejection?.landedRun, offered: c.ejection?.offered, animate: __bh.settings.animate, puppet: !!c.puppet, failure: c.airFlight.failure, spect: c.spectating }; })()`))}`,
    );
    await app.stepDone("à l'eau, l'avion écrasé");

    await app.step("la roue : Deux incarné");
    await app.waitFor(`!!document.querySelector("[data-testid=wheel]")`, 15_000);
    const labels = await app.js<string>(`document.querySelector("[data-testid=wheel]").textContent`);
    console.log(`  the wheel: ${labels}`);
    expect(labels).toMatch(/Incarner Deux|Take over Two/);
    await shot("e4-wheel");
    const k = await app.js<number>(`__bh.camera.wing.list[0].k`);
    expect(await app.js<string | null>(`__bh.camera.possess(${k})`)).toBeNull();
    await app.waitFor(`!__bh.camera.ejection`, 10_000);
    const F = await app.js<{ ej: boolean; active: string; alt: number; members: number }>(
      `(() => ({ ej: !!__bh.camera.ejection, active: __bh.fleet.active, alt: Math.round(__bh.camera.geoNow().alt), members: __bh.camera.wing?.list.length ?? 0 }))()`,
    );
    console.log(`  taken over: ${JSON.stringify(F)}`);
    expect(F.ej).toBeFalse();
    expect(F.active).toBe("f35");
    expect(F.alt).toBeGreaterThan(400);
    await app.js(
      `(() => { __bh.spectate(false); __bh.settings.shipMount = "chase"; __bh.refresh(); __bh.camera.viewReset(); return 1; })()`,
    );
    await Bun.sleep(1500);
    await shot("e5-flying-two");
    await app.stepDone(`Deux piloté à ${F.alt} m`);
  }, 480_000);

  test("inland, alone: landed on the ground — the debrief", async () => {
    await app.scenario("Plateau de Canjuers, 800 m sol · F-35 seul · éjection au sol");
    app.steps(["en vol, seul", "éjection et descente", "au sol : le débriefing"]);
    await app.step("en vol, seul");
    // (afresh: no ejection under way, no member left from the first test)
    await app.js(`(() => { const c = __bh.camera; c.ejectEnd(); __bh.spectate(false); __bh.settings.animate = true; __bh.settings.wingmen = 0;
      for (const w of [...(c.wing?.list ?? [])]) c.fleetRemove(w.k); return 1; })()`);
    // (the Canjuers plateau, dry ground at some 900 m — not a lake: the model knows the sea's water only)
    await place(43.66, 6.42, 1700);
    await app.waitFor(`(__bh.camera.wing?.list.length ?? 0) === 0`, 20_000);
    await app.stepDone("seul");
    await app.step("éjection et descente");
    expect(await app.js<string | null>(`__bh.camera.eject()`)).toBeNull();
    await until(`i.phase === "chute"`, 15, "la voile");
    await app.js(`(__bh.game.warp(4), 1)`);
    await until(`i.landedAt !== null`, 90, "la descente (×4)");
    await app.js(`(__bh.game.warp(1), 1)`);
    const I = (await info())!;
    console.log(`  landed: ${JSON.stringify(I)}`);
    expect(I.water).toBeFalse();
    await Bun.sleep(1500);
    await shot("e6-on-the-ground");
    await app.stepDone("au sol");
    await app.step("au sol : le débriefing");
    await app.waitFor(
      `!!document.querySelector(".craft-lost") && getComputedStyle(document.querySelector(".craft-lost")).display !== "none"`,
      15_000,
    );
    const why = await app.js<string>(`document.querySelector(".craft-lost .cl-why")?.textContent ?? ""`);
    console.log(`  debrief: ${why}`);
    expect(why).toMatch(/Ejected|Éjecté/);
    // (an ejection's debrief, not a loss's: its own look, its figures, no « go on without damage »)
    const D = await app.js<{ eject: boolean; title: string; figs: string; undamaged: boolean; failure: string | null }>(`(() => {
      const r = document.querySelector(".craft-lost");
      return { eject: r.classList.contains("cl-eject"), title: r.querySelector(".cl-title")?.textContent ?? "",
        figs: r.querySelector(".cl-figs")?.textContent ?? "", undamaged: !!r.querySelector("[data-testid=cl-undamaged]"),
        failure: __bh.camera.airFlight.failure };
    })()`);
    console.log(`  debrief screen: ${JSON.stringify(D)}`);
    expect(D.eject).toBeTrue();
    expect(D.title).toMatch(/PILOT SAFE|PILOTE SAIN/);
    expect(D.figs).toMatch(/g/);
    expect(D.undamaged).toBeFalse();
    expect(D.failure).toBeNull();
    await shot("e7-debrief");
    await app.stepDone(why);
  }, 300_000);
});
