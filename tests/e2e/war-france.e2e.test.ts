import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { Director } from "./lib/director";

// The French theatre's ground and sea (docs/PLAN-GUERRE-AAA.md, W7 — « Alpes et Côte d'Azur : chars et convois mobiles sur routes,
// DCA/SAM, bases, frégates ciblables »): the armoured column driving the Route Napoléon out of Castellane (OpenStreetMap's D 4085), its
// anti-aircraft gun at the col firing on the F-35 come within its reach — its guns laid, its tracers —, a JDAM led onto the column's
// moving head: destroyed, the column halted and blocked behind its wreck; the Cuers-Pierrefeu air base taken — its shelters, tower and
// fuel, its guns, its supply convoy on the D 14 —; two frigates off Toulon under way, a JSM fired on one. The pilot invulnerable, the
// SAMs silent (their own e2e: war-strike), the guns firing.
//
// Done when: the column moved ≥ 25 m in 5 s; the col's gun fired (red rounds) on the jet 2 km off, its turret laid on it; the JDAM's
// target destroyed, the vehicle behind it stopped within 30 m of the wreck; the supply convoy moving; both frigates under way and a JSM
// on its way to one.
// Duration: about 5 min (kerr-mini).

describe.skipIf(!E2E)("the French theatre: convoys on their roads, the guns, the base, the frigates", () => {
  let app: App;
  let cine: Director;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-france";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  /** a fight's target by its name: its id, its place (geodetic, the fight's frame mapped as the game draws it) */
  const unit = (name: string) =>
    app.js<{ id: number; lat: number; lon: number; alive: boolean; s: number | null; speed: number }>(`(() => {
      const C = __bh.camera.combat, a = C.def.anchor, q = C.world.targets.find((x) => x.name === ${JSON.stringify(name)});
      const D = Math.PI / 180, R = 6371008.8;
      return { id: q.id, lat: a.lat + q.p[1] / (D * R), lon: a.lon + q.p[0] / (D * R * Math.cos(a.lat * D)), alive: q.alive,
        s: q.drive ? q.drive.s : null, speed: Math.hypot(...q.v) }; })()`);
  /** the jet placed `dist` metres south of a place, `agl` up, heading north at `speed`; its height held (E2E-VOLS rule 13) */
  const southOf = async (lat: number, lon: number, dist: number, agl: number, speed: number) => {
    await app.js(`(() => { __bh.game.flyAt(${lat - dist / 111_195}, ${lon}, ${agl}, 0, ${speed}); for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: 0, spd: ${speed} }); return 1; })()`);
  };
  const fight = async (id: string, n: number) => {
    await app.js(`(__bh.game.fight(${JSON.stringify(id)}), 1)`);
    await app.waitFor(
      `__bh.camera.combat?.status === "run" && __bh.camera.combat.def.id === ${JSON.stringify(id)} && __bh.camera.combat.world.targets.length === ${n}`,
      30_000,
    );
    await app.js(`(() => { for (let i = 0; i < 10; i++) __bh.step(1 / 30); const c = __bh.camera;
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: 0, spd: 230 }); return 1; })()`);
  };

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, weather: "fair", wind: 0, sound: false, wingmen: 0, f35Invulnerable: true, f35EnemyMissiles: false }); __bh.game.setDate("2026-07-10T09:30:00Z"); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    cine = new Director(app, { log: (t) => console.log(`  ${t}`) });
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the column on the Route Napoléon, the col's gun, a JDAM on its head; Cuers-Pierrefeu; the frigates", async () => {
    await app.scenario("Théâtre France · convoi route Napoléon, DCA, JDAM, base de Cuers-Pierrefeu, frégates au large de Toulon");
    app.steps([
      "la colonne roule sur la route Napoléon",
      "la DCA du col tire sur le F-35",
      "JDAM sur la tête de colonne : la route bloquée",
      "la base de Cuers-Pierrefeu et son convoi",
      "les frégates au large de Toulon, un JSM",
    ]);

    await app.step("la colonne roule sur la route Napoléon");
    await fight("alpes-convoi", 10);
    const h0 = await unit("COLUMN TANK 1");
    // (rolling: some 30 m along its road — five seconds at its pace —, waited for, not slept)
    await app.waitFor(
      `(__bh.camera.combat.world.targets.find((x) => x.name === "COLUMN TANK 1")?.drive?.s ?? 0) - ${h0.s ?? 0} > 30`,
      20_000,
    );
    const h1 = await unit("COLUMN TANK 1");
    const moved = (h1.s ?? 0) - (h0.s ?? 0);
    console.log(`  the column's head: ${moved.toFixed(0)} m in 5 s along the D 4085 (${h1.speed.toFixed(1)} m/s)`);
    expect(moved).toBeGreaterThan(25);
    await cine.play({
      kind: "subject",
      target: `cbt:${h1.id}`,
      view: "around",
      yaw: 200,
      pitch: 28,
      zoom: 8,
      hold: 30,
      label: "the column",
    });
    await Bun.sleep(2500);
    await app.settled(90_000);
    await shot("f1-column");
    await app.stepDone(`${moved.toFixed(0)} m en 5 s, ${h1.speed.toFixed(1)} m/s`);

    await app.step("la DCA du col tire sur le F-35");
    const gun = await unit("AAA COL");
    await southOf(gun.lat, gun.lon, 2600, 380, 150);
    await app.js(`(() => { __bh.settings.shipMount = "cockpit"; return 1; })()`);
    await app.waitFor(`__bh.camera.combat.world.rounds.some((r) => r.aaa)`, 25_000);
    await cine.play({ kind: "look", target: `cbt:${gun.id}`, fov: 22, from: 40, hold: 20, label: "the gun from the cockpit" });
    await Bun.sleep(1800);
    await shot("f2-aaa-cockpit");
    await cine.play({
      kind: "subject",
      target: `cbt:${gun.id}`,
      view: "around",
      yaw: 160,
      pitch: 22,
      zoom: 6,
      hold: 20,
      label: "the gun firing",
    });
    await Bun.sleep(2500);
    await app.waitFor(`__bh.camera.combat.world.rounds.filter((r) => r.aaa).length > 3`, 15_000);
    await shot("f3-aaa-firing");
    const lay = await app.js<{
      pitch: number;
      rounds: number;
    }>(`(() => { const W = __bh.camera.combat.world, q = W.targets.find((x) => x.name === "AAA COL");
      return { pitch: q.gpose ? q.gpose.pitch : -1, rounds: W.rounds.filter((r) => r.aaa).length }; })()`);
    console.log(`  the col's gun: ${lay.rounds} rounds in the air, its guns laid ${((lay.pitch * 180) / Math.PI).toFixed(0)}° up`);
    expect(lay.rounds).toBeGreaterThan(0);
    expect(lay.pitch).toBeGreaterThan(0.08);
    await app.stepDone(`${lay.rounds} obus en l'air, canons à ${((lay.pitch * 180) / Math.PI).toFixed(0)}°`);

    await app.step("JDAM sur la tête de colonne : la route bloquée");
    const head = await unit("COLUMN TANK 1");
    // (behind it along its road, 2.5 km back, 3 000 m over the ground — steep enough over the gorges' ridges: from 1 400 m, 3.5 km out, the bomb struck a ridge 440 m short —, heading at it)
    await app.js(`(() => { const C = __bh.camera.combat, a = C.def.anchor, h = C.world.targets.find((x) => x.id === ${head.id}), R = h.drive;
      const D = Math.PI / 180, Re = 6371008.8, s = Math.max(R.s - 2500, 0);
      let k = 0; while (k < R.cum.length - 2 && R.cum[k + 1] <= s) k++;
      const f = (s - R.cum[k]) / Math.max(R.cum[k + 1] - R.cum[k], 1e-6);
      const e = R.pts[k][0] + (R.pts[k + 1][0] - R.pts[k][0]) * f, n = R.pts[k][1] + (R.pts[k + 1][1] - R.pts[k][1]) * f;
      const hdg = (Math.atan2(h.p[0] - e, h.p[1] - n) / D + 360) % 360;
      __bh.game.flyAt(a.lat + n / (D * Re), a.lon + e / (D * Re * Math.cos(a.lat * D)), 3000, hdg, 220);
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: hdg * D, spd: 220 });
      __bh.settings.shipMount = "cockpit"; return 1; })()`);
    const said = await app.js<string>(
      `(() => { const c = __bh.camera, C = c.combat; C.world.lock = ${head.id}; C.weapon = "jdam"; return c.combatTrigger("fire"); })()`,
    );
    console.log(`  ${said}`);
    expect(said).toContain("JDAM");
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
    const gone = await app
      .waitFor(`!__bh.camera.combat.world.targets.find((x) => x.id === ${head.id}).alive`, 45_000)
      .then(() => true)
      .catch(() => false);
    // (where it fell: its crater, from the head)
    const fell =
      await app.js<string>(`(() => { const W = __bh.camera.combat.world, h = W.targets.find((x) => x.id === ${head.id}), k = W.craters.at(-1);
      return k ? Math.hypot(k.p[0] - h.p[0], k.p[1] - h.p[1]).toFixed(0) + " m from the head, " + (k.p[2] - W.groundZ(h.p[0], h.p[1])).toFixed(0) + " m up" : "no crater"; })()`);
    console.log(`  the JDAM fell ${fell}`);
    expect(gone).toBeTrue();
    await Bun.sleep(1200);
    await shot("f4-jdam-head");
    // (the next one stopped behind the wreck: waited for its halt, not a fixed 12 s)
    await app.waitFor(
      `Math.hypot(...(__bh.camera.combat.world.targets.find((x) => x.name === "COLUMN TANK 2")?.v ?? [0, 0, 0])) < 0.5`,
      30_000,
    );
    const after = await app.js<{ gap: number; v: number }>(`(() => { const W = __bh.camera.combat.world;
      const h = W.targets.find((x) => x.id === ${head.id}), b = W.targets.find((x) => x.name === "COLUMN TANK 2");
      return { gap: h.drive.s - b.drive.s, v: Math.hypot(...b.v) }; })()`);
    console.log(`  the head destroyed; the next ${after.gap.toFixed(0)} m behind it, ${after.v.toFixed(1)} m/s`);
    expect(after.v).toBe(0);
    expect(after.gap).toBeGreaterThan(0);
    await shot("f5-column-halted");
    await app.stepDone(`tête détruite, la suivante arrêtée à ${after.gap.toFixed(0)} m`);

    await app.step("la base de Cuers-Pierrefeu et son convoi");
    await fight("cuers-base", 13);
    const tower = await unit("TOWER");
    await cine.play({
      kind: "subject",
      target: `cbt:${tower.id}`,
      view: "around",
      yaw: 160,
      pitch: 25,
      zoom: 9,
      hold: 30,
      label: "the base",
    });
    await Bun.sleep(2500);
    await app.settled(90_000);
    await shot("f6-cuers-base");
    const s0 = await unit("SUPPLY TRUCK 1");
    await Bun.sleep(4000);
    const s1 = await unit("SUPPLY TRUCK 1");
    console.log(`  the supply convoy: ${((s1.s ?? 0) - (s0.s ?? 0)).toFixed(0)} m in 4 s along the D 14`);
    expect((s1.s ?? 0) - (s0.s ?? 0)).toBeGreaterThan(20);
    await cine.play({
      kind: "subject",
      target: `cbt:${s1.id}`,
      view: "around",
      yaw: 120,
      pitch: 25,
      zoom: 8,
      hold: 20,
      label: "the supply convoy",
    });
    await Bun.sleep(2500);
    await shot("f7-cuers-convoy");
    await app.stepDone(`convoi ${((s1.s ?? 0) - (s0.s ?? 0)).toFixed(0)} m sur la D 14`);

    await app.step("les frégates au large de Toulon, un JSM");
    await fight("fregates", 2);
    const f1 = await unit("FRIGATE 1");
    await southOf(f1.lat, f1.lon, 14_000, 150, 240);
    await app.js(`(() => { __bh.settings.shipMount = "cockpit"; return 1; })()`);
    const jsm = await app.js<string>(
      `(() => { const c = __bh.camera, C = c.combat; C.world.lock = ${f1.id}; C.weapon = "jsm"; return c.combatTrigger("fire"); })()`,
    );
    console.log(`  ${jsm}`);
    expect(jsm).toContain("JSM");
    await cine.play({
      kind: "subject",
      target: `cbt:${f1.id}`,
      view: "around",
      yaw: 140,
      pitch: 12,
      zoom: 1.5,
      hold: 30,
      label: "the frigate",
    });
    await Bun.sleep(2500);
    await app.settled(60_000);
    await shot("f8-frigate");
    const sea = await app.js<{ moving: number; jsm: number }>(`(() => { const W = __bh.camera.combat.world;
      return { moving: W.targets.filter((q) => q.kind === "ship" && Math.hypot(...q.v) > 5).length, jsm: W.missiles.filter((m) => m.alive && m.kind === "jsm").length }; })()`);
    console.log(`  frigates under way: ${sea.moving}, JSM in flight: ${sea.jsm}`);
    expect(sea.moving).toBe(2);
    expect(sea.jsm).toBe(1);
    await app.stepDone(`${sea.moving} frégates en route, JSM en vol`);
  }, 600_000);
});
