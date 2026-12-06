import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type Shot } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender } from "../../tests/e2e/lib/promo-settings";

// The mission editor's clip (docs/PLAN-VIDEOS-PROMO.md PV4-8b — Sam, 2 Dec 2026: « aussi, des missions en vidéo (ya des missions et un
// éditeur de missions) »): the editor on screen (PLAN-GUERRE-AAA W11 — the interface filmed, `D.ui(true)`) with the template « Frappe sur
// la route Napoléon » (`war-convoi`: a column climbing the Route Napoléon, its anti-aircraft gun, a SA-6), then the mission simulated by its
// « Simuler » button (W11c — a real click: the F-35 on the war autopilot, its wingman engaged), filmed frame by frame, its sound taped:
//   1. the editor's map: the units, the road, the start;
//   2. its preview played (the slider moved frame by frame: every unit where it is at T+0 … T+10 min);
//   3. its objectives' tab; « Simuler » clicked;
//   4. the interface hidden: the jet flown by the war autopilot, chased (the spectator's own cuts left off — the film's are ours);
//   5. the time to its first release played unfilmed (`__bh.step`); the bomb's own view down to the column, the burst about it;
//   6. the rest of the run played unfilmed up to its end (or 4 min), the debrief on screen.
// The scene's data not waited for (a test's film — PROMO_WAIT=1 or PROMO_FULL=1 waits).
//
// Done when: PROMO frames captured; the editor shown, its preview moved, « Simuler » clicked and the war autopilot on; a bomb of its
// released and a unit of the column destroyed on film; nothing lost or paused, no data given up, the sound as long as the film.
// Duration: ~10 min (kerr-mini).

const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("editor");
mkdirSync(DIR, { recursive: true });
const FPS = 24;
const E = `__bh.flight.missions.editor`;

