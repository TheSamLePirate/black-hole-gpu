import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type Shot } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender } from "../../tests/e2e/lib/promo-settings";

// The dogfight clip (docs/PLAN-VIDEOS-PROMO.md PV4-1b — Sam, 2 Dec 2026: « les dogfights », the plan's « poursuite du bandit, canon »): the
// fight « dogfight » off Toulon (W6: two aggressors on the real flight model and the combat AI's manoeuvres) at a July evening's golden
// hour, the pilot and his wingman — ordered to engage, its missiles taken off: the gun alone —; filmed frame by frame, its sound taped:
//   1. the merge: the bandits from the cockpit, head-on; one passing, a long lens; the wingman breaking into them, chased;
//   — the turning fight played unfilmed a while —
//   2. the wingman and its bandit framed together (`poi` about `wing:<k>` at `cbt:<id>`), then the bandit chased in its turn;
//   3. guns: the moment a bandit flies straight, the F-35 set 450 m on its six (a cut in place) — the HUD's gun sight on it, a burst
//      (`gunTrigger`), the tracers, the hit; the wreck from beside it;
//   4. the wingman's own guns on the other, chased behind it, to the kill if it comes (a minute of fight played unfilmed at most).
// Done when: PROMO frames captured; our burst brings a bandit down on film; nothing lost or paused, no data given up, the sound as long as
// the film. Duration: ~10 min (kerr-mini).

const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("dogfight");
mkdirSync(DIR, { recursive: true });
const FPS = 24;

