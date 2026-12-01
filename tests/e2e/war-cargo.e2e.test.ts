import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { Director } from "./lib/director";

// The A320 at war (docs/PLAN-GUERRE-AAA.md, W9 — « cargo à protéger » ; the plan's proof « e2e : escorte cargo attaqué »): the mission
// « Escorte d'un cargo » — the cargo an A320 of the fleet on its own flight model (its stand-in in the fight), bound from Toulon out to sea;
// two fighters sent after it, not after the pilot: they close on it; intercepted as an escort does, far ahead of it — an AIM-120 from
// behind, then AIM-9Xs from their six (legs jumped, E2E-VOLS rule 13) —; the cargo escorted to its rendezvous at ×4; the mission won.
// Seen from the F-35's cockpit throughout (Sam, 1 Dec 2026: « fais cet e2e depuis la vue cockpit du F-35, avec les interfaces et la vue »):
// its HUD, its panoramic display, the look turned onto the cargo, onto the bandits.
//
// Done when: the cargo a fleet A320 with its stand-in; the bandits after the cargo (their prey), closing on it; both bandits down; the
// cargo at its rendezvous, the mission won. The pilot invulnerable, his stores never spent, the bandits « easy ».
// Duration: about 5 min (kerr-mini).

describe.skipIf(!E2E)("the mission « Escorte d'un cargo »: the bandits after the cargo, intercepted, the cargo escorted", () => {
  let app: App;
  let cine: Director;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-cargo";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  /** from the cockpit, the look locked on a craft, the lens drawn in */
  const look = async (target: string, fov: number) => {
    await cine.play({ kind: "look", target, fov, from: 50, hold: 30, label: target });
    await Bun.sleep(2500);
  };
  /** a mission unit's fight target: its id, its place (geodetic), alive, hp */
  const unit = (id: string) =>
    app.js<{ id: number; lat: number; lon: number; alive: boolean; hp: number }>(`(() => {
      const c = __bh.camera, M = c.mission, a = M.anchor, q = c.combat.world.targets.find((x) => x.id === M.units.get(${JSON.stringify(id)}).target);
      const D = Math.PI / 180, R = 6371008.8;
      return { id: q.id, lat: a.lat + q.p[1] / (D * R), lon: a.lon + q.p[0] / (D * R * Math.cos(a.lat * D)), alive: q.alive, hp: q.hp }; })()`);
  const gap = (a: string, b: string) =>
    app.js<number>(`(() => { const c = __bh.camera, W = c.combat.world, M = c.mission, p = W.target(M.units.get(${JSON.stringify(a)}).target),
      q = W.target(M.units.get(${JSON.stringify(b)}).target); return p && q ? Math.hypot(p.p[0] - q.p[0], p.p[1] - q.p[1], p.p[2] - q.p[2]) : -1; })()`);
  const ownGap = (a: string) =>
    app.js<number>(`(() => { const c = __bh.camera, P = c.combat.last, q = c.combat.world.target(c.mission.units.get(${JSON.stringify(a)}).target);
      return q ? Math.hypot(P.p[0] - q.p[0], P.p[1] - q.p[1], P.p[2] - q.p[2]) : -1; })()`);
  /** the jet placed behind a fight target (`back` m on its six, its height, its heading), its height and speed held (rule 13) */
  const onSix = (id: number, back: number) =>
    app.js(`(() => { const c = __bh.camera, M = c.mission, a = M.anchor, W = c.combat.world, q = W.targets.find((x) => x.id === ${id});
      const D = Math.PI / 180, Re = 6371008.8, sp = Math.hypot(...q.v) || 1, f = q.v.map((x) => x / sp);
      const e = q.p[0] - f[0] * ${back}, n = q.p[1] - f[1] * ${back}, z = q.p[2] - f[2] * ${back};
      const hdg = (Math.atan2(f[0], f[1]) / D + 360) % 360, agl = Math.max(600, z - W.groundZ(e, n));
      __bh.game.flyAt(a.lat + n / (D * Re), a.lon + e / (D * Re * Math.cos(a.lat * D)), agl, hdg, Math.max(200, Math.hypot(q.v[0], q.v[1])));
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: hdg * D, spd: 300 }); __bh.settings.shipMount = "cockpit"; return 1; })()`);

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, sound: false, f35Invulnerable: true, f35InfiniteAmmo: true, f35AiSkill: "easy", f35EnemyMissiles: false }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    cine = new Director(app, { log: (t) => console.log(`  ${t}`) });
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the cargo an A320 of the fleet; the bandits after it; intercepted; the cargo escorted: won", async () => {
    await app.scenario("Escorte d'un cargo · vue cockpit F-35 · deux chasseurs envoyés contre le cargo");
    app.steps(["le cargo, un A320 de la flotte", "les chasseurs sur le cargo", "interceptés : AIM-120, AIM-9X", "le cargo au rendez-vous"]);

    await app.step("le cargo, un A320 de la flotte");
    await app.js(`(() => { __bh.flight.missions.fly("cargo-escorte"); return 1; })()`);
    await app.waitFor(`__bh.camera.mission?.run.spec.id === "cargo-escorte" && !!__bh.camera.mission.units.get("cargo")?.target`, 30_000);
    await app.js(`(() => { for (let i = 0; i < 10; i++) __bh.step(1 / 30); const c = __bh.camera;
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: 115 * Math.PI / 180, spd: 200 }); __bh.settings.shipMount = "cockpit"; return 1; })()`);
    const C = await app.js<{ k: number; type: string; stand: boolean; order: string } | null>(`(() => {
      const c = __bh.camera, w = c.wing?.list.find((x) => x.cs === "CARGO 01"); if (!w) return null;
      const q = c.combat.world.target(c.mission.units.get("cargo").target);
      return { k: w.k, type: w.jet.prof.id, stand: q?.fleetK === w.k && q.fleetDrawn === false, order: w.order?.kind ?? "-" }; })()`);
    console.log(`  the cargo: ${JSON.stringify(C)}`);
    expect(C?.type).toBe("a320");
    expect(C?.stand).toBeTrue();
    expect(C?.order).toBe("goto");
    await app.settled(60_000);
    await look(`wing:${C!.k}`, 22);
    await shot("c1-cockpit-cargo");
    await app.stepDone(`cargo = membre ${C?.k}, A320, en route`);

    await app.step("les chasseurs sur le cargo");
    // (×4 until they come — 40 s of the mission —, then ×1)
    await app.js(`(() => { __bh.settings.timeSpeed *= 4; return 1; })()`);
    await app.waitFor(`!!__bh.camera.mission.units.get("b1")?.target && !!__bh.camera.mission.units.get("b2")?.target`, 40_000);
    await app.js(`(() => { __bh.settings.timeSpeed /= 4; return 1; })()`);
    const prey = await app.js<boolean>(`(() => { const c = __bh.camera, W = c.combat.world, M = c.mission;
      return ["b1", "b2"].every((u) => W.target(M.units.get(u).target).ai.prey === M.units.get("cargo").target); })()`);
    expect(prey).toBeTrue();
    const g0 = await gap("b1", "cargo");
    const o0 = await ownGap("b1");
    // (an escort's interception: met far ahead of the cargo — they close on it, their prey, at 430 m/s: within gun range in under 2 min)
    await app.waitFor(
      `(() => { const c = __bh.camera, W = c.combat.world, M = c.mission, b = W.target(M.units.get("b1").target), q = W.target(M.units.get("cargo").target);
        return !q || Math.hypot(b.p[0] - q.p[0], b.p[1] - q.p[1], b.p[2] - q.p[2]) < 45_000; })()`,
      120_000,
    );
    const g1 = await gap("b1", "cargo");
    const o1 = await ownGap("b1");
    console.log(
      `  bandit 1: ${(g0 / 1000).toFixed(1)} → ${(g1 / 1000).toFixed(1)} km of the cargo; ${(o0 / 1000).toFixed(1)} → ${(o1 / 1000).toFixed(1)} km of the pilot`,
    );
    // (closing on the cargo: their way its way — a few seconds of it)
    expect(g1).toBeLessThanOrEqual(g0);
    await look(`cbt:${(await unit("b1")).id}`, 18);
    await shot("c2-cockpit-bandits");
    await app.stepDone(`bandit 1 de ${(g0 / 1000).toFixed(0)} à ${(g1 / 1000).toFixed(0)} km du cargo`);

    await app.step("interceptés : AIM-120, AIM-9X");
    for (const u of ["b1", "b2"]) {
      for (let k = 0; k < 10; k++) {
        const b = await unit(u);
        if (!b.alive) break;
        // (an AIM-120 from 3 km behind first, then AIM-9Xs from 1.5 km on its six — 3 s apart: its flares burning out)
        if (k > 0) await Bun.sleep(3000);
        await onSix(b.id, k === 0 ? 3000 : 1500);
        // (as a pilot: its radar track selected and locked (Tab), the weapon chosen, its HUD's SHOOT cue waited for — the lock's box red,
        // the launch zone's scale « in range » —, then the shot (Sam, 1 Dec 2026: « est-ce que tu utilises bien le target du HUD qui
        // indique la distance, et le moment pour tirer ? »))
        const weapon = k === 0 ? "aim120" : "aim9x";
        // (its track on the radar first — the beam swept at once after the placing; a Tab before it locked the next contact, a ship)
        await app.js(`(() => { __bh.camera.radarSweep = true; return 1; })()`);
        await app.waitFor(`__bh.camera.radar.tracks.has("cmb:${b.id}")`, 10_000);
        const locked =
          await app.js<string>(`(() => { const c = __bh.camera; c.pictureSelected = "cmb:${b.id}"; c.combat.weapon = ${JSON.stringify(weapon)};
          return c.radar.lock === "cmb:${b.id}" ? "Locked already" : c.radarLockNext(); })()`);
        const cue = await app
          .waitFor(`__bh.camera.radar.lock === "cmb:${b.id}" && __bh.camera.flightInfo?.().combat?.shoot === true`, 15_000)
          .then(() => true)
          .catch(() => false);
        const Z = await app.js<{ range: number; rMax: number; rMin: number } | null>(`__bh.camera.flightInfo?.().combat?.zone ?? null`);
        console.log(
          `  ${u}, ${locked}; SHOOT ${cue ? "lit" : "not lit"} — ${Z ? `${(Z.range / 1000).toFixed(1)} km in ${(Z.rMin / 1000).toFixed(1)}–${(Z.rMax / 1000).toFixed(1)} km` : "no zone"}`,
        );
        expect(cue).toBeTrue();
        if (k === 0) {
          await look(`cbt:${b.id}`, 20);
          await shot(`c3-cockpit-shoot-${u}`);
        }
        const said = await app.js<string>(`__bh.camera.combatTrigger("fire")`);
        console.log(`  ${u}, shot ${k + 1}: ${said}`);
        await app.waitFor(`!__bh.camera.combat?.world.missiles.some((m) => m.alive && m.owner === "blue" && m.from === 0)`, 50_000);
        // (how it ended: its burst on the bandit, a decoy drawn, the lock lost)
        console.log(
          `    → ${await app.js<string>(`(() => { const W = __bh.camera.combat?.world, m = W?.missiles.filter((x) => x.owner === "blue" && x.from === 0).at(-1), q = W?.target(${b.id});
            return m ? JSON.stringify({ end: m.end ?? "?", target: m.target === null ? "lost" : m.target < -1 ? "decoy" : m.target, hp: q ? Math.round(q.hp) : null, move: W.bfmOf(${b.id})?.move ?? null }) : "gone"; })()`)}`,
        );
        await Bun.sleep(500);
      }
    }
    const st = await app.js<Record<string, string> | null>(`__bh.camera.mission ? { ...__bh.camera.mission.run.state } : null`);
    const cargo = await unit("cargo").catch(() => null);
    console.log(`  objectives: ${JSON.stringify(st)}; the cargo's hp ${cargo?.hp.toFixed(0) ?? "lost"}`);
    expect(st?.bandits).toBe("done");
    await app.stepDone(`deux chasseurs abattus, cargo à ${cargo?.hp.toFixed(0)} pv`);

    await app.step("le cargo au rendez-vous");
    // (back with it — 3 km behind, its height —, ×4 to its rendezvous)
    const c2 = await unit("cargo");
    await app.js(`(() => { const c = __bh.camera; __bh.game.flyAt(${c2.lat + 0.012}, ${c2.lon - 0.025}, 6000, 115, 195);
      for (let i = 0; i < 10; i++) __bh.step(1 / 30); c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: 115 * Math.PI / 180, spd: 195 });
      __bh.settings.shipMount = "cockpit"; __bh.settings.timeSpeed *= 4; return 1; })()`);
    await look(`wing:${C!.k}`, 25);
    // (kept with it: the autopilot's heading onto the cargo each 2 s — its own way to its rendezvous, not the start's 115°: held on that,
    // the two drew apart at ×4 and the escort failed « too far »)
    let won = false;
    const t0 = Date.now();
    while (Date.now() - t0 < 180_000) {
      won = await app.js<boolean>(`__bh.camera.mission?.run.status === "won" || __bh.camera.missionLast?.status === "won"`);
      if (won || !(await app.js<boolean>(`!!__bh.camera.mission`))) break;
      if ((Date.now() - t0) % 20_000 < 2100)
        console.log(
          `  ${Math.round((Date.now() - t0) / 1000)} s: ${await app.js<string>(`(() => { const c = __bh.camera, w = c.wing.list.find((x) => x.cs === "CARGO 01"); const g = w ? c.fleetMembers().find((m) => m.k === w.k) : null;
            const D = Math.PI / 180; const d = g ? Math.hypot((g.lat - 42.73) * 111195, (g.lon - 6.72) * 111195 * Math.cos(42.73 * D)) : -1;
            return "cargo " + (d / 1000).toFixed(1) + " km from its rendezvous, " + (w?.mode ?? "?") + "/" + (w?.order?.kind ?? "-") + ", ×" + (__bh.settings.timeSpeed / 0.0020302544675).toFixed(1); })()`)}`,
        );
      await app.js(`(() => { const c = __bh.camera, P = c.combat.last, q = c.combat.world.target(c.mission.units.get("cargo").target);
        if (q) c.apSet({ hdg: Math.atan2(q.p[0] - P.p[0], q.p[1] - P.p[1]), spd: Math.hypot(q.p[0] - P.p[0], q.p[1] - P.p[1]) > 4000 ? 230 : 195 }); return 1; })()`);
      await Bun.sleep(2000);
    }
    await app.js(`(() => { __bh.settings.timeSpeed /= 4; return 1; })()`);
    const last = await app.js<string>(
      `JSON.stringify({ status: __bh.camera.mission?.run.status ?? __bh.camera.missionLast?.status, why: __bh.camera.missionLast?.why ?? null })`,
    );
    console.log(`  the mission: ${last}`);
    await Bun.sleep(1500);
    await shot("c4-cockpit-won");
    expect(won).toBeTrue();
    await app.stepDone("cargo au rendez-vous, mission gagnée");
  }, 600_000);
});