describe.skipIf(!E2E)("the mission editor's clip — a mission laid out, previewed, simulated", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, lang: "fr", hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  /** the flight and the fight played unfilmed, a 24th of a second at a time, until `until` (page JS, true: stop) or `maxS` — by chunks of
   *  10 s, the page's loop let run between (the mission's start, the spectator's switch are its) */
  const skip = async (until: string, maxS: number) => {
    let s = 0;
    while (s < maxS) {
      const r = await app.js<{ k: number; done: boolean }>(`(() => { const stop = () => (${until}); let k = 0;
        for (; k < ${10 * FPS} && !stop(); k++) __bh.step(1 / ${FPS}); return { k, done: stop() }; })()`);
      s += r.k / FPS;
      if (r.done) return { s, done: true };
      await app.progress("joué sans filmer", `${s.toFixed(0)} s / ${maxS} s`);
      await Bun.sleep(50);
    }
    return { s, done: false };
  };
  /** the last bomb's time to the ground [s], or -1: none falling */
  const BOMB_TTI = `(() => { const W = __bh.camera.combat?.world, b = W?.bombs.filter((x) => x.alive).at(-1); if (!b) return -1;
    return (b.p[2] - W.groundZ(b.p[0], b.p[1])) / Math.max(-b.v[2], 1); })()`;

  test("the editor, its preview, « Simuler », the war autopilot's strike — on film", async () => {
    await app.scenario(
      `Vidéo promo · PV4-8b · l'éditeur de missions filmé, ${promoLabel(R)} · carte → aperçu → objectifs → Simuler → frappe`,
    );
    app.steps(["l'éditeur ouvert", "1 · la carte et l'aperçu", "2 · Simuler", "3 · la frappe", "4 · le bilan", "le son"]);

    await app.step("l'éditeur ouvert");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, earthClouds: 0, sound: true, f35AutoProtect: false, f35Invulnerable: true, f35InfiniteAmmo: true, f35AiSkill: "easy", f35EnemyMissiles: false }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    // (the template at a summer's late afternoon — its own 11 h otherwise)
    const units = await app.js<number>(`(() => { const s = __bh.flight.missions.spec("war-convoi"); s.time = { ...s.time, localHour: 17 };
      ${E}.open(); ${E}.load(s); return s.units.length; })()`);
    await app.waitFor(
      `!!document.querySelector('[data-testid="me-simulate"]') && !!document.querySelector('[data-testid="me-preview"]')`,
      10_000,
    );
    // (the map on the mission's ground — the start, the road, the SA-6 —, once the editor's own first move is done: runs 1–2 showed
    // central Africa, the editor's opening move going to the craft's place after the load's — fixed in missioneditor.ts)
    await app.waitFor(`!${E}.map.fly`, 5000);
    await app.js(`(() => { ${E}.map.flyTo(43.72, 6.4, 10.3, 1); return 1; })()`);
    await app.waitFor(`!${E}.map.fly && Math.abs(${E}.map.zoom - 10.3) < 0.01`, 5000);
    await app.stepDone(`« Frappe sur la route Napoléon » chargée · ${units} unités`);

    await app.step("1 · la carte et l'aperçu");
    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ ...R });
    const marks: { t: number; what: string }[] = [];
    const checks: { t: number; lost: string | null; animate: boolean }[] = [];
    let film = 0;
    const cut = async (what: string, s: Shot) => {
      marks.push({ t: film, what });
      console.log(`  ✂ ${film.toFixed(2)} s · ${what}`);
      await D.play(s);
    };
    const mark = (what: string) => {
      marks.push({ t: film, what });
      console.log(`  ● ${film.toFixed(2)} s · ${what}`);
    };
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
          const c = await app.js<{ lost: string | null; animate: boolean; alt: number | null }>(
            `(() => { const g = __bh.camera.geoNow(); return { lost: document.querySelector(".craft-lost")?.textContent ?? null, animate: !!__bh.settings.animate, alt: g?.alt ?? null }; })()`,
          );
          checks.push({ t: film, ...c });
          console.log(`  t ${film.toFixed(0)} s · ${c.alt?.toFixed(0)} m${c.lost ? ` · LOST: ${c.lost}` : ""}`);
        }
      }
    };
    await cut("the editor's map", { kind: "chase", back: 30, up: 5, hold: 99, label: "behind the editor" });
    await D.ui(true);
    await rollWhile(3, async () => true);
    // (its preview: the slider moved each frame — T+0 to T+10 min over 6 s —, as the page's own ▶ does at ×30 on its wall clock)
    mark("the preview played");
    const p0 = film;
    await rollWhile(6, async (t) => {
      const T = Math.min(600, Math.round(((t - p0) / 6) * 600));
      await app.js(`(() => { const sl = document.querySelector('[data-testid="me-preview"]'); if (!sl) return 0;
        sl.value = "${T}"; sl.dispatchEvent(new Event("input")); return 1; })()`);
      return true;
    });
    const previewT = await app.js<number | null>(`${E}.previewT`);
    console.log(`  the preview at T+${previewT} s`);
    await app.click(`[data-testid="me-tab-objectives"]`);
    mark("the objectives");
    await rollWhile(2.5, async () => true);
    await app.stepDone(`aperçu jusqu'à T+${previewT} s · objectifs`);

    await app.step("2 · Simuler");
    await app.click(`[data-testid="me-simulate"]`);
    mark("« Simuler »");
    await rollWhile(0.75, async () => true);
    // (the mission started, its spectator on — the page's loop sets it; the sim stepped meanwhile, unfilmed — then the spectator's own
    // cuts and its ×4 off: the film's cuts are ours, a frame a 24th of a second)
    const on = await skip(`__bh.camera.warAuto?.on === true`, 60);
    expect(on.done).toBe(true);
    await app.js(`(() => { const c = __bh.camera; c.warAuto.spectate = false; __bh.settings.timeSpeed = 1; __bh.spectate(false);
      __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.freeze(true); return 1; })()`);
    await D.ui(false);
    await cut("the war autopilot flies it", {
      kind: "chase",
      back: 26,
      up: 4,
      side: -5,
      bank: 0.4,
      lag: 0.2,
      ahead: 200,
      fov: 60,
      shake: 0.4,
      preroll: 0,
      hold: 99,
      label: "the jet on its own, chased",
    });
    await rollWhile(3.5, async () => true);
    // (its wingman by its slot — the wingmen are numbered from 2, the leader's 1: `wing:1` named no one, run 3 filmed the leader)
    const wk = await app.js<number | null>(`__bh.camera.wing?.list.find((w) => w.alive)?.k ?? null`);
    expect(wk).not.toBeNull();
    await cut("its wingman", {
      kind: "poi",
      about: `wing:${wk}`,
      at: "self",
      yaw: [10, -6],
      pitch: [5, 3],
      dist: [60, 50],
      aim: 0.45,
      fovMin: 24,
      fovMax: 70,
      hold: 99,
      label: "the wingman, the leader beyond",
    });
    await rollWhile(3, async () => true);
    const task = await app.js<string>(`__bh.camera.warAuto?.task ?? ""`);
    await app.stepDone(`pilote automatique de guerre : ${task}`);

    await app.step("3 · la frappe");
    // (a guided bomb's fall steepens at its end: its time to the ground read from its sink rate overstates it — run 1's « 4 s » hit 0.9 s
    // later)
    const sk = await skip(`${BOMB_TTI} > 0 && ${BOMB_TTI} < 12`, 240);
    console.log(`  to the release's last seconds, unfilmed: ${sk.s.toFixed(1)} s (${sk.done ? "a bomb falling" : "none"})`);
    expect(sk.done).toBe(true);
    // (this bomb followed by its id — a wingman's may fall too —; each frame the ground unit nearest it: the orbit's subject after the
    // burst — run 1 took the one nearest its aim point at the release, the orbit looked at another, the burst unseen)
    const bomb = await app.js<number>(`__bh.camera.combat.world.bombs.filter((x) => x.alive).at(-1).id`);
    const BOMB = `(() => { const W = __bh.camera.combat.world, b = W.bombs.find((x) => x.id === ${bomb}); if (!b) return null;
      let best = -1, bd = 1e12; for (const q of W.targets) { if (q.kind === "fighter") continue;
        const d = Math.hypot(q.p[0] - b.p[0], q.p[1] - b.p[1]); if (d < bd) { bd = d; best = q.id; } }
      return { alive: b.alive, near: best, d: bd }; })()`;
    let victim = -1;
    await cut("the bomb's view", {
      kind: "chase",
      about: `bmb:${bomb}`,
      back: 9,
      up: 1.6,
      lag: 0.1,
      ahead: 300,
      fov: 58,
      preroll: 0,
      hold: 99,
      label: "the GBU-31, down to the column",
    });
    let hitAt = -1;
    await rollWhile(14, async (t) => {
      const b = await app.js<{ alive: boolean; near: number; d: number } | null>(BOMB);
      if (b?.alive) victim = b.near;
      if (!b?.alive && hitAt < 0) {
        hitAt = t;
        console.log(`  the burst by unit ${victim}`);
        await cut("the burst, about it", {
          kind: "orbit",
          about: `cbt:${victim}`,
          yaw: [60, 95],
          pitch: [18, 24],
          dist: [130, 160],
          fov: 52,
          preroll: 0,
          hold: 99,
          label: "the column's burst",
        });
      }
      return hitAt < 0 || t - hitAt < 4;
    });
    const killed = await app.js<number>(`__bh.camera.combat.world.targets.filter((q) => q.kind !== "fighter" && !q.alive).length`);
    console.log(`  the column: ${killed} destroyed`);
    expect(hitAt).toBeGreaterThan(0);
    expect(killed).toBeGreaterThan(0);
    await app.stepDone(`impact à ${hitAt.toFixed(1)} s · ${killed} détruit(s)`);

    await app.step("4 · le bilan");
    const end = await skip(`(__bh.camera.mission?.run.status ?? "ended") !== "flying"`, 240);
    const last = await app.js<{ status: string; why: string } | null>(
      `(() => { const L = __bh.flight.missions.last(); return L ? { status: L.status, why: L.why ?? "" } : null; })()`,
    );
    console.log(`  the rest unfilmed: ${end.s.toFixed(0)} s · ${end.done ? `ended: ${JSON.stringify(last)}` : "still flying"}`);
    await cut("the end", { kind: "chase", back: 30, up: 6, fov: 60, preroll: 0, hold: 99, label: "the debrief" });
    if (end.done) await D.ui(true);
    await rollWhile(4, async () => true);
    await app.stepDone(end.done ? `mission ${last?.status} · ${last?.why}` : "encore en vol (4 min jouées)");

    await app.step("le son");
    writeFileSync(join(DIR, "marks.json"), `${JSON.stringify(marks, null, 1)}\n`);
    const out = await D.stop();
    const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
    // (PV6: the render settings asked held the whole film — none drifted)
    expect(cuts.render.drift).toEqual([]);
    console.log(`  cuts.json: frames ${cuts.frames}, a frame ${JSON.stringify(cuts.renderMs)} ms, sound ${JSON.stringify(cuts.audio)}`);
    expect(previewT).toBeGreaterThan(300);
    expect(cuts.audio?.frames).toBe(cuts.frames);
    expect(cuts.audio.rmsDb).toBeGreaterThan(-45);
    expect(cuts.audio.peakDb).toBeLessThan(0.1);
    for (const c of checks) {
      expect(c.lost).toBeNull();
      expect(c.animate).toBe(true);
    }
    expect(cuts.dataWaits.filter((w: { gaveUp: boolean }) => w.gaveUp)).toEqual([]);
    expect(out).toBeTruthy();
    await app.stepDone(`${out} · ${(cuts.frames / cuts.fps).toFixed(1)} s · ${cuts.renderMs.median} ms une image`);
  }, 2_400_000);
});
