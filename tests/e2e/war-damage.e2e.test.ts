import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { HELD_JS } from "./lib/held";

// The damage by zones (docs/PLAN-GUERRE-AAA.md, W4 — Sam, 1 Dec 2026: « dégâts des avions (mitraillette), perte de certaines surfaces
// de vol, feu moteur »; the plan's proof: « aile touchée → roulis, feu moteur → alarme et poussée perdue »). Off Toulon at 3 000 m:
// the F-35's left wing hit — its computer holds it level with what is left of its roll authority (the alerts said), the direct law
// rolls it over to the left on its own; its engine set on fire — the warning, the thrust lost, the smoke and the flames, the engine
// burnt out, the extinguisher; a wingman hit (its smoke, it slows); an A320 hit in its engine 1 — its ECAM's ENG 1 FIRE, its agents.
//
// Done when: after the wing hit, the normal law holds the bank within 4° and the alerts say LEFT WING DAMAGED, the direct law rolls left
// past 20° in 5 s stick-free; the engine fire is a warning, the thrust is at most 60 % of before, a smoke source and a flame glare are
// drawn, the engine fails within 15 s, the extinguisher puts the fire out; a wingman's wing and engine hit: its thrust cut, its smoke
// drawn; the A320's engine 1 hit: ENG 1 FIRE on its E/WD, put out by its agents as its crew does it (its fire system's).
// Duration: about 4 min (kerr-mini).

