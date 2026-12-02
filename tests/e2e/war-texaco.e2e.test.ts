import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// TEXACO an A320 of the fleet (docs/PLAN-GUERRE-AAA.md, W8 — « A320 IA ravitailleur à la place du point matériel TEXACO »): off Toulon at
// 6 000 m, the tanker set close by — flown by the AI on the A320's own aerodynamics (a member of the fleet, its mode « tanker »), the fight's
// TEXACO its stand-in —; the F-35 refuelled behind it in auto (the contact, the fuel); then TEXACO taken over: the pilot its captain — his
// hoses trailed, his racetrack on the autopilot —, the F-35 he left an AI wingman sent to his basket: its contact, its fuel taken from the
// A320's tanks.
//
// Done when: TEXACO a fleet A320 (mode tanker) and the fight's TEXACO placed from it; the F-35's contact and fuel flowing; TEXACO taken over
// (the A320 flown, the hoses out); the F-35 left in contact on its hose, the fuel flowing (≥ 300 kg given); the flight's step never thrown
// aside.
// Duration: about 4 min (kerr-mini).

describe.skipIf(!E2E)("TEXACO an A320 of the fleet, taken over: the F-35 refuelled behind it, then on its hose", () => {
  let app: App;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-texaco";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  const view = (yaw: number, pitch: number, dist: number) =>
    app.js(
      `(() => { __bh.settings.shipMount = "around"; __bh.refresh(); Object.assign(__bh.camera.outside, { yaw: ${yaw}, pitch: ${pitch}, dist: ${dist} }); return 1; })()`,
    );

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, sound: false, wingmen: 0 }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("TEXACO flown by the fleet; refuelled behind it; taken over, the F-35 left on its hose", async () => {
    await app.scenario("TEXACO, A320 de la flotte · ravitaillé derrière lui, puis incarné : le F-35 quitté sur son tuyau");
    app.steps(["TEXACO, un A320 de la flotte", "le F-35 au contact", "TEXACO incarné", "le F-35 quitté sur le tuyau"]);

    await app.step("TEXACO, un A320 de la flotte");
    // (as aar.e2e: 6 000 m east off Toulon, 215 m/s, the F-35B in « realistic », the refuelling auto; flyAt, steps, apSet — rule 13)
    await app.js(`(() => { __bh.game.setDate("2026-07-10T10:00:00Z");
      Object.assign(__bh.settings, { weather: "fair", wind: 1, earthClouds: 0, f35Variant: "B", f35Assist: "realistic", f35AarMode: "auto" });
      __bh.game.flyAt(43.0, 6.2, 6000, 90, 215); for (let i = 0; i < 10; i++) __bh.step(1 / 30); const c = __bh.camera;
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: Math.PI / 2, spd: 215 }); __bh.fleet.fuel.f35 = 4600; return 1; })()`);
    console.log(`  ${await app.js<string>(`__bh.camera.tankerStart({ near: true })`)}`);
    const T = await app.js<{
      k: number;
      mode: string;
      type: string;
      stand: boolean;
    }>(`(() => { const w = __bh.camera.wing.list.find((x) => x.texaco);
      const q = __bh.camera.combat.world.targets.find((x) => x.name === "TEXACO 11");
      return { k: w.k, mode: w.mode, type: w.jet.prof.id, stand: q?.fleetK === w.k }; })()`);
    console.log(`  TEXACO: member ${T.k}, ${T.type}, mode ${T.mode}; the fight's stand-in placed from it: ${T.stand}`);
    expect(T.type).toBe("a320");
    expect(T.mode).toBe("tanker");
    expect(T.stand).toBeTrue();
    await app.stepDone(`TEXACO membre ${T.k}, A320, mode tanker`);

    await app.step("le F-35 au contact");
    // (in two legs, each under the long-wait ratchet's 120 s — the join to the hose, then the contact flowing: one 120 s wait for both
    // timed out in W12's campaign, 2 Dec 2026)
    await app.waitFor(`__bh.camera.aar?.stage === "hose"`, 120_000);
    await app.waitFor(`__bh.camera.aar?.s.phase === "contact" && __bh.camera.aar.s.flowing`, 120_000);
    await Bun.sleep(2000);
    await view(150, 6, 18);
    await shot("x1-f35-contact");
    const took = await app.js<number>(`__bh.camera.aar.s.given`);
    await app.stepDone(`contact, carburant en cours (${took.toFixed(0)} kg)`);

    await app.step("TEXACO incarné");
    const why = await app.js<string | null>(`__bh.camera.possess(${T.k})`);
    expect(why).toBeNull();
    await app.waitFor(`__bh.fleet.active === "a320" && __bh.camera.tank320Info()?.out === 1`, 30_000);
    const left = await app.js<{ k: number; mode: string } | null>(
      `(() => { const w = __bh.camera.wing.list.find((x) => x.k === ${T.k}); return w && { k: w.k, mode: w.mode }; })()`,
    );
    console.log(`  the A320 flown; the F-35 left: ${JSON.stringify(left)}`);
    expect(left?.mode).toBe("refuel");
    await app.stepDone("A320 aux commandes, tuyaux dehors, le F-35 quitté envoyé au panier");

    await app.step("le F-35 quitté sur le tuyau");
    const t0 = Date.now();
    let I: { hoses: { k: number | null; stage: string; lights: string; given: number }[] } | null = null;
    while (Date.now() - t0 < 150_000) {
      I = await app.js(`__bh.camera.tank320Info()`);
      const h = I?.hoses.find((x) => x.k === T.k);
      if (h && h.given >= 300) break;
      await Bun.sleep(2000);
    }
    const h = I?.hoses.find((x) => x.k === T.k);
    console.log(`  its hose: ${JSON.stringify(h)}`);
    await view(205, 10, 95);
    await Bun.sleep(1500);
    await shot("x2-f35-on-a320");
    const stages = await app.js<string[]>(
      `(__bh.graphicsDiagnostic()?.events ?? []).map((e) => String(e.message ?? "")).filter((m) => m.startsWith("flight:"))`,
    );
    expect(stages).toEqual([]);
    expect(h?.given ?? 0).toBeGreaterThanOrEqual(300);
    await app.stepDone(`${(h?.given ?? 0).toFixed(0)} kg donnés au F-35 quitté`);
  }, 600_000);
});
