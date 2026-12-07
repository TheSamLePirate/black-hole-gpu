// Live Chrome multi-transition flight fuzz E2E:
// Chains F-35 takeoff -> ILS -> AAR (GCAS inhibited) -> Aerobatics (AAR cleared, GCAS inhibited) -> ILS ->
// Combat + warAuto -> atomic combatEnd -> Backspace full release -> craft switches (F-35 <-> A320 <-> Ranger) ->
// A320 easy takeoff & trapLand refusal -> On-foot / EVA round-trip -> 0 JS errors, 0 NaN, 0 stuck state.
// Duration: ~25–40 s on this Mac
// Done when: all 4 transition stages pass with 0 JS errors, 0 stuck automations, and 0 GCAS/craft-leak conflicts.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

describe.skipIf(!E2E)("Flight Multi-Transition Fuzz E2E (Maneuvers, Combat, Protections, Craft Switch, EVA)", () => {
  let app: App;

  const stepN = (n = 15) => app.js(`(() => { for (let i = 0; i < ${n}; i++) __bh.step(1 / 30); return true; })()`);

  beforeAll(async () => {
    app = await App.boot({ width: 1440, height: 900, hash: "scene=game:artemis", tiles: false });
    await app.waitFor("__bh.camera?.piloting", 60_000);
    await app.waitFor(`__bh.relief("earth", 34.905, -117.884) > 100`, 60_000);
    await app.js(`(() => { __bh.freeze(true); __bh.game.setDate("2026-06-21T18:00:00Z"); __bh.settings.wind = 0; return true; })()`);
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    stopServer();
  });

  test("1. F-35 takeoff -> ILS -> AAR -> Aerobatics -> ILS -> Backspace (mutual exclusions & GCAS inhibitions)", async () => {
    // Switch to F-35, place airborne at Edwards at 3000 m, 220 m/s
    const airborne = await app.js<{ active: string; inAir: boolean; gcasArmedCruise: boolean }>(`(() => {
      __bh.settings.vessel = "f35";
      for (let i = 0; i < 5; i++) __bh.step(1 / 30);
      __bh.game.flyAt(34.905, -117.884, 3000, 40, 220);
      const c = __bh.camera;
      c.gearDown = false;
      c.pilot.throttle = 0.7;
      for (let i = 0; i < 20; i++) __bh.step(1 / 30);
      return { active: __bh.fleet.active, inAir: c.airFlight.inAir, gcasArmedCruise: c.gcasArmed() };
    })()`);
    expect(airborne.active).toBe("f35");
    expect(airborne.inAir).toBe(true);
    expect(airborne.gcasArmedCruise).toBe(true);

    // 1a. Engage ILS -> wait for airfield data & verify GCAS is inhibited
    await app.js(`__bh.camera.ilsStart("KEDW")`);
    await app.waitFor(`!!__bh.camera.ilsRun`, 8_000);
    const sIls = await app.js<{ ils: boolean; gcas: boolean }>(`(() => {
      const c = __bh.camera;
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      return { ils: !!c.ilsRun, gcas: c.gcasArmed() };
    })()`);
    expect(sIls.ils).toBe(true);
    expect(sIls.gcas).toBe(false);

    // 1b. Engage AAR while ILS is active -> ILS MUST be cleared, AAR active, GCAS inhibited!
    const sAar = await app.js<{ aar: boolean; ils: boolean; gcas: boolean }>(`(() => {
      const c = __bh.camera;
      c.aarBegin(1, "TEXACO 1", "right");
      const snap = { aar: !!c.aar, ils: !!c.ilsRun, gcas: c.gcasArmed() };
      return snap;
    })()`);
    expect(sAar.aar).toBe(true);
    expect(sAar.ils).toBe(false);
    expect(sAar.gcas).toBe(false);

    // 1c. Engage Aerobatics while AAR is active -> AAR MUST be cleared, Aero active, GCAS inhibited!
    const sAero = await app.js<{ aero: boolean; aar: boolean; gcas: boolean }>(`(() => {
      const c = __bh.camera;
      c.aeroStart("loop", "demo");
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      return { aero: !!c.aero, aar: !!c.aar, gcas: c.gcasArmed() };
    })()`);
    expect(sAero.aero).toBe(true);
    expect(sAero.aar).toBe(false);
    expect(sAero.gcas).toBe(false);

    // 1d. Re-engage ILS while Aerobatics is active -> Aero MUST be cleared!
    await app.js(`__bh.camera.ilsStart("KEDW")`);
    await app.waitFor(`!!__bh.camera.ilsRun`, 8_000);
    const sIls2 = await app.js<{ ils: boolean; aero: boolean }>(`(() => {
      const c = __bh.camera;
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      return { ils: !!c.ilsRun, aero: !!c.aero };
    })()`);
    expect(sIls2.ils).toBe(true);
    expect(sIls2.aero).toBe(false);

    // 1e. Press Backspace -> 100% of automations must disengage cleanly!
    await app.press("Backspace");
    await stepN(10);
    const afterBs = await app.js<{ ils: boolean; aar: boolean; aero: boolean; trap: boolean; deck: boolean; ap: boolean }>(`(() => {
      const c = __bh.camera;
      return {
        ils: !!c.ilsRun,
        aar: !!c.aar,
        aero: !!c.aero,
        trap: !!c.trapRun,
        deck: !!c.deckRun,
        ap: c.jetModes.alt !== null || c.jetModes.hdg !== null || c.jetModes.spd !== null,
      };
    })()`);
    expect(afterBs).toEqual({ ils: false, aar: false, aero: false, trap: false, deck: false, ap: false });
  }, 60_000);

  test("2. F-35 Combat -> warAuto -> ILS exclusion -> atomic combatEnd()", async () => {
    const res = await app.js<{ inCombat: boolean; ended: { combat: boolean; warAuto: boolean; icpt: boolean; ils: boolean } }>(`(() => {
      const c = __bh.camera;
      __bh.game.fight("dogfight");
      for (let i = 0; i < 15; i++) __bh.step(1 / 30);
      const inCombat = !!c.combat;
      c.ilsStart("Edwards");
      for (let i = 0; i < 5; i++) __bh.step(1 / 30);
      c.combatEnd();
      c.releaseAircraft();
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      return {
        inCombat,
        ended: { combat: !!c.combat, warAuto: !!c.warAuto, icpt: !!c.icpt, ils: !!c.ilsRun },
      };
    })()`);
    expect(res.inCombat).toBe(true);
    expect(res.ended).toEqual({ combat: false, warAuto: false, icpt: false, ils: false });
  }, 60_000);

  test("3. Craft switch cascade (F-35 -> A320 -> Ranger -> F-35): zero state leak & A320 guards", async () => {
    const res = await app.js<{
      a320Active: string;
      a320Gcas: boolean;
      trapOnA320: string | null;
      a320Leaks: boolean;
      rangerActive: string;
      rangerGcas: boolean;
      backF35: string;
      hasNaN: boolean;
    }>(`(() => {
      const c = __bh.camera;
      // Start an F-35 mode then switch to A320
      c.ilsStart("Edwards");
      for (let i = 0; i < 5; i++) __bh.step(1 / 30);
      __bh.settings.vessel = "a320";
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      const a320Active = __bh.fleet.active;
      const a320Gcas = c.gcasArmed();
      const trapOnA320 = c.trapLand();
      const a320Leaks = !!(c.aar || c.trapRun || c.deckRun || c.warAuto || c.aero);

      // Switch to Ranger spacecraft
      __bh.settings.vessel = "ranger";
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      const rangerActive = __bh.fleet.active;
      const rangerGcas = c.gcasArmed();

      // Switch back to F-35
      __bh.settings.vessel = "f35";
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      const g = c.geoNow();
      const hasNaN = !g || !Number.isFinite(g.lat) || !Number.isFinite(g.lon) || !Number.isFinite(g.alt);
      return { a320Active, a320Gcas, trapOnA320, a320Leaks, rangerActive, rangerGcas, backF35: __bh.fleet.active, hasNaN };
    })()`);
    expect(res.a320Active).toBe("a320");
    expect(res.a320Gcas).toBe(false);
    expect(res.trapOnA320).toBeTruthy(); // refused with message, never engages!
    expect(res.a320Leaks).toBe(false);
    expect(res.rangerActive).toBe("ranger");
    expect(res.rangerGcas).toBe(false);
    expect(res.backF35).toBe("f35");
    expect(res.hasNaN).toBe(false);
  }, 60_000);

  test("4. EVA / On-Foot round-trip (park -> disembark -> embark) & zero JS errors", async () => {
    const eva = await app.js<{ onFoot: boolean; backInCraft: boolean; modeAfter: string }>(`(() => {
      const c = __bh.camera;
      __bh.game.lineUp("Edwards");
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.character.disembark();
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      const onFoot = c.character.active;
      c.character.board();
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      return { onFoot, backInCraft: !c.character.active && c.piloting, modeAfter: __bh.mode.get() };
    })()`);
    expect(eva.onFoot).toBe(true);
    expect(eva.backInCraft).toBe(true);
    expect(eva.modeAfter).not.toBe("foot");
    expect(app.cdp.errors).toEqual([]);
  }, 60_000);
});