describe.skipIf(!E2E)("the damage by zones: a wing hit rolls it, an engine fire burns, the A320's ECAM says it", () => {
  let app: App;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-damage";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  /** `seconds` of flight, the bank's extremes over them [°] (right +), a counter on the banner */
  const watch = async (seconds: number, label: string) => {
    let lo = 0,
      hi = 0;
    const end = Date.now() + seconds * 1000;
    while (Date.now() < end) {
      await Bun.sleep(250);
      const b = await app.js<number>(`((__bh.camera.attitudeNow().bank ?? 0) * 180) / Math.PI`);
      lo = Math.min(lo, b);
      hi = Math.max(hi, b);
      await app.progress(`${label} : ${Math.round(seconds - (end - Date.now()) / 1000)} / ${seconds} s · inclinaison ${b.toFixed(1)}°`);
    }
    return { lo, hi };
  };
  const alerts = () => app.js<string[]>(`(__bh.flight.hud.alerts ?? []).map((a) => a.level + ":" + a.id + ":" + a.text)`);
  const view = (mount: string) =>
    app.js(`(() => { __bh.settings.shipMount = ${JSON.stringify(mount)}; __bh.refresh(); __bh.camera.viewReset(); return 1; })()`);
  /** placed in flight, level east at 200 m/s (the steps that settle its flight, then the holds — E2E-VOLS rule 13) */
  const place = async (lat: number, lon: number) => {
    await app.js(`(() => { __bh.game.flyAt(${lat}, ${lon}, 3000, 90, 200); for (let i = 0; i < 10; i++) __bh.step(1 / 30); return 1; })()`);
    await app.js(
      `(() => { const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: Math.PI / 2, spd: 200 }); return 1; })()`,
    );
    await app.waitFor(`__bh.camera.jetModes?.alt !== null && Math.abs((__bh.camera.attitudeNow().bank ?? 1)) < 0.05`, 20_000);
  };

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, damage: true, weather: "fair", wind: 0, sound: false, wingmen: 0, f35Law: "normal", f35Assist: "realistic" }); __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    // (the stick held as the test says: roll −1…1 — the pilot's input wrapped, E2E-VOLS)
    await app.js(`(() => { const c = __bh.camera; window.__roll = 0; c.__input ??= c.pilotInput.bind(c);
      c.pilotInput = (pad) => ({ ...c.__input(pad), roll: window.__roll }); return 1; })()`);
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the left wing hit: the computer holds it, the direct law rolls over; the engine on fire: the warning, the thrust lost, the smoke", async () => {
    await app.scenario("Toulon, 3 000 m, 200 m/s · F-35 · aile puis moteur touchés");
    app.steps(["en vol, intact", "aile gauche touchée (loi normale)", "loi directe", "feu moteur", "moteur perdu, extincteur"]);
    await app.step("en vol, intact");
    await place(42.95, 5.9);
    await app.settled(90_000);
    // (the autopilot off: the stick free, the computer's bank hold — the wing's effect its own)
    await app.js(`(__bh.camera.apSet({ ap: false }), 1)`);
    const calm = await watch(3, "intact, manche libre");
    console.log(`  intact: bank ${calm.lo.toFixed(1)}…${calm.hi.toFixed(1)}°`);
    expect(Math.max(-calm.lo, calm.hi)).toBeLessThan(2);
    await app.stepDone(`inclinaison ${calm.lo.toFixed(1)}…${calm.hi.toFixed(1)}°`);

    await app.step("aile gauche touchée (loi normale)");
    const said = await app.js<string[]>(`__bh.camera.damageHit("wingL", 0.5, "gun")`);
    console.log(`  hit: ${JSON.stringify(said)} · ${JSON.stringify(await app.js(`__bh.camera.damageInfo()`))}`);
    expect(said).toContain("LEFT WING DAMAGED");
    const held = await watch(5, "aile touchée, loi normale");
    const A1 = await alerts();
    console.log(`  normal law: bank ${held.lo.toFixed(1)}…${held.hi.toFixed(1)}° · alerts ${JSON.stringify(A1)}`);
    expect(Math.max(-held.lo, held.hi)).toBeLessThan(4);
    expect(A1.some((a) => a.includes(":dmg-wing:"))).toBeTrue();
    expect(A1.some((a) => a.includes(":dmg-fctl:"))).toBeTrue();
    await view("cockpit");
    await shot("d1-wing-cockpit");
    await app.stepDone(`tenue ${held.lo.toFixed(1)}…${held.hi.toFixed(1)}°`);

    await app.step("loi directe");
    await app.js(`(() => { __bh.settings.f35Law = "direct"; return 1; })()`);
    const rolled = await watch(5, "loi directe, manche libre");
    console.log(`  direct law: bank ${rolled.lo.toFixed(1)}…${rolled.hi.toFixed(1)}°`);
    expect(rolled.lo).toBeLessThan(-20);
    await view("chase");
    await shot("d2-direct-roll");
    // (back to the computer, level again, the holds)
    await app.js(`(() => { __bh.settings.f35Law = "normal"; __bh.camera.damageRepair(); return 1; })()`);
    await place(42.95, 5.9);
    await app.stepDone(`roulé à ${rolled.lo.toFixed(0)}°`);

    await app.step("feu moteur");
    const before = await app.js<number>(`__bh.camera.thrustMax()`);
    const fire = await app.js<string[]>(`__bh.camera.damageHit("eng1", 0.2, "gun", { fire: true })`);
    await Bun.sleep(1500);
    const after = await app.js<number>(`__bh.camera.thrustMax()`);
    const A2 = await alerts();
    const smoke = await app.js<string[]>(
      `(__bh.camera.contrailStep?.src ?? []).filter((s) => s.key.startsWith("dm")).map((s) => s.key + ":" + s.kind)`,
    );
    const glares = await app.js<number>(`__bh.renderer.combatGlares.length`);
    console.log(
      `  fire: ${JSON.stringify(fire)} · thrust ${(after / before).toFixed(2)} of before · alerts ${JSON.stringify(A2)} · smoke ${JSON.stringify(smoke)} · glares ${glares}`,
    );
    expect(fire).toContain("ENGINE FIRE");
    expect(A2.some((a) => a.startsWith("warning:dmg-fire0:"))).toBeTrue();
    expect(after / before).toBeLessThan(0.6);
    // (the burning engine's black smoke: the trails' kind 10)
    expect(smoke).toContain("dme0:10");
    expect(glares).toBeGreaterThan(0);
    await view("chase");
    await Bun.sleep(3000);
    await shot("d3-fire-chase");
    await view("cockpit");
    await Bun.sleep(1000);
    await shot("d4-fire-cockpit");
    await app.stepDone(`poussée ×${(after / before).toFixed(2)}, alarme, fumée`);

    await app.step("moteur perdu, extincteur");
    await app.waitFor(`__bh.camera.damageInfo()?.engines[0].out === true`, 15_000);
    const out = await app.js<number>(`__bh.camera.thrustMax()`);
    const used = await app.js<boolean>(`__bh.camera.extinguish()`);
    const I = await app.js<{ engines: { fire: boolean; out: boolean }[]; bottles: number }>(`__bh.camera.damageInfo()`);
    console.log(`  failed: thrust ${out.toExponential(2)} · extinguisher ${used} · ${JSON.stringify(I)}`);
    expect(out).toBe(0);
    expect(used).toBeTrue();
    expect(I.engines[0]!.fire).toBeFalse();
    expect(I.bottles).toBe(0);
    await app.stepDone("moteur en panne, feu éteint");
  }, 480_000);

  test("a wingman hit: its wing and its engine — its thrust cut, its smoke drawn", async () => {
    await app.scenario("Toulon, 3 000 m · F-35 + Deux · Deux touché");
    app.steps(["Deux en place", "Deux touché"]);
    await app.step("Deux en place");
    await app.js(`(() => { __bh.camera.damageRepair(); __bh.settings.wingmen = 1; return 1; })()`);
    await place(42.95, 6.1);
    await app.waitFor(`__bh.camera.wing?.list.length === 1 && __bh.camera.wing.list[0].dist < 80`, 120_000);
    await app.stepDone("en formation");
    await app.step("Deux touché");
    const k = await app.js<number>(`__bh.camera.wing.list[0].k`);
    await app.js(`(() => { const c = __bh.camera; c.damageMember(${k}, "wingL", 0.3); c.damageMember(${k}, "eng1", 0.15);
      const w = c.wing.list[0]; if (w.dmg.eng[0].fire === null) w.dmg.eng[0].fire = w.dmg.t; return 1; })()`);
    await Bun.sleep(3000);
    const W = await app.js<{ thrust: number; fire: boolean; smoke: string[] }>(`(() => { const w = __bh.camera.wing.list[0];
      return { thrust: w.jet.damage.thrust, fire: w.dmg.eng[0].fire !== null,
        smoke: (__bh.camera.contrailStep?.src ?? []).filter((s) => s.key.startsWith("dw")).map((s) => s.key) }; })()`);
    console.log(`  wingman ${k}: ${JSON.stringify(W)}`);
    expect(W.thrust).toBeLessThan(0.8);
    expect(W.smoke.length).toBeGreaterThan(0);
    // (seen from beside him: its smoke)
    // (as the director does it: the free camera, its follow off, the subject's view; its angles set again once it is under way)
    const side = `const vc = __bh.camera.viewController(); vc.subject.yaw = 100; vc.subject.pitch = 12; vc.subject.zoom = 3;`;
    await app.js(`(() => { __bh.spectate(true); __bh.camera.setSpectatorFollow?.(false); const vc = __bh.camera.viewController();
      __bh.settings.target = vc.s.target = "wing:${k}"; __bh.settings.subjectView = vc.s.subjectView = "chase"; return 1; })()`);
    await Bun.sleep(400);
    await app.js(`(() => { ${side} return 1; })()`);
    await Bun.sleep(4000);
    await shot("d5-wingman-smoke");
    await app.js(`(() => { __bh.spectate(false); __bh.settings.wingmen = 0; return 1; })()`);
    await app.stepDone(`poussée ×${W.thrust.toFixed(2)}, fumée`);
  }, 300_000);

  test("the A320's engine 1 hit: ENG 1 FIRE on its ECAM, put out", async () => {
    await app.scenario("Toulon, 3 000 m · A320 · moteur 1 touché");
    app.steps(["A320 en vol", "moteur 1 touché", "extincteur"]);
    await app.step("A320 en vol");
    await app.js(`(() => { __bh.camera.damageRepair(); __bh.settings.vessel = "a320"; __bh.refresh(); return 1; })()`);
    await app.waitFor(`__bh.fleet.active === "a320"`, 30_000);
    await app.js(`(() => { __bh.game.flyAt(42.95, 5.9, 3000, 90, 150); for (let i = 0; i < 10; i++) __bh.step(1 / 30); return 1; })()`);
    await app.js(HELD_JS);
    await app.waitFor("!!__bh.camera.a320Ecam", 30_000);
    await app.stepDone("AP1 engagé");
    await app.step("moteur 1 touché");
    const said = await app.js<string[]>(`__bh.camera.damageHit("eng1", 0.2, "gun", { fire: true })`);
    await app.waitFor(`__bh.camera.a320Ecam.masterWarning`, 30_000);
    const L = await app.js<string[]>(`__bh.camera.a320Ecam.left().map((l) => l.colour + ":" + l.text.trim())`);
    console.log(`  A320 hit: ${JSON.stringify(said)} · E/WD ${L.join(" | ")}`);
    expect(said).toContain("ENG 1 FIRE");
    expect(L.some((l) => l.includes("ENG 1 FIRE"))).toBeTrue();
    await app.js(
      `(() => { __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset(); __bh.camera.setLook(12, -28); return 1; })()`,
    );
    await Bun.sleep(2500);
    await shot("d6-a320-ecam");
    await app.stepDone("ENG 1 FIRE");
    await app.step("extincteur");
    // (as its crew: the FIRE pushbutton, agent 1 — its fire system puts it out within 3 s nine times in ten; else agent 2)
    expect(await app.js<boolean>(`__bh.camera.extinguish()`)).toBeTrue();
    const outIn = async (ms: number) =>
      app
        .waitFor(`!__bh.camera.a320Fail.active.has("eng1-fire")`, ms)
        .then(() => true)
        .catch(() => false);
    let agents = 1;
    if (!(await outIn(6000))) {
      console.log("  agent 1 did not put it out: agent 2");
      expect(await app.js<boolean>(`__bh.camera.extinguish()`)).toBeTrue();
      agents = 2;
      expect(await outIn(6000)).toBeTrue();
    }
    await Bun.sleep(500);
    const L2 = await app.js<string[]>(`__bh.camera.a320Ecam.left().map((l) => l.colour + ":" + l.text.trim())`);
    console.log(`  out with ${agents} agent(s) · E/WD ${L2.join(" | ")}`);
    const I = await app.js<{ engines: { fire: boolean; out: boolean }[] }>(`__bh.camera.damageInfo()`);
    console.log(`  after the agents: ${JSON.stringify(I)}`);
    expect(I.engines[0]!.fire).toBeFalse();
    expect(I.engines[0]!.out).toBeTrue();
    await app.stepDone("feu éteint, moteur 1 coupé");
  }, 300_000);
});
