import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type Shot } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender } from "../../tests/e2e/lib/promo-settings";

// The mission clip (docs/PLAN-VIDEOS-PROMO.md PV4-8 — Sam, 2 Dec 2026: « aussi, des missions en vidéo »; and PV4-2's Charles de Gaulle,
// the war's theme): the mission « Guerre Méditerranée » (W7c–W7d — war-mission.e2e flies it whole) as a film, frame by frame, its sound
// taped; the legs between jumped (E2E-VOLS rule 13), each leg a cut in place and time:
//   1. on the Charles de Gaulle off Toulon, a long lens by its bow on the F-35C in tension; fired: the cockpit; off the bow, low;
//   2. Cuers-Pierrefeu's SA-11: the JDAM's release from the cockpit, the bomb's own view to the ground (`bmb:<id>`), the burst about it;
//   3. the armoured column on the Route Napoléon: the release, the lead tank's last seconds from beside it, its burst;
//   4. the two fighters scrambled: the first from the cockpit, the AIM-9X's view to the hit, the wreck from beside it (the second shot
//      down unfilmed — its flares may draw a shot off);
//   5. back aboard: the final from the cockpit, the wire from the deck's edge, stopped.
// The fall of a bomb and the time between a release and its last seconds played unfilmed (`__bh.step`, the whole flight and the fight
// stepped, no frame drawn). The scene's data not waited for (a test's film — PROMO_WAIT=1 or PROMO_FULL=1 waits).
//
// Done when: PROMO frames captured; off the catapult; the SA-11, the column's head and the first bandit destroyed on film; a wire
// caught; nothing lost or paused, no data given up, the sound as long as the film. Duration: ~12 min (kerr-mini).

const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("mission");
mkdirSync(DIR, { recursive: true });
const FPS = 24;