describe.skipIf(!E2E)("the dogfight clip — the merge, the turning fight, guns", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the merge, the wingman's fight, our guns kill, the wingman's guns", async () => {
    await app.scenario(`Vidéo promo · PV4-1b · dogfight au canon au large de Toulon, ${promoLabel(R)}`);
    app.steps([
      "la rencontre approche",
      "1 · la rencontre",
      "2 · le combat tournoyant",
      "3 · canon",
      "4 · le canon de l'ailier",
      "le son et le bilan",
    ]);

    await app.step("la rencontre approche");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", f35Variant: "A", flightMode: "plane", traffic: false, damage: true, weather: "fair", wind: 2, wingmen: 1, earthClouds: 0, sound: true, f35Vapour: true, f35AutoProtect: false, f35AiSkill: "easy", f35EnemyMissiles: false, f35Invulnerable: true, f35InfiniteAmmo: true }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await app.js(`(() => { __bh.game.setDate("2026-07-10T18:05:00Z"); __bh.game.fight("dogfight"); return 1; })()`);
    await app.waitFor(
      `__bh.camera.combat?.status === "run" && __bh.camera.combat.world.targets.filter((q) => q.kind === "fighter").length === 2`,
      30_000,
    );
    await app.waitFor(`(__bh.camera.wing?.list.filter((w) => w.alive).length ?? 0) === 1`, 30_000);
    // (the wingman's subject by its slot — numbered from 2, the leader's 1: `wing:1` named no one, run 6 filmed the leader instead)
    const WING = `wing:${await app.js<number>(`__bh.camera.wing.list.find((w) => w.alive).k`)}`;
    // (the wingman ordered to engage, its missiles taken off — the gun alone; the pilot on his holds, the gun chosen)
    await app.js(`(() => { const c = __bh.camera, g = c.geoNow(); c.gearDown = false; c.apSet({ ap: true, athr: true, alt: Math.round(g.alt), hdg: g.track, spd: 240 });
      for (const w of c.wing.list) { w.aim120 = 0; w.aim9x = 0; } c.flightOrder("engage"); return 1; })()`);
    // (played unfilmed to 6 km from the first bandit — some 35 s of closing)
    const close = await app.js<number>(`(() => { const C = __bh.camera.combat, W = C.world; let k = 0;
      const d = () => Math.min(...W.targets.filter((q) => q.alive && q.kind === "fighter").map((q) => Math.hypot(q.p[0] - C.last.p[0], q.p[1] - C.last.p[1], q.p[2] - C.last.p[2])));
      for (; k < 60 * ${FPS} && d() > 6000; k++) __bh.step(1 / ${FPS}); return k / ${FPS}; })()`);
    await app.js(`(() => { __bh.freeze(true); return 1; })()`);
    await app.settled(60_000);
    await app.stepDone(`la rencontre à 6 km après ${close.toFixed(0)} s`);

    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ ...R });
    const marks: { t: number; what: string }[] = [];
    let at = 0;
    let film = 0;
    const cut = async (what: string, s: Shot) => {
      marks.push({ t: film, what });
      at = film;
      console.log(`  ✂ ${film.toFixed(2)} s · ${what}`);
      await D.play(s);
    };
    const mark = (what: string) => {
      marks.push({ t: film, what });
      console.log(`  ● ${film.toFixed(2)} s · ${what}`);
    };
    const checks: { t: number; lost: string | null; animate: boolean }[] = [];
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
          const c = await app.js<{ lost: string | null; animate: boolean; alive: number; rounds: number; alt: number | null }>(
            `(() => { const W = __bh.camera.combat.world; return { lost: document.querySelector(".craft-lost")?.textContent ?? null, animate: !!__bh.settings.animate,
              alive: W.targets.filter((q) => q.alive && q.kind === "fighter").length, rounds: W.rounds.filter((r) => r.owner === "blue").length, alt: __bh.camera.geoNow()?.alt ?? null }; })()`,
          );
          checks.push({ t: film, lost: c.lost, animate: c.animate });
          console.log(
            `  t ${film.toFixed(0)} s · ${c.alt?.toFixed(0)} m · bandits ${c.alive} · blue rounds ${c.rounds}${c.lost ? ` · LOST: ${c.lost}` : ""}`,
          );
        }
      }
    };
    /** the fighters alive: their ids */
    const bandits = () =>
      app.js<number[]>(`__bh.camera.combat.world.targets.filter((q) => q.alive && q.kind === "fighter").map((q) => q.id)`);

    // ── 1 · the merge
    await app.step("1 · la rencontre");
    const [b1] = await bandits();
    await cut("the bandits from the cockpit, head-on", {
      kind: "look",
      target: `cbt:${b1}`,
      fov: 16,
      from: 40,
      hold: 99,
      label: "the bandits head-on, from the cockpit",
    });
    await rollWhile(3, async () => true);
    await cut("a bandit passing, a long lens", {
      kind: "flyby",
      about: `cbt:${b1}`,
      lead: 2.2,
      side: 45,
      up: 8,
      frame: 0.4,
      shake: 0.15,
      preroll: 0,
      hold: 99,
      label: "the merge: a bandit passing",
    });
    await rollWhile(3.2, async () => true);
    await cut("the wingman breaking into them, chased", {
      kind: "chase",
      about: WING,
      back: 20,
      up: 3,
      bank: 0.9,
      lag: 0.25,
      ahead: 80,
      fov: 64,
      shake: 0.6,
      preroll: 0,
      hold: 99,
      label: "the wingman's break into the fight",
    });
    await rollWhile(4, async () => true);
    await app.stepDone(`${film.toFixed(1)} s filmées`);

    // ── 2 · the turning fight
    await app.step("2 · le combat tournoyant");
    await app.js(`(() => { for (let k = 0; k < 12 * ${FPS}; k++) __bh.step(1 / ${FPS}); return 1; })()`);
    const near = await app.js<number | null>(`(() => { const c = __bh.camera, W = c.combat.world, w = c.wing.list.find((x) => x.alive);
      const s = __bh.film.subject("wing:" + w.k); if (!s) return null; let best = null, bd = 1e9;
      for (const q of W.targets.filter((x) => x.alive && x.kind === "fighter")) { const b = __bh.film.subject("cbt:" + q.id); if (!b) continue;
        const d = Math.hypot(...b.p.map((x, i) => x - s.p[i])); if (d < bd) { bd = d; best = q.id; } } return best; })()`);
    if (near !== null) {
      await cut("the wingman and its bandit framed together", {
        kind: "poi",
        about: WING,
        at: `cbt:${near}`,
        yaw: [8, -8],
        pitch: [6, 3],
        dist: [70, 55],
        aim: 0.45,
        fovMin: 24,
        fovMax: 70,
        hold: 99,
        label: "the wingman on its bandit",
      });
      await rollWhile(5, async () => true);
      await cut("the bandit in its turn, chased", {
        kind: "chase",
        about: `cbt:${near}`,
        back: 22,
        up: 4,
        bank: 0.9,
        lag: 0.3,
        ahead: 60,
        fov: 62,
        shake: 0.6,
        preroll: 0,
        hold: 99,
        label: "a bandit turning hard",
      });
      await rollWhile(4, async () => true);
    }
    await app.stepDone(`${film.toFixed(1)} s filmées · bandit ${near ?? "—"}`);

    // ── 3 · guns
    await app.step("3 · canon");
    // (played unfilmed until a bandit flies straight and level — under 0.05 rad/s of turn, under 15 m/s of climb, a second running — at
    // most 40 s; then the F-35 set 300 m on its six, its heading and speed — and under it by its angle of attack: the rounds leave along
    // the nose, cocked up ~4° over the path (run 1, set level 450 m behind: 139 rounds ~30 m over the bandit, no hit) — the nose's line
    // through the bandit measured after the jet has settled, twice)
    const straight = await app.js<{
      id: number | null;
      s: number;
    }>(`(() => { const W = __bh.camera.combat.world; const prev = new Map(); let run = new Map();
      for (let k = 0; k < 40 * ${FPS}; k++) { __bh.step(1 / ${FPS});
        for (const q of W.targets.filter((x) => x.alive && x.kind === "fighter")) {
          const p = prev.get(q.id); prev.set(q.id, [...q.v]); if (!p) continue;
          const a = Math.hypot(...q.v), b = Math.hypot(...p), c = (q.v[0] * p[0] + q.v[1] * p[1] + q.v[2] * p[2]) / (a * b || 1);
          const ok = Math.acos(Math.min(1, c)) * ${FPS} < 0.05 && Math.abs(q.v[2]) < 15 && q.p[2] > 1200;
          run.set(q.id, ok ? (run.get(q.id) ?? 0) + 1 : 0); if (run.get(q.id) >= ${FPS}) return { id: q.id, s: k / ${FPS} }; } }
      return { id: null, s: 40 }; })()`);
    console.log(`  a bandit straight: ${JSON.stringify(straight)}`);
    expect(straight.id).not.toBeNull();
    const victim = straight.id!;
    const aimed = await app.js<{
      dz: number;
      err: number;
      d: number;
    }>(`(() => { const c = __bh.camera, C = c.combat, W = C.world, A = C.def.anchor, q = W.targets.find((x) => x.id === ${victim});
      const D = Math.PI / 180, Re = 6371008.8, R = 300;
      // (run 2, the height corrected from the line of sight: 1.5° off still; run 3, corrected four times over 7.5 s: 15° off — the bandit
      // turning meanwhile. Now the jet's own nose against its own velocity, read once it has settled — a property of its flight, not of
      // the bandit's —, then the jet set at once so that its nose's line runs through the bandit)
      const sh = [0, 0, 0]; let err = 0, d = R;
      const place = (steps) => { const sp = Math.hypot(...q.v) || 1, f = q.v.map((x) => x / sp);
        const e = q.p[0] - f[0] * R + sh[0], n = q.p[1] - f[1] * R + sh[1], z = q.p[2] - f[2] * R + sh[2];
        const hdg = (Math.atan2(f[0], f[1]) / D + 360) % 360, agl = z - W.groundZ(e, n);
        __bh.game.flyAt(A.lat + n / (D * Re), A.lon + e / (D * Re * Math.cos(A.lat * D)), agl, hdg, Math.hypot(q.v[0], q.v[1]));
        for (let i = 0; i < 2; i++) __bh.step(1 / ${FPS});
        c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: hdg * D, spd: Math.hypot(q.v[0], q.v[1]) });
        for (let i = 0; i < steps; i++) __bh.step(1 / ${FPS}); };
      const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
      // (the bandit held straight and level while the jet is set and settles behind it — three seconds unfilmed — and until the
      // trigger, as a tanker holds its course (ai.straight, a course flown: its brain off, so taken as one of ours meanwhile); its
      // brain given back at the trigger. Run 6, the jet settled 3 frames only: 3.6° off, then the bandit broke — 29° off at the
      // trigger; run 7, its brain given back at the cut: placed 1.65° off, broken away 0.25 s later (a novice decides at once with a
      // fighter on its six) — 40° off at the trigger. The jet's place corrected twice: by its nose against its path, then by the
      // nose line's miss at the bandit's range)
      const A0 = q.ai; q.friendly = true; A0.mode = "course"; A0.straight = true;
      place(24);
      const P0 = C.last, fn = unit(P0.fwd), vn = unit(P0.v);
      for (let j = 0; j < 3; j++) sh[j] = -R * (fn[j] - vn[j]);
      place(24);
      { const P1 = C.last, d1 = Math.hypot(...q.p.map((x, k) => x - P1.p[k])), f1 = unit(P1.fwd);
        for (let j = 0; j < 3; j++) sh[j] += q.p[j] - (P1.p[j] + f1[j] * d1); }
      place(24);
      const P = C.last, r = q.p.map((x, k) => x - P.p[k]); d = Math.hypot(...r);
      err = Math.hypot(...unit(r).map((x, k) => x - unit(P.fwd)[k]));
      return { dz: sh[2], err: err / D, d }; })()`);
    console.log(
      `  on its six: ${aimed.d.toFixed(0)} m, ${aimed.dz.toFixed(1)} m over its path, the nose ${aimed.err.toFixed(2)}° off its line`,
    );
    await cut("guns: on its six, the HUD's gun sight", {
      kind: "cockpit",
      yaw: 0,
      pitch: [-2, -1],
      fov: [50, 44],
      hold: 99,
      label: "guns: the gun sight on the bandit",
    });
    let fireAt = -1;
    let gunKillAt = -1;
    // (the gun sight flown onto the bandit as a pilot does, the loop closed: every quarter of a second the nose's error to the bandit —
    // above or below, left or right — taken off the autopilot's height and heading holds; the trigger once under 1° (or after 4 s), held
    // 3 s. Run 5, set once from the settled jet's nose: 5° off 3 frames after the placing — the jet not settled yet)
    const AIM = `(() => { const c = __bh.camera, C = c.combat, q = C.world.targets.find((x) => x.id === ${victim}), P = C.last; if (!q || !P) return null;
      const r = q.p.map((x, k) => x - P.p[k]), d = Math.hypot(...r), fl = Math.hypot(...P.fwd);
      const ev = Math.asin(r[2] / d) - Math.asin(P.fwd[2] / fl);
      let eh = Math.atan2(r[0], r[1]) - Math.atan2(P.fwd[0], P.fwd[1]); eh = Math.atan2(Math.sin(eh), Math.cos(eh));
      return { ev, eh, d }; })()`;
    let worst = 0;
    await rollWhile(9, async () => {
      if (Math.round((film - at) * D.fps) % 3 === 0) {
        const e = await app.js<{ ev: number; eh: number; d: number } | null>(AIM);
        if (e) {
          const deg = (Math.hypot(e.ev, e.eh) * 180) / Math.PI;
          if (fireAt >= 0) worst = Math.max(worst, deg);
          await app.js(`(() => { const c = __bh.camera, g = c.geoNow();
            c.apSet({ alt: g.alt + ${e.d * Math.tan(e.ev) * 0.8}, hdg: g.track + ${e.eh * 0.8} }); return 1; })()`);
          if (fireAt < 0 && film - at > 0.2 && (deg < 1 || film - at > 1.5)) {
            fireAt = film;
            // (the bandit's brain given back with the trigger — its first manoeuvre an extension, unloaded, decided now: held a novice's
            // decision period, 1.2 s, before it sees the gun on its six and breaks)
            await app.js(`(() => { const W = __bh.camera.combat.world, q = W.targets.find((x) => x.id === ${victim}); const A0 = q.ai;
              q.friendly = false; A0.straight = undefined; A0.mode = "engage"; q.jet = undefined;
              // (its flight model made again from where it is — a tenth of a millisecond stepped: its brain's state is made with it —,
              // then that state set)
              __bh.step(1e-4);
              q.bfm = { move: "extend", since: W.t, decidedAt: W.t, side: 1, reversedAt: -Infinity, seen: { extend: 1 }, decoyAt: -Infinity };
              __bh.camera.gunTrigger = true; return 1; })()`);
            mark(`guns: the trigger, ${deg.toFixed(2)}° off at ${e.d.toFixed(0)} m`);
          }
        }
      }
      const alive = await app.js<boolean>(`__bh.camera.combat.world.targets.some((x) => x.id === ${victim} && x.alive)`);
      if (!alive && gunKillAt < 0) {
        gunKillAt = film;
        mark("the bandit down by our gun");
      }
      if (gunKillAt >= 0 && film - gunKillAt > 0.5) {
        await app.js(`(() => { __bh.camera.gunTrigger = false; return 1; })()`);
        return false;
      }
      if (fireAt >= 0 && film - fireAt > 3) {
        await app.js(`(() => { __bh.camera.gunTrigger = false; return 1; })()`);
        return false;
      }
      return true;
    });
    await app.js(`(() => { __bh.camera.gunTrigger = false; return 1; })()`);
    console.log(`  the burst: the sight at most ${worst.toFixed(2)}° off while firing`);
    if (gunKillAt >= 0) {
      await cut("the wreck, from beside it", {
        kind: "track",
        about: `cbt:${victim}`,
        side: -60,
        up: 12,
        along: [-35, -20],
        frame: 0.32,
        lag: 0.3,
        shake: 0.2,
        preroll: 0,
        hold: 99,
        label: "the wreck falling — from beside its path",
      });
      await rollWhile(4, async () => true);
    }
    expect(gunKillAt).toBeGreaterThan(0);
    await app.stepDone(`abattu au canon à ${gunKillAt.toFixed(1)} s (rafale à ${fireAt.toFixed(1)} s)`);

    // ── 4 · the wingman's guns
    await app.step("4 · le canon de l'ailier");
    const others = await bandits();
    let wingKillAt = -1;
    if (others.length) {
      const o = others[0]!;
      // (played unfilmed until the wingman fires — its blue rounds in the air, ours off — at most 60 s)
      const w0 = await app.js<number>(`(() => { const W = __bh.camera.combat.world; let k = 0;
        for (; k < 60 * ${FPS} && !W.rounds.some((r) => r.owner === "blue") && W.targets.some((x) => x.id === ${o} && x.alive); k++) __bh.step(1 / ${FPS}); return k / ${FPS}; })()`);
      console.log(`  the wingman's guns after ${w0.toFixed(1)} s unfilmed`);
      // (filmed only if it fired, alive: run 8, no round in 60 s — the shot about it a dark sea and a beige plane, nowhere near a
      // fight —; the clip ends on our kill's wreck instead)
      const fired = await app.js<boolean>(
        `__bh.camera.combat.world.rounds.some((r) => r.owner === "blue") && __bh.camera.wing.list.some((w) => w.alive)`,
      );
      if (!fired) console.log("  the wingman did not fire: the clip ends on the wreck");
      if (fired) {
        await cut("the wingman's guns, chased behind it", {
          kind: "chase",
          about: WING,
          back: 16,
          up: 2.5,
          side: 3,
          bank: 0.85,
          lag: 0.2,
          ahead: 300,
          fov: 52,
          shake: 0.6,
          preroll: 0,
          hold: 99,
          label: "the wingman's guns on the other bandit",
        });
        await rollWhile(6, async () => {
          const alive = await app.js<boolean>(`__bh.camera.combat.world.targets.some((x) => x.id === ${o} && x.alive)`);
          if (!alive && wingKillAt < 0) {
            wingKillAt = film;
            mark("the second bandit down by the wingman");
            await cut("its wreck", {
              kind: "orbit",
              about: `cbt:${o}`,
              yaw: [150, 200],
              pitch: [10, 6],
              dist: [90, 70],
              fov: 50,
              preroll: 0,
              hold: 99,
              label: "the second wreck",
            });
          }
          return wingKillAt < 0 || film - wingKillAt < 3;
        });
      }
    }
    await app.stepDone(
      wingKillAt >= 0
        ? `second bandit abattu par l'ailier à ${wingKillAt.toFixed(1)} s`
        : "l'ailier n'abat rien dans le plan (ou ne tire pas : plan omis)",
    );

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
