import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { Director } from "./lib/director";

// The mission « Guerre Méditerranée » flown whole (docs/PLAN-GUERRE-AAA.md, W7c–W7d — « mission Guerre Méditerranée : catapulte →
// frappes → dogfight → appontage », its proof « e2e de mission complète »): the F-35C on the Charles de Gaulle's deck off Toulon, its
// wingman beside it; off the catapult; the Cuers-Pierrefeu base's SA-11 destroyed with a JDAM; the armoured column on the Route Napoléon
// stopped — its lead tank, the JDAM led along the road —; the two fighters scrambled then, shot down (AIM-120s, AIM-9Xs); back aboard on
// the wires; the mission won. The legs between are jumped (the jet set at each leg's start, E2E-VOLS rule 13); the pilot invulnerable, his
// stores never spent, the bandits « easy » — the mission's chain proved here, the fight's skill by war-dogfight (a « normal » pair
// dodged all four of a first run's missiles, 1 Dec 2026).
//
// Done when: on deck, then off the catapult climbing; each objective done in its order — sam, column, bandits, home —; the mission won.
// Duration: about 7 min (kerr-mini).

describe.skipIf(!E2E)("the mission « Guerre Méditerranée »: catapult, strikes, dogfight, back aboard", () => {
  let app: App;
  let cine: Director;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-mission";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  /** a mission unit's fight target: its id, its place (geodetic), alive */
  const unit = (id: string) =>
    app.js<{ id: number; lat: number; lon: number; alive: boolean }>(`(() => {
      const c = __bh.camera, M = c.mission, a = M.anchor, W = c.combat.world, q = W.targets.find((x) => x.id === M.units.get(${JSON.stringify(id)}).target);
      const D = Math.PI / 180, R = 6371008.8;
      return { id: q.id, lat: a.lat + q.p[1] / (D * R), lon: a.lon + q.p[0] / (D * R * Math.cos(a.lat * D)), alive: q.alive }; })()`);
  /** the jet set at a leg's start: `agl` over the ground, heading `hdg` at `speed`; its height held (E2E-VOLS rule 13) */
  const legAt = async (lat: number, lon: number, agl: number, hdg: number, speed: number) => {
    await app.js(`(() => { __bh.game.flyAt(${lat}, ${lon}, ${agl}, ${hdg}, ${speed}); for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: ${hdg} * Math.PI / 180, spd: ${speed} });
      __bh.settings.shipMount = "cockpit"; return 1; })()`);
  };
  const fire = (target: number, weapon: string) =>
    app.js<string>(
      `(() => { const c = __bh.camera, C = c.combat; C.world.lock = ${target}; C.weapon = ${JSON.stringify(weapon)}; return c.combatTrigger("fire"); })()`,
    );
  const state = () => app.js<Record<string, string>>(`({ ...__bh.camera.mission.run.state })`);

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, sound: false, f35Invulnerable: true, f35InfiniteAmmo: true, f35AiSkill: "easy" }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    cine = new Director(app, { log: (t) => console.log(`  ${t}`) });
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("on deck, off the catapult, Cuers's SA-11, the column's head, the two fighters, back aboard: won", async () => {
    await app.scenario("Mission « Guerre Méditerranée » · Charles de Gaulle → Cuers → route Napoléon → dogfight → appontage");
    app.steps([
      "sur le pont du Charles de Gaulle",
      "catapulte",
      "le SA-11 de Cuers à la JDAM",
      "la tête de colonne sur la route Napoléon",
      "les deux chasseurs abattus",
      "appontage : mission gagnée",
    ]);

    await app.step("sur le pont du Charles de Gaulle");
    await app.js(`(() => { __bh.flight.missions.fly("guerre-med"); return 1; })()`);
    await app.waitFor(`__bh.camera.mission?.run.spec.id === "guerre-med"`, 30_000);
    await app.waitFor(`__bh.camera.mission.deckStart === null && !!__bh.camera.ourLanded`, 60_000);
    await app.settled(90_000);
    await app.js(
      `(() => { __bh.settings.shipMount = "around"; __bh.refresh(); Object.assign(__bh.camera.outside, { yaw: 215, pitch: 18, dist: 260 }); return 1; })()`,
    );
    await Bun.sleep(1500);
    await shot("m1-on-deck");
    expect(await app.js<number>(`__bh.camera.wing?.list.length ?? 0`)).toBe(0);
    const units = await app.js<number>(`__bh.camera.combat.world.targets.length`);
    console.log(`  the mission's units in the fight: ${units}`);
    await app.stepDone(`sur le pont, ${units} unités ennemies en place`);

    await app.step("catapulte");
    const cat = await app.js<string>(`__bh.camera.catLaunch(0)`);
    console.log(`  ${cat}`);
    await app.waitFor(`__bh.camera.catRun?.phase === "airborne"`, 30_000);
    await Bun.sleep(2500);
    await shot("m2-catapult");
    await app.waitFor(`!__bh.camera.catRun`, 30_000);
    const g = await app.js<{ alt: number; vs: number }>(`__bh.camera.geoNow()`);
    expect(g.alt).toBeGreaterThan(60);
    // (the wingman: none set on the sea beside the deck — it crashed there, a first run —, mustered in the air once off the catapult)
    await app.waitFor(`(__bh.camera.wing?.list.filter((w) => w.alive).length ?? 0) === 1`, 30_000);
    expect(await app.js<number>(`(__bh.camera.wing?.list.filter((w) => !w.alive).length ?? 0)`)).toBe(0);
    await app.stepDone(`${g.alt.toFixed(0)} m, +${g.vs.toFixed(1)} m/s`);

    await app.step("le SA-11 de Cuers à la JDAM");
    const sam = await unit("cuers-sam");
    await legAt(sam.lat - 3000 / 111_195, sam.lon, 2500, 0, 220);
    const s1 = await fire(sam.id, "jdam");
    console.log(`  ${s1}`);
    expect(s1).toContain("JDAM");
    await cine.play({
      kind: "subject",
      target: `cbt:${sam.id}`,
      view: "around",
      yaw: 200,
      pitch: 25,
      zoom: 8,
      hold: 60,
      label: "the SA-11",
    });
    await app.waitFor(`__bh.camera.mission.run.state.sam === "done"`, 50_000);
    await Bun.sleep(1500);
    await shot("m3-sam");
    await app.stepDone("SA-11 détruit");

    await app.step("la tête de colonne sur la route Napoléon");
    const head = await unit("col1");
    // (behind it along its road, 2.5 km back, 3 000 m over the ground — war-france's way in)
    await app.js(`(() => { const c = __bh.camera, M = c.mission, a = M.anchor, h = c.combat.world.targets.find((x) => x.id === ${head.id}), R = h.drive;
      const D = Math.PI / 180, Re = 6371008.8, s = Math.max(R.s - 2500, 0);
      let k = 0; while (k < R.cum.length - 2 && R.cum[k + 1] <= s) k++;
      const f = (s - R.cum[k]) / Math.max(R.cum[k + 1] - R.cum[k], 1e-6);
      const e = R.pts[k][0] + (R.pts[k + 1][0] - R.pts[k][0]) * f, n = R.pts[k][1] + (R.pts[k + 1][1] - R.pts[k][1]) * f;
      const hdg = (Math.atan2(h.p[0] - e, h.p[1] - n) / D + 360) % 360;
      __bh.game.flyAt(a.lat + n / (D * Re), a.lon + e / (D * Re * Math.cos(a.lat * D)), 3000, hdg, 220);
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: hdg * D, spd: 220 }); __bh.settings.shipMount = "cockpit"; return 1; })()`);
    const s2 = await fire(head.id, "jdam");
    console.log(`  ${s2}`);
    expect(s2).toContain("JDAM");
    await cine.play({
      kind: "subject",
      target: `cbt:${head.id}`,
      view: "around",
      yaw: 230,
      pitch: 28,
      zoom: 10,
      hold: 60,
      label: "the column's head",
    });
    await app.waitFor(`__bh.camera.mission.run.state.column === "done"`, 50_000);
    await Bun.sleep(1500);
    await shot("m4-column");
    await app.stepDone("char de tête détruit, la colonne arrêtée");

    await app.step("les deux chasseurs abattus");
    await app.waitFor(
      `__bh.camera.mission.units.get("b1")?.target !== undefined && __bh.camera.mission.units.get("b2")?.target !== undefined`,
      15_000,
    );
    // (each bandit in turn: the jet set 1.5 km on its six, at its height and heading — a leg jumped —, an AIM-9X; again while it lives,
    // ten times at most, 5 s apart. From its six a 9X is drawn off by its flares about one shot in two (tests: 5 of 10, novice or normal) — the
    // first runs, the jet chasing on its autopilot, fired a dozen into a turning fight for one kill)
    for (const u of ["b1", "b2"]) {
      for (let k = 0; k < 10; k++) {
        const b = await unit(u);
        if (!b.alive) break;
        // (its last flares burnt out first — 5 s —: shots in a row met the flares of the one before, a run's eight from its six all drawn off)
        if (k > 0) await app.waitFor(`__bh.camera.combat.world.decoys.length === 0`, 15_000);
        await app.js(`(() => { const c = __bh.camera, M = c.mission, a = M.anchor, W = c.combat.world, q = W.targets.find((x) => x.id === ${b.id});
          const D = Math.PI / 180, Re = 6371008.8, sp = Math.hypot(...q.v) || 1, f = q.v.map((x) => x / sp);
          const e = q.p[0] - f[0] * 1500, n = q.p[1] - f[1] * 1500, z = q.p[2] - f[2] * 1500;
          const hdg = (Math.atan2(f[0], f[1]) / D + 360) % 360, agl = Math.max(600, z - W.groundZ(e, n));
          __bh.game.flyAt(a.lat + n / (D * Re), a.lon + e / (D * Re * Math.cos(a.lat * D)), agl, hdg, Math.max(200, Math.hypot(q.v[0], q.v[1])));
          for (let i = 0; i < 10; i++) __bh.step(1 / 30);
          c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: hdg * D, spd: 300 }); __bh.settings.shipMount = "cockpit"; return 1; })()`);
        const said = await fire(b.id, "aim9x");
        console.log(`  ${u}, shot ${k + 1}: ${said}`);
        if (k === 0) await cine.play({ kind: "look", target: `cbt:${b.id}`, fov: 18, from: 35, hold: 10, label: `${u} from the cockpit` });
        await app.waitFor(`!__bh.camera.combat.world.missiles.some((m) => m.alive && m.owner === "blue" && m.from === 0)`, 20_000);
        await Bun.sleep(500);
      }
      const b = await unit(u);
      console.log(`  ${u}: ${b.alive ? "still flying" : "down"}`);
    }
    await shot("m5-dogfight");
    const bandits = (await state()).bandits;
    console.log(`  the bandits: ${bandits}`);
    expect(bandits).toBe("done");
    await app.stepDone("deux chasseurs abattus");

    await app.step("appontage : mission gagnée");
    await app.js(
      `(() => { __bh.settings.shipMount = "cockpit"; const r = __bh.camera.carrierFinal("cdg", 2500, 75); __bh.fleet.fuel.f35 = 3000; return r; })()`,
    );
    await Bun.sleep(300);
    const trap = await app.js<string>(`__bh.camera.trapLand("cdg")`);
    console.log(`  ${trap}`);
    await app.waitFor(`__bh.camera.trapRun?.ball === true`, 60_000);
    await Bun.sleep(3000);
    await shot("m6-ball");
    await app.waitFor(`!!__bh.camera.trapLast`, 90_000);
    const last = await app.js<{ grade: string; wire: number }>(`__bh.camera.trapLast`);
    console.log(`  the ${last.wire}-wire — ${last.grade}`);
    const won = await app
      .waitFor(`__bh.camera.mission?.run.status === "won" || __bh.camera.missionLast?.status === "won"`, 30_000)
      .then(() => true)
      .catch(() => false);
    if (!won)
      console.log(
        `  not won: ${await app.js<string>(`JSON.stringify({ state: __bh.camera.mission?.run.state, status: __bh.camera.mission?.run.status ?? __bh.camera.missionLast?.status, why: __bh.camera.missionLast?.why, landed: !!__bh.camera.ourLanded, deck: __bh.camera.ourLanded?.deck?.pl.key ?? null, trap: __bh.camera.trapLast })`)}`,
      );
    expect(won).toBeTrue();
    await app.js(
      `(() => { __bh.settings.shipMount = "around"; __bh.refresh(); Object.assign(__bh.camera.outside, { yaw: 230, pitch: 14, dist: 90 }); return 1; })()`,
    );
    await Bun.sleep(1500);
    await shot("m7-aboard");
    const end = await state().catch(() => ({}) as Record<string, string>);
    console.log(`  objectives: ${JSON.stringify(end)}`);
    await app.stepDone(`brin ${last.wire}, ${last.grade} — mission gagnée`);
  }, 600_000);
});