describe.skipIf(!E2E)("the mission clip — « Guerre Méditerranée » on film", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  /** a mission unit's fight target: its id, its place (geodetic), alive */
  const unit = (id: string) =>
    app.js<{ id: number; lat: number; lon: number; alive: boolean }>(`(() => {
      const c = __bh.camera, M = c.mission, a = M.anchor, W = c.combat.world, q = W.targets.find((x) => x.id === M.units.get(${JSON.stringify(id)}).target);
      const D = Math.PI / 180, R = 6371008.8;
      return { id: q.id, lat: a.lat + q.p[1] / (D * R), lon: a.lon + q.p[0] / (D * R * Math.cos(a.lat * D)), alive: q.alive }; })()`);
  /** the jet set at a leg's start: `agl` over the ground, heading `hdg` at `speed`; its height held (E2E-VOLS rule 13) */
  const legAt = (lat: number, lon: number, agl: number, hdg: number, speed: number) =>
    app.js(`(() => { __bh.game.flyAt(${lat}, ${lon}, ${agl}, ${hdg}, ${speed}); for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      const c = __bh.camera; c.gearDown = false; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: ${hdg} * Math.PI / 180, spd: ${speed} });
      return 1; })()`);
  const fire = (target: number, weapon: string) =>
    app.js<string>(
      `(() => { const c = __bh.camera, C = c.combat; C.world.lock = ${target}; C.weapon = ${JSON.stringify(weapon)}; return c.combatTrigger("fire"); })()`,
    );
  /** the flight and the fight played unfilmed, a 24th of a second at a time, until `until` (page JS, true: stop) or `maxS` */
  const skip = (until: string, maxS: number) =>
    app.js<number>(`(() => { const stop = () => (${until}); let k = 0;
      for (; k < ${Math.round(maxS * FPS)} && !stop(); k++) __bh.step(1 / ${FPS}); return k / ${FPS}; })()`);
  /** the last bomb's time to the ground [s] (its height over the ground over its sink rate), or -1: none falling */
  const BOMB_TTI = `(() => { const W = __bh.camera.combat.world, b = W.bombs.filter((x) => x.alive).at(-1); if (!b) return -1;
    return (b.p[2] - W.groundZ(b.p[0], b.p[1])) / Math.max(-b.v[2], 1); })()`;

  test("the deck, the catapult, the SA-11, the column, the bandits, back aboard — on film", async () => {
    await app.scenario(
      `Vidéo promo · PV4-8 · mission « Guerre Méditerranée » filmée, ${promoLabel(R)} · Charles de Gaulle → Cuers → route Napoléon → chasseurs → appontage`,
    );
    app.steps([
      "sur le pont du Charles de Gaulle",
      "1 · la catapulte",
      "2 · le SA-11 à la JDAM",
      "3 · la tête de colonne",
      "4 · les chasseurs",
      "5 · l'appontage",
      "le son et le bilan",
    ]);

    await app.step("sur le pont du Charles de Gaulle");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, weather: "fair", wind: 2, earthClouds: 0, sound: true, f35Vapour: true, f35AutoProtect: false, f35Invulnerable: true, f35InfiniteAmmo: true, f35AiSkill: "easy", f35EnemyMissiles: false }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await app.js(`(() => { __bh.flight.missions.fly("guerre-med"); return 1; })()`);
    await app.waitFor(`__bh.camera.mission?.run.spec.id === "guerre-med"`, 30_000);
    await app.waitFor(`__bh.camera.mission.deckStart === null && !!__bh.camera.ourLanded`, 60_000);
    // (a July evening's golden hour — the mission's own date kept otherwise)
    // (run 1 at 18:10 UTC: the SA-11 and the column in the Alps' foothills already in the mountains' shadow — an hour earlier the sun
    // still on the valleys, the sea golden)
    await app.js(`(() => { __bh.game.setDate("2026-07-10T17:15:00Z"); return 1; })()`);
    await app.waitFor(`(() => { const c = __bh.camera; if (!c.catRun) c.catLaunch(0); return c.catRun?.phase === "tension"; })()`, 30_000);
    await app.js(`(() => { __bh.freeze(true); return 1; })()`);
    await app.settled(60_000);
    const cvs = await app.js<string>(`JSON.stringify(__bh.camera.carrierNow().map((k) => k.sp.kind))`);
    await app.stepDone(`sur la catapulte · porte-avions ${cvs}`);

    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ ...R });
    const marks: { t: number; what: string }[] = [];
    let at = 0;
    const cut = async (t: number, what: string, s: Shot) => {
      marks.push({ t, what });
      at = t;
      console.log(`  ✂ ${t.toFixed(2)} s · ${what}`);
      await D.play(s);
    };
    const mark = (t: number, what: string) => {
      marks.push({ t, what });
      console.log(`  ● ${t.toFixed(2)} s · ${what}`);
    };
    const checks: { t: number; lost: string | null; animate: boolean }[] = [];
    let film = 0;
    /** frames one by one while `each` says go on (true), at most `maxS` seconds; each second its state said */
    const rollWhile = async (maxS: number, each: (t: number) => Promise<boolean>) => {
      const end = film + maxS;
      while (film < end - 1e-6) {
        let go = true;
        await D.roll(1 / D.fps, async (t) => {
          film = t;
          go = await each(t);
        });
        film = Math.round((film + 1 / D.fps) * D.fps) / D.fps;
        if (!go) break;
        if (Math.round(film * D.fps) % D.fps === 0) {
          // (the open trails' keys and our damage — run 2: a wide white fan behind the jet from the release to the deck, enemy missiles
          // off; tipped over 5 s after the wire. Each trail's head's speed since the last second, `@m/s` — run 4: the white sheet still
          // behind the jet on its final, the jump rule in; only the ground units' smoke (g…, kind 4) white and open then: a column
          // rises 5 m/s, one dragged along with the jet would move at its speed)
          const c = await app.js<{
            lost: string | null;
            animate: boolean;
            alt: number | null;
            gs: number | null;
            trails: string;
            dmg: string;
          }>(
            `(() => { const c = __bh.camera, g = c.geoNow(), T = c.contrails?.trails ?? [], d = c.craftDamage;
              return { lost: document.querySelector(".craft-lost")?.textContent ?? null, animate: !!__bh.settings.animate, alt: g?.alt ?? null, gs: g?.gs ?? null,
                trails: (() => { const H = (window.__trh ??= {}); return T.filter((x) => x.open && x.kind !== 1 && x.kind !== 3).map((x) => {
                  const h = x.pts[x.pts.length - 1]?.p, o = H[x.key]; H[x.key] = h ? [...h] : null;
                  const v = h && o ? Math.hypot(h[0] - o[0], h[1] - o[1], h[2] - o[2]) : -1;
                  return x.key + ":" + x.kind + (v >= 0 ? "@" + v.toFixed(0) : ""); }).join(","); })(),
                dmg: d ? Object.entries(d.hp).filter(([, v]) => v > 0).map(([k, v]) => k + " " + v.toFixed(2)).join(",") : "" }; })()`,
          );
          checks.push({ t: film, lost: c.lost, animate: c.animate });
          console.log(
            `  t ${film.toFixed(0)} s · ${c.alt?.toFixed(0)} m · ${c.gs?.toFixed(0)} m/s${c.trails ? ` · trails ${c.trails}` : ""}${c.dmg ? ` · damage ${c.dmg}` : ""}${c.lost ? ` · LOST: ${c.lost}` : ""}`,
          );
        }
      }
    };

    // ── 1 · the catapult
    await app.step("1 · la catapulte");
    await cut(0, "the Charles de Gaulle's bow, a long lens", {
      kind: "track",
      about: "cv:0",
      look: "self",
      // (run 1 on the starboard side: the bow's fittings filled half the frame — the port side's deck edge, clear)
      side: -34,
      up: 21,
      along: 125,
      frame: 0.45,
      lag: 0,
      hold: 99,
      label: "the catapult, a long lens by the bow",
    });
    let phase = "cat";
    let airborneAt = -1;
    let gearUp = false;
    await rollWhile(11, async (t) => {
      const e = await app.js<{ cat: string | null; vs: number }>(
        `(() => ({ cat: __bh.camera.catRun?.phase ?? null, vs: __bh.camera.geoNow()?.vs ?? 0 }))()`,
      );
      if (e.cat === "airborne" && airborneAt < 0) {
        airborneAt = t;
        mark(t, "airborne");
      }
      if (airborneAt >= 0 && !gearUp && e.vs > 1.5 && t - airborneAt > 1) {
        gearUp = true;
        await app.js(`(() => { __bh.camera.gearDown = false; return 1; })()`);
        mark(t, "the gear up");
      }
      if (phase === "cat" && e.cat === "stroke") {
        phase = "stroke";
        await cut(t, "fired: the cockpit", { kind: "cockpit", yaw: 0, pitch: [-3, 2], fov: [64, 70], hold: 99, label: "fired" });
      } else if (phase !== "off" && airborneAt >= 0 && t - airborneAt > 0.3) {
        phase = "off";
        await cut(t, "off the bow, low over the sea", {
          kind: "flyby",
          lead: 2.2,
          side: -60,
          up: 3,
          ground: true,
          frame: 0.4,
          shake: 0.1,
          preroll: 0,
          hold: 99,
          label: "off the bow, passing low",
        });
      }
      return !(phase === "off" && t - at > 3.2);
    });
    expect(airborneAt).toBeGreaterThan(0);
    await app.stepDone(`en l'air à ${airborneAt.toFixed(1)} s`);

    // ── 2 · Cuers's SA-11
    await app.step("2 · le SA-11 à la JDAM");
    const sam = await unit("cuers-sam");
    await legAt(sam.lat - 3000 / 111_195, sam.lon, 2500, 0, 220);
    const s1 = await fire(sam.id, "jdam");
    console.log(`  ${s1}`);
    expect(s1).toContain("JDAM");
    await cut(film, "the release, from the cockpit", {
      kind: "cockpit",
      yaw: 0,
      pitch: [-8, -14],
      fov: [58, 50],
      hold: 99,
      label: "the JDAM's release: the HUD",
    });
    await rollWhile(2.2, async () => true);
    // (the fall played unfilmed to its last 3.5 s — some 20 s from 2 500 m)
    const sk1 = await skip(`${BOMB_TTI} < 3.5`, 40);
    console.log(`  the fall played unfilmed: ${sk1.toFixed(1)} s`);
    await cut(film, "the bomb's view", {
      kind: "chase",
      about: "bmb:last",
      back: 4,
      up: 0.6,
      side: 0.4,
      lag: 0.05,
      bank: 0,
      ahead: 300,
      fov: 46,
      shake: 0.25,
      preroll: 0,
      hold: 99,
      label: "the JDAM's last seconds",
    });
    let samAt = -1;
    await rollWhile(7, async (t) => {
      const st = await app.js<string>(`__bh.camera.mission.run.state.sam`);
      if (st === "done" && samAt < 0) {
        samAt = t;
        mark(t, "the SA-11 destroyed");
        await cut(t, "the SA-11's burst, about it", {
          kind: "orbit",
          about: `cbt:${sam.id}`,
          yaw: [200, 235],
          pitch: [22, 16],
          dist: [420, 330],
          fov: 46,
          preroll: 0,
          hold: 99,
          label: "Cuers's SA-11 burning",
        });
      }
      return samAt < 0 || t - samAt < 3.2;
    });
    expect(samAt).toBeGreaterThan(0);
    await app.stepDone(`SA-11 détruit à ${samAt.toFixed(1)} s`);

    // ── 3 · the column's head
    await app.step("3 · la tête de colonne");
    const head = await unit("col1");
    // (behind it along its road, 2.5 km back, 3 000 m over the ground — war-mission's way in)
    await app.js(`(() => { const c = __bh.camera, M = c.mission, a = M.anchor, h = c.combat.world.targets.find((x) => x.id === ${head.id}), R = h.drive;
      const D = Math.PI / 180, Re = 6371008.8, s = Math.max(R.s - 2500, 0);
      let k = 0; while (k < R.cum.length - 2 && R.cum[k + 1] <= s) k++;
      const f = (s - R.cum[k]) / Math.max(R.cum[k + 1] - R.cum[k], 1e-6);
      const e = R.pts[k][0] + (R.pts[k + 1][0] - R.pts[k][0]) * f, n = R.pts[k][1] + (R.pts[k + 1][1] - R.pts[k][1]) * f;
      const hdg = (Math.atan2(h.p[0] - e, h.p[1] - n) / D + 360) % 360;
      __bh.game.flyAt(a.lat + n / (D * Re), a.lon + e / (D * Re * Math.cos(a.lat * D)), 3000, hdg, 220);
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: hdg * D, spd: 220 }); return 1; })()`);
    const s2 = await fire(head.id, "jdam");
    console.log(`  ${s2}`);
    expect(s2).toContain("JDAM");
    await cut(film, "over the Route Napoléon, the release", {
      kind: "chase",
      back: 24,
      up: 5,
      side: -6,
      bank: 0.4,
      lag: 0.2,
      ahead: 200,
      fov: 60,
      shake: 0.3,
      hold: 99,
      label: "the release over the Alps' foothills",
    });
    await rollWhile(2.5, async () => true);
    const sk2 = await skip(`${BOMB_TTI} < 3`, 40);
    console.log(`  the fall played unfilmed: ${sk2.toFixed(1)} s`);
    // (the lead tank's last seconds from beside it on its road, low: the bomb comes down into the frame)
    await cut(film, "the lead tank, from beside its road", {
      kind: "orbit",
      about: `cbt:${head.id}`,
      yaw: [100, 120],
      pitch: [6, 9],
      dist: [90, 110],
      fov: 52,
      preroll: 0,
      hold: 99,
      label: "the column's head, its last seconds",
    });
    let colAt = -1;
    await rollWhile(7, async (t) => {
      const st = await app.js<string>(`__bh.camera.mission.run.state.column`);
      if (st === "done" && colAt < 0) {
        colAt = t;
        mark(t, "the column's head destroyed");
      }
      return colAt < 0 || t - colAt < 3;
    });
    expect(colAt).toBeGreaterThan(0);
    await app.stepDone(`char de tête détruit à ${colAt.toFixed(1)} s`);

    // ── 4 · the bandits
    await app.step("4 · les chasseurs");
    // (the scramble: played unfilmed until both bandits are there)
    await skip(
      `__bh.camera.mission.units.get("b1")?.target !== undefined && __bh.camera.mission.units.get("b2")?.target !== undefined`,
      20,
    );
    /** the jet set 1.5 km on a bandit's six, at its height and heading — a leg jumped */
    const onSix = (id: number) =>
      app.js(`(() => { const c = __bh.camera, M = c.mission, a = M.anchor, W = c.combat.world, q = W.targets.find((x) => x.id === ${id});
        const D = Math.PI / 180, Re = 6371008.8, sp = Math.hypot(...q.v) || 1, f = q.v.map((x) => x / sp);
        const e = q.p[0] - f[0] * 1500, n = q.p[1] - f[1] * 1500, z = q.p[2] - f[2] * 1500;
        const hdg = (Math.atan2(f[0], f[1]) / D + 360) % 360, agl = Math.max(600, z - W.groundZ(e, n));
        __bh.game.flyAt(a.lat + n / (D * Re), a.lon + e / (D * Re * Math.cos(a.lat * D)), agl, hdg, Math.max(200, Math.hypot(q.v[0], q.v[1])));
        for (let i = 0; i < 10; i++) __bh.step(1 / 30);
        c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: hdg * D, spd: 300 }); return 1; })()`);
    const MSL_LIVE = `__bh.camera.combat.world.missiles.some((m) => m.alive && m.owner === "blue" && m.from === 0)`;
    const b1 = await unit("b1");
    let downAt = -1;
    for (let k = 0; k < 4 && downAt < 0; k++) {
      if (k > 0) await skip(`__bh.camera.combat.world.decoys.length === 0`, 15);
      await onSix(b1.id);
      const said = await fire(b1.id, "aim9x");
      console.log(`  b1, shot ${k + 1}: ${said}`);
      await cut(film, k === 0 ? "the bandit from the cockpit" : "again, from the cockpit", {
        kind: "look",
        target: `cbt:${b1.id}`,
        fov: 20,
        from: 36,
        hold: 99,
        label: "FOX 2, from the cockpit",
      });
      await rollWhile(1.4, async () => true);
      await cut(film, "the missile's view", {
        kind: "chase",
        about: "msl:last",
        back: 6,
        up: 1.2,
        side: 2.5,
        lag: 0.12,
        bank: 0.15,
        ahead: 60,
        fov: 44,
        shake: 0.5,
        preroll: 0,
        hold: 99,
        label: "the AIM-9X's view",
      });
      await rollWhile(12, async (t) => {
        const e = await app.js<{ alive: boolean; live: boolean }>(
          `(() => ({ alive: __bh.camera.combat.world.targets.some((x) => x.id === ${b1.id} && x.alive), live: ${MSL_LIVE} }))()`,
        );
        if (!e.alive && downAt < 0) {
          downAt = t;
          mark(t, "the first bandit down");
          await cut(t, "the wreck, from beside it", {
            kind: "track",
            about: `cbt:${b1.id}`,
            side: -70,
            up: 14,
            along: [-40, -25],
            frame: 0.32,
            lag: 0.3,
            shake: 0.2,
            preroll: 0,
            hold: 99,
            label: "the wreck falling — from beside its path",
          });
        }
        if (downAt >= 0) return t - downAt < 3.5;
        return e.live;
      });
    }
    expect(downAt).toBeGreaterThan(0);
    // (the second shot down unfilmed — up to six shots, each played to its end)
    const b2 = await unit("b2");
    for (let k = 0; k < 6 && (await unit("b2")).alive; k++) {
      await skip(`__bh.camera.combat.world.decoys.length === 0`, 15);
      await onSix(b2.id);
      console.log(`  b2, shot ${k + 1} (unfilmed): ${await fire(b2.id, "aim9x")}`);
      await skip(`!(${MSL_LIVE})`, 25);
    }
    const bandits = await app.js<string>(`__bh.camera.mission.run.state.bandits`);
    await app.stepDone(
      `premier chasseur abattu à ${downAt.toFixed(1)} s · second ${(await unit("b2")).alive ? "en vol" : "abattu"} · bandits ${bandits}`,
    );

    // ── 5 · back aboard
    await app.step("5 · l'appontage");
    const said = await app.js<string>(
      `(() => { const c = __bh.camera; if (c.jetModes.ab) c.jetToggle("ab"); c.carrierFinal("cdg", 900, 72); __bh.fleet.fuel.f35 = 3000; return c.trapLand("cdg"); })()`,
    );
    console.log(`  ${said}`);
    await cut(film, "on the final, the cockpit", {
      kind: "cockpit",
      yaw: 0,
      pitch: [-7, -10],
      fov: [56, 50],
      hold: 99,
      label: "the final: the HUD, the deck, the ball",
    });
    let wireAt = -1;
    phase = "final";
    let finalAt = film;
    await rollWhile(22, async (t) => {
      const e = await app.js<{ wire: boolean }>(`(() => ({ wire: !!__bh.camera.trapWire }))()`);
      if (phase === "final" && t - finalAt > 4.5) {
        phase = "approach";
        await cut(t, "the trap, a long lens at the deck's edge", {
          kind: "track",
          about: "cv:0",
          look: "self",
          side: -34,
          up: 18,
          along: -80,
          frame: 0.75,
          lag: 0,
          preroll: 0,
          hold: 99,
          label: "the wire, from the deck's edge",
        });
      } else if (phase === "approach" && e.wire) {
        phase = "wire";
        wireAt = t;
        mark(t, "the wire caught");
      } else if (phase === "wire" && t - wireAt > 2.2) {
        phase = "stopped";
        finalAt = t;
        await cut(t, "stopped on the deck", {
          kind: "orbit",
          yaw: [210, 140],
          pitch: [6, 3],
          dist: [30, 24],
          fov: 50,
          preroll: 0,
          hold: 99,
          label: "aboard",
        });
      }
      return !(phase === "stopped" && t - finalAt > 3);
    });
    const won = await app.js<string>(`__bh.camera.mission?.run.status ?? __bh.camera.missionLast?.status ?? "—"`);
    expect(wireAt).toBeGreaterThan(0);
    await app.stepDone(`brin à ${wireAt.toFixed(1)} s · mission ${won}`);

    await app.step("le son et le bilan");
    writeFileSync(join(DIR, "marks.json"), `${JSON.stringify(marks, null, 1)}\n`);
    const out = await D.stop();
    const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
    // (PV6: the render settings asked held the whole film — none drifted)
    expect(cuts.render.drift).toEqual([]);
    console.log(`  cuts.json: frames ${cuts.frames}, a frame ${JSON.stringify(cuts.renderMs)} ms, sound ${JSON.stringify(cuts.audio)}`);
    expect(cuts.audio?.frames).toBe(cuts.frames);
    expect(cuts.audio.rmsDb).toBeGreaterThan(-45);
    expect(cuts.audio.peakDb).toBeLessThan(0.1);
    for (const c of checks) {
      expect(c.lost).toBeNull();
      expect(c.animate).toBe(true);
    }
    expect(cuts.dataWaits.filter((w: { gaveUp: boolean }) => w.gaveUp)).toEqual([]);
    expect(out).toBeTruthy();
    await app.stepDone(
      `${out} · ${(cuts.frames / cuts.fps).toFixed(1)} s · ${cuts.renderMs.median} ms une image · ${marks.map((m) => `${m.t.toFixed(1)} ${m.what}`).join(" · ")}`,
    );
  }, 2_400_000);
});
