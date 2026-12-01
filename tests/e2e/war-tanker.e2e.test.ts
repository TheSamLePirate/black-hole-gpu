import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The player's A320 as a tanker (docs/PLAN-GUERRE-AAA.md, W8 — « joueur ravitailleur (orbite automatique ou assistée) avec F-35 IA » ; the
// plan's proof « A320 joueur ravitaillant un ailier »): off Toulon, the pilot's F-35 and its wingmen Two and Three, an A320 added to the
// fleet and taken over — the pilot now its captain, his F-35 left an AI wingman —; its hoses trailed from its two pods, the racetrack on
// its autopilot; Two and Three sent to the hoses: each to its observation slot, astern of its basket, into it — the contact, the fuel
// flowing, the A320's tanks giving it —, back out once full, back in its place.
//
// Done when: the pods' hoses out; both receivers in contact and the fuel flowing (green); each given its offload (≥ 500 kg) and back
// out; the A320's fuel down by what they took.
// Duration: about 5 min (kerr-mini).

describe.skipIf(!E2E)("the A320 a tanker: Two and Three on its hoses", () => {
  let app: App;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-tanker";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  const info = () =>
    app.js<{
      out: number;
      given: number;
      flown: { n: number; dt: number } | null;
      hoses: {
        side: string;
        k: number | null;
        stage: string;
        phase: string | null;
        lights: string;
        given: number;
        along: number | null;
        takeup: number | null;
      }[];
    }>(`__bh.camera.tank320Info()`);

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, damage: false, weather: "fair", wind: 0, sound: false, wingmen: 0, formShape: "diamond", formSpacing: "normal" }); __bh.game.setDate("2026-07-10T10:00:00Z"); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the A320's hoses trailed; Two and Three in contact, refuelled, back out", async () => {
    await app.scenario("Ravitailleur A320 · au large de Toulon · Deux et Trois sur les tuyaux");
    app.steps(["la flotte en vol", "l'A320 incarné", "les tuyaux déroulés", "Deux et Trois au contact", "le plein fait, dégagés"]);

    await app.step("la flotte en vol");
    // (over the sea south of Toulon, 6 000 m, east at 150 m/s — a tanker's speed; flyAt, ten steps, apSet: E2E-VOLS rule 13)
    await app.js(`(() => { __bh.game.flyAt(42.85, 5.95, 6000, 90, 150); const c = __bh.camera;
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: Math.PI / 2, spd: 150 });
      __bh.settings.wingmen = 2; return 1; })()`);
    await app.waitFor(`__bh.camera.wing?.list.length === 2`, 15_000);
    expect(await app.js<string | null>(`__bh.camera.fleetAdd("a320")`)).toBeNull();
    await app.waitFor(`__bh.camera.wing.list.some((w) => w.jet.prof.id === "a320" && w.dist < 150)`, 120_000);
    await app.stepDone("F-35, Deux, Trois et l'A320 en formation");

    await app.step("l'A320 incarné");
    const k320 = await app.js<number>(`__bh.camera.wing.list.find((w) => w.jet.prof.id === "a320").k`);
    expect(await app.js<string | null>(`__bh.camera.possess(${k320})`)).toBeNull();
    await app.waitFor(`__bh.fleet.active === "a320"`, 10_000);
    const f35s = await app.js<number>(`__bh.camera.wing.list.filter((w) => w.alive && w.jet.prof.id === "f35").length`);
    console.log(`  the A320 flown; F-35 wingmen: ${f35s}`);
    expect(f35s).toBeGreaterThanOrEqual(2);
    await app.stepDone(`A320 aux commandes, ${f35s} F-35 en escorte`);

    await app.step("les tuyaux déroulés");
    const said = await app.js<string>(`__bh.camera.tankerTrail({ on: true, orbit: true, alt: 6000, spd: 150 })`);
    console.log(`  ${said}`);
    await app.waitFor(`__bh.camera.tank320Info()?.out === 1`, 20_000);
    await app.js(
      `(() => { __bh.settings.shipMount = "around"; __bh.refresh(); Object.assign(__bh.camera.outside, { yaw: 200, pitch: 12, dist: 70 }); return 1; })()`,
    );
    await Bun.sleep(1500);
    await app.settled(60_000);
    await shot("t1-hoses-trailed");
    await app.stepDone("deux tuyaux dehors, feux orange, hippodrome au pilote automatique");

    await app.step("Deux et Trois au contact");
    // (their tanks short of full by 1 200 kg — a minute's transfer each)
    await app.js(
      `(() => { const cap = __bh.vessels?.f35?.fuelKg ?? 6125; for (const w of __bh.camera.wing.list) if (w.jet.prof.id === "f35") w.jet.fuel = Math.max(0, cap - 1200); return 1; })()`,
    );
    // (the page's exceptions, said once each — a frame's throw stops the flight's step)
    const seenErr = new Set<string>();
    const cdp = (
      app as unknown as { cdp?: { on: (e: string, f: (p: unknown) => void) => void; send: (m: string, p?: object) => Promise<unknown> } }
    ).cdp;
    await cdp?.send("Runtime.enable").catch(() => null);
    cdp?.on("Runtime.exceptionThrown", (p: unknown) => {
      const d = (p as { exceptionDetails?: { text?: string; exception?: { description?: string } } }).exceptionDetails;
      const m = (d?.exception?.description ?? d?.text ?? "?").split("\n").slice(0, 4).join(" | ");
      if (!seenErr.has(m)) {
        seenErr.add(m);
        console.log(`  page error: ${m}`);
      }
    });
    const sent = await app.js<string>(`__bh.camera.tankerRefuel()`);
    console.log(`  ${sent}`);
    const t0 = Date.now();
    let logged = 0;
    let filmed = false;
    let both = false;
    while (Date.now() - t0 < 240_000) {
      const I = await info();
      if (Date.now() - logged > 10_000) {
        logged = Date.now();
        console.log(
          `  ${Math.round((Date.now() - t0) / 1000)} s: ${I.hoses.map((h) => `${h.side} ${h.k ?? "-"} ${h.stage}/${h.phase ?? "-"} ${h.lights} ${h.given.toFixed(0)} kg along ${h.along?.toFixed(2) ?? "-"} takeup ${h.takeup?.toFixed(2) ?? "-"}`).join(" · ")} — stepped ${I.flown?.n ?? 0}× ${(I.flown?.dt ?? 0).toFixed(1)} s`,
        );
      }
      if (!filmed && I.hoses.every((h) => h.lights === "green")) {
        filmed = true;
        // (from behind the tanker, both hoses in the frame — the receivers between the eye and the A320)
        await app.js(
          `(() => { __bh.settings.shipMount = "around"; __bh.refresh(); Object.assign(__bh.camera.outside, { yaw: 205, pitch: 10, dist: 95 }); return 1; })()`,
        );
        await Bun.sleep(3000);
        await shot("t2-contact");
      }
      if (I.hoses.every((h) => h.lights === "green")) both = true;
      if (I.hoses.every((h) => h.k === null) && I.given > 0) break;
      await Bun.sleep(1000);
    }
    const end = await info();
    // (the flight's step never thrown aside — game/frame.ts: a stage's exception there stops the flight, the image going on)
    const stages = await app.js<string[]>(
      `(__bh.graphicsDiagnostic()?.events ?? []).map((e) => String(e.message ?? "")).filter((m) => m.startsWith("flight:"))`,
    );
    console.log(`  the flight's step: ${stages.length ? stages.join(" | ") : "never thrown aside"}`);
    expect(stages).toEqual([]);
    console.log(`  given in all: ${end.given.toFixed(0)} kg; both at once: ${both}`);
    expect(filmed).toBeTrue();
    await app.stepDone(`contacts faits, ${end.given.toFixed(0)} kg donnés`);

    await app.step("le plein fait, dégagés");
    expect(end.given).toBeGreaterThan(1000);
    expect(end.hoses.every((h) => h.k === null)).toBeTrue();
    const back = await app.js<number>(
      `__bh.camera.wing.list.filter((w) => w.alive && w.jet.prof.id === "f35" && w.mode === "form").length`,
    );
    expect(back).toBeGreaterThanOrEqual(2);
    await app.js(
      `(() => { __bh.settings.shipMount = "around"; __bh.refresh(); Object.assign(__bh.camera.outside, { yaw: 150, pitch: 8, dist: 110 }); return 1; })()`,
    );
    await Bun.sleep(2000);
    await shot("t3-after");
    await app.stepDone(`${(end.given / 1000).toFixed(1)} t données, ${back} F-35 revenus en formation`);
  }, 600_000);
});
