import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type Shot } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender } from "../../tests/e2e/lib/promo-settings";

// The combat clip (docs/PLAN-VIDEOS-PROMO.md PV4-1 — Sam, 2 Dec 2026: « des super mouvements caméra cinématiques, qui mettent en scène la
// vitesse, […] les vues cockpit, les instruments cockpit, les missiles (vue missiles), les explosions, […] les dogfights »): an F-35 off
// Toulon at a July evening's golden hour, a bandit (a fighter flown by the combat AI) coming head-on from 16 km, a mission's (flown at
// once, not simulated: the film's clock alone); the F-35 on its holds, the pilot's shot. Sam (2 Dec 2026, after run 3): « assure-toi
// que le tir est quand le HUD le dit (rouge) et qu'on voit l'explosion de l'ennemi » — no war autopilot (it fired at once, whatever the
// range: an AIM-120 at 30 km on run 2's first frame): the bandit locked, the AIM-9X selected, fired by the trigger 1.25 s after the
// HUD's SHOOT cue turned red (its zone: ~11 km head-on), the cue still on. Filmed frame by frame, its sound taped:
//   1. a tracking shot beside the F-35, sliding from its tail to its nose, the coast beyond;
//   2. the cockpit, on the HUD: the lock, the zone's circle dashed amber, then red, SHOOT — the trigger, the missile off the rail;
//   — the cuts after it on the fight's events, not on a clock —
//   3. the missile's view, three-quarters from behind, its smoke, the sea below; its last 2 s straight behind it on its velocity's
//      axis, the bandit ahead growing to the hit;
//   4. a camera riding beside the wreck, its lens on it: the fireball left behind, the wreck burning, its black smoke, falling;
//   5. an orbit about the F-35 flying on.
//
// Each second: the F-35's place, the lock, the HUD's SHOOT cue, the bandit alive, the missile's distance to it, the shot filmed, the
// smoke handed to the renderer (its segments, white and black) and the wreck's trails kept.
// Done when: PROMO_S × 24 frames captured (else 34 s), the shot fired with the HUD's cue on (red), filmed from behind, its burst and the
// wreck filmed, the bandit down; the game neither paused nor the craft lost; no data given up; the sound as long as the film.
// Duration: ~8 min (kerr-mini).

const SECONDS = Number(process.env.PROMO_S ?? 34);
const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("combat");
mkdirSync(DIR, { recursive: true });
/** the F-35's start: south of Toulon over the sea, heading east-north-east along the coast, the evening sun behind it */
const AT = { lat: 43.0, lon: 5.92, alt: 2500, hdg: 70, speed: 240 };
/** the bandit: 16 km ahead on the F-35's heading, head-on — the AIM-9X's zone (~11 km, closing) reached some 10 s in */
const BANDIT_KM = Number(process.env.PROMO_BANDIT_KM ?? 16);
/** (3 Dec 2026) the missile's smoke's head against its body, each frame of its view, logged (🔎) and written to `trail-probe.json` */
const TRAIL_PROBE = process.env.PROMO_TRAIL_PROBE === "1";
/** the bandit locked and the AIM-9X selected at this time of the film [s], just before the cockpit's shot */
const LOCK_S = 6.5;
/** the trigger pulled this long after the HUD's SHOOT cue turned red [s] — the cue seen on the film first */
const CUE_HOLD_S = 1.25;
const toward = (km: number) => ({
  lat: AT.lat + (km * 1000 * Math.cos((AT.hdg * Math.PI) / 180)) / 111_320,
  lon: AT.lon + (km * 1000 * Math.sin((AT.hdg * Math.PI) / 180)) / (111_320 * Math.cos((AT.lat * Math.PI) / 180)),
});
const MISSION = {
  v: 1,
  id: "promo-combat",
  title: "promo-combat",
  brief: "",
  start: { ...AT, variant: "A", loadout: "aa" },
  time: { utc: "2026-07-10T18:35:00Z" },
  weather: { preset: "fair", wind: 1 },
  units: [{ id: "bandit", kind: "fighter", name: "BANDIT", at: { ...toward(BANDIT_KM), alt: AT.alt }, hdg: AT.hdg + 180, speed: 220 }],
  // (a second objective far off after the kill: the mission flies on — no debrief over the film's end)
  objectives: [
    { id: "kill", kind: "destroy", units: ["bandit"], text: "Abattre le bandit" },
    { id: "home", kind: "reach", at: { lat: 44.2, lon: 7.5, radius: 3000 }, after: "kill", text: "Rentrer" },
  ],
  triggers: [],
  limit: 1800,
};

describe.skipIf(!E2E)("the combat clip — an F-35's missile on a bandit off Toulon", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(`${SECONDS} s of combat: the hunt, the missile's view, the burst`, async () => {
    await app.scenario(`Vidéo promo · PV4-1 · combat F-35 au large de Toulon, ${SECONDS} s en ${promoLabel(R)}`);
    app.steps(["la mission", "le film image par image", "le son", "le bilan"]);

    await app.step("la mission");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, weather: "fair", wind: 1, wingmen: 0, earthClouds: 0, sound: true, f35Vapour: true, damage: true, f35AiSkill: "normal", f35EnemyMissiles: false, f35Invulnerable: true }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    // (flown at once — the editor's « Fly it » goes through the briefing, which waits for a click)
    console.log(`  ${await app.js<string>(`__bh.flight.missions.fly(${JSON.stringify(MISSION)})`)}`);
    await app.waitFor(`__bh.camera.mission?.run?.status === "flying" && __bh.camera.combat?.status === "run"`, 60_000);
    // (frozen while the scene loads; the holds set — head-on to the bandit)
    await app.js(`(() => { for (let i = 0; i < 6; i++) __bh.step(1 / 30); __bh.freeze(true); return 1; })()`);
    await app.settled(60_000);
    const said = await app.js<string>(
      `__bh.camera.apSet({ ap: true, athr: true, alt: ${AT.alt}, hdg: ${(AT.hdg * Math.PI) / 180}, spd: ${AT.speed} })`,
    );
    console.log(`  holds: ${said}`);
    await app.stepDone(`${AT.lat}, ${AT.lon} · ${AT.alt} m · bandit à ${BANDIT_KM} km · ${said}`);

    await app.step("le film image par image");
    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ ...R });
    await D.program([
      {
        kind: "track",
        side: [-34, -24],
        up: [5, 2],
        along: [-36, 12],
        fov: 38,
        shake: 0.2,
        hold: 7,
        label: "the F-35 at dusk, tracked from its tail to its nose",
      },
      { kind: "cockpit", yaw: 0, pitch: -2, fov: 50, hold: 99, label: "the cockpit, on the HUD: the lock, the zone, SHOOT" },
    ]);
    const LOCK = `(() => { const c = __bh.camera; for (let k = 0; k < 4 && c.combat.weapon !== "aim9x"; k++) c.combatTrigger("weapon"); return c.combatTrigger("lock"); })()`;
    D.when(LOCK_S, LOCK, "the bandit locked, the AIM-9X selected");
    // (the fight's events, read each frame: the HUD's SHOOT cue — combatHud's `shoot`: the selected missile in its zone, within its
    // seeker's cone, one left; drawn red —, the lock, the missile followed — `id`, once one is — or else the newest blue one in flight,
    // its distance to its target; the bandits alive. Our missiles in flight not drawn off by the bandit's chaff — each decoy taken for
    // already weighed (`seen`) —: the film's missile goes to its bandit, the chaff still dropped and seen (run 3, 2 Dec 2026: decoyed
    // 6 km out, the impact never filmed, the bandit downed off camera 11 s later by another)
    type Ev = {
      shoot: boolean;
      lock: number | null;
      weapon: string;
      msl: { id: number; target: number | null; d: number | null } | null;
      alive: number[];
    };
    const EV = (id: number) => `(() => { const c = __bh.camera, C = c.combat, W = C?.world;
      const blue = W?.missiles.filter((x) => x.owner === "blue" && x.alive && !x.remote) ?? [];
      for (const x of blue) if (!x.seen.film) x.seen = Object.assign(new Set(), { film: true, has: () => true });
      const m = ${id} >= 0 ? blue.find((x) => x.id === ${id}) : blue.sort((a, b) => b.id - a.id)[0];
      const q = m && m.target !== null && m.target >= 0 ? W.target(m.target) : null;
      return { shoot: !!c.combatHud((v) => v)?.shoot, lock: W?.lock ?? null, weapon: C?.weapon ?? "",
        alive: (W?.targets ?? []).filter((x) => x.alive && x.kind === "fighter").map((x) => x.id),
        msl: m ? { id: m.id, target: m.target, d: q ? Math.hypot(q.p[0] - m.p[0], q.p[1] - m.p[1], q.p[2] - m.p[2]) : null } : null }; })()`;
    let phase: "aim" | "fired" | "missile" | "terminal" | "impact" | "after" = "aim";
    /** the missile's last distance to its target and when [s] — its closing speed, the time to its hit */
    let lastD: { d: number; t: number } | null = null;
    let cueAt = -1;
    let firedAt = -1;
    let shootAtFire: boolean | null = null;
    let mslId = -1;
    let victim: number | null = null;
    let goneAt = -1;
    /** the cut beside the bandit made the frame before the hit (its eye otherwise inside the airframe) */
    let besideCut = false;
    const BESIDE = (id: number) => ({
      kind: "track" as const,
      about: `cbt:${id}`,
      side: -70,
      up: 14,
      along: [-40, -25] as [number, number],
      frame: 0.32,
      lag: 0.3,
      shake: 0.2,
      preroll: 0,
      hold: 99,
      label: "the wreck falling — from beside its path",
    });
    const marks: { t: number; what: string }[] = [];
    const trailProbe: { t: number; gap: number; g: number[]; body: number[]; dist: number }[] = [];
    const cut = async (t: number, what: string, s: Shot) => {
      marks.push({ t, what });
      console.log(`  ✂ ${t.toFixed(2)} s · ${what}`);
      await D.play(s);
    };
    const checks: {
      t: number;
      alt: number | null;
      gs: number | null;
      shoot: boolean;
      lock: number | null;
      alive: number;
      d: number | null;
      lost: string | null;
      animate: boolean;
    }[] = [];
    await D.roll(SECONDS, async (t) => {
      // (3 Dec 2026 — PROBLEMES « Missile : sa traînée et la lueur de son moteur se décalent ») PROMO_TRAIL_PROBE=1: each frame of the
      // missile's view, its body as drawn (combatShips, from the view's eye) and its smoke's head as drawn (the contrails' source in the
      // flown craft's frame, through the ship's placement in the view — shipFromView —, as ship.wgsl trailVs), in the camera's axes [m]
      if (TRAIL_PROBE && mslId >= 0) {
        const pr = await app.js<{ body: number[]; head: number[]; dist: number; n: number } | null>(`(() => {
          const c = __bh.camera; if (!c.spectating) return null; const vc = c.viewController();
          const st = c.contrailStep; const h = st?.src.find((s) => s.key === "m${mslId}"); if (!h) return null;
          const pl = c.shipFromView(); if (!pl) return null;
          const d0 = [0, 1, 2].map((k) => h.p[k] - st.x[k]); const d = st.local ? st.local(d0) : d0;
          const ps = st.ax.map((a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2]);
          const head = pl.S.map((r, i) => r[0] * ps[0] + r[1] * ps[1] + r[2] * ps[2] + pl.t[i]);
          const ms = c.combatShips(vc).filter((s) => s.fins && !s.jet && !s.ground).map((s) => s.rel)
            .sort((a, b) => Math.hypot(...a.map((x, i) => x - head[i])) - Math.hypot(...b.map((x, i) => x - head[i])));
          return ms[0] ? { body: ms[0], head, dist: pl.dist, n: ms.length } : null; })()`);
        if (pr) {
          const g = pr.head.map((x, i) => x - pr.body[i]!);
          trailProbe.push({ t, gap: Math.hypot(...g), g, body: pr.body, dist: pr.dist });
          console.log(
            `  🔎 ${t.toFixed(2)} s · head − body ${Math.hypot(...g).toFixed(2)} m [${g.map((x) => x.toFixed(2)).join(", ")}] · body at ${Math.hypot(...pr.body).toFixed(1)} m · craft ${(pr.dist / 1000).toFixed(2)} km off`,
          );
        }
      }
      const e = await app.js<Ev>(EV(phase === "missile" || phase === "terminal" || phase === "impact" ? mslId : -1));
      // (the time to the hit: the distance over the closing speed, from the last frame's)
      let tgo = Number.POSITIVE_INFINITY;
      let mslD = Number.POSITIVE_INFINITY;
      let vc = 0;
      if (e.msl?.id === mslId && e.msl.d !== null) {
        mslD = e.msl.d;
        if (lastD && t - lastD.t > 1e-6 && lastD.d > e.msl.d) {
          vc = (lastD.d - e.msl.d) / (t - lastD.t);
          tgo = e.msl.d / vc;
        }
        lastD = { d: e.msl.d, t };
      }
      // (the lock asked again each second until it holds — the radar's track may come a little later)
      if (phase === "aim" && t > LOCK_S && e.lock === null && Math.abs(t - Math.round(t)) < 1e-6) await app.js(LOCK);
      if (phase === "aim" && e.shoot && cueAt < 0) {
        cueAt = t;
        marks.push({ t, what: "SHOOT cue (red)" });
        console.log(`  🔴 ${t.toFixed(2)} s · the HUD's SHOOT cue · lock ${e.lock} · ${e.weapon}`);
      }
      if (phase === "aim" && cueAt >= 0 && t - cueAt >= CUE_HOLD_S) {
        // (the trigger: with the cue on only — off again, waited for)
        if (!e.shoot) return;
        shootAtFire = e.shoot;
        const said = await app.js<string>(`__bh.camera.combatTrigger("fire")`);
        firedAt = t;
        phase = "fired";
        marks.push({ t, what: `fired at the cue: ${said}` });
        console.log(`  🚀 ${t.toFixed(2)} s · ${said} (the cue on)`);
      } else if (phase === "fired" && e.msl && e.msl.target !== null && e.msl.target >= 0 && t - firedAt >= 1) {
        // (the missile off the rail seen from the cockpit a second, then its view)
        phase = "missile";
        mslId = e.msl.id;
        victim = e.msl.target;
        await cut(t, `launch: missile ${mslId} on ${victim}`, {
          kind: "chase",
          about: `msl:${mslId}`,
          // (three-quarters from behind, close: from straight behind 16 m back its 18 cm body and 60 cm fins were some 60 px at 720p —
          // run 3)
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
          label: "the missile's view",
        });
      } else if (phase === "missile" && victim !== null && e.alive.includes(victim) && tgo < 2) {
        // (its last 2 s — Sam, 2 Dec 2026: « placer la caméra missile dans l'axe de la vitesse » —: straight behind it on its
        // velocity, close, level with it, looking along its path: the bandit ahead in the middle, growing, to the hit)
        phase = "terminal";
        await cut(t, `the missile's last ${tgo.toFixed(1)} s, on its axis`, {
          kind: "chase",
          about: `msl:${mslId}`,
          back: 5,
          up: 0.5,
          side: 0,
          lag: 0,
          bank: 0,
          ahead: 400,
          fov: 40,
          shake: 0.3,
          preroll: 0,
          hold: 99,
          label: "the missile's last seconds, on its axis",
        });
      } else if (phase === "terminal" && !besideCut && victim !== null && e.alive.includes(victim) && mslD - vc / D.fps < 30) {
        // (the frame before the hit: the eye 5 m behind the missile would be inside the bandit's airframe next frame — run 9 on the
        // mini, frame 443, a screen of its wing's « NO STEP » —: the burst seen from beside the bandit instead)
        besideCut = true;
        await cut(t, "the wreck falling, from beside it", BESIDE(victim));
      } else if ((phase === "missile" || phase === "terminal") && victim !== null && !e.alive.includes(victim)) {
        // (the missile's view held to the hit — Sam, 2 Dec 2026: « on ne voit pas le modèle 3D du missile exploser, toucher le
        // bandit »: run 6 cut 3 km out to a camera beside the bandit, the missile — 18 cm across — a speck there —: the bandit growing
        // ahead of the missile to its last frame; at the hit a camera riding beside the wreck, a little behind it, its lens on it: the
        // fireball, the wreck burning, falling — its subject while it falls. Run 7 held the missile's view 1.2 s past the burst: the eye
        // left on the burst looked away from it, the sky and the coast)
        goneAt = t;
        marks.push({ t, what: "the bandit down" });
        console.log(`  💥 ${t.toFixed(2)} s · the bandit down`);
        phase = "impact";
        if (!besideCut) await cut(t, "the wreck falling, from beside it", BESIDE(victim));
      } else if (phase === "impact" && victim !== null) {
        // (the wreck held 5 s — the bandit's subject is its wreck while it falls)
        if (t - goneAt > 5) {
          phase = "after";
          await cut(t, "after the burst", {
            kind: "orbit",
            yaw: [150, 205],
            pitch: [8, 4],
            dist: [46, 36],
            fov: 42,
            preroll: 0,
            hold: 99,
            label: "the F-35 flying on",
          });
        }
      } else if (
        (phase === "missile" || phase === "terminal" || phase === "impact") &&
        !e.msl &&
        victim !== null &&
        e.alive.includes(victim) &&
        goneAt < 0
      ) {
        // (missed: said — the film goes on, the check fails)
        phase = "after";
        marks.push({ t, what: `missile ${mslId} missed` });
        console.log(`  ✗ ${t.toFixed(2)} s · missile ${mslId} missed`);
      }
      if (Math.abs(t - Math.round(t)) > 1e-6) return;
      // (the smoke handed to the renderer this frame — `renderer.shipContrails`, 16 floats a segment, its kind at 12 —: all the
      // segments, the white — kind 4: the missiles', the debris' —, the black — kind 10: a burning wreck's —; and the sources of
      // the shot-down wreck — its tail's `w…`, its debris' `ax…` — in the trails kept)
      const c = await app.js<{
        alt: number | null;
        gs: number | null;
        lost: string | null;
        animate: boolean;
        smoke: number[] | null;
        wreckTrails: string[];
      }>(
        `(() => { const g = __bh.camera.geoNow(); const f = __bh.renderer?.shipContrails; let smoke = null;
          if (f) { smoke = [f.n, 0, 0]; for (let i = 0; i < f.n; i++) { const k = f.data[i * 16 + 12]; if (k === 4) smoke[1]++; else if (k === 10) smoke[2]++; } }
          const tr = __bh.camera.contrails?.trails ?? [];
          return { alt: g?.alt ?? null, gs: g?.gs ?? null, lost: document.querySelector(".craft-lost")?.textContent ?? null, animate: !!__bh.settings.animate,
            smoke, wreckTrails: tr.filter((x) => /^(w|ax|c)\\d/.test(x.key)).map((x) => x.key + ":" + x.kind + ":" + x.pts.length) }; })()`,
      );
      checks.push({ t, ...c, shoot: e.shoot, lock: e.lock, alive: e.alive.length, d: e.msl?.d ?? null });
      console.log(
        `  t ${t} s · ${c.alt?.toFixed(0)} m · ${c.gs?.toFixed(0)} m/s · lock ${e.lock ?? "—"} · ${e.shoot ? "SHOOT" : "—"} · bandits ${e.alive.length}${e.msl ? ` · missile ${e.msl.id} at ${e.msl.d?.toFixed(0)} m` : ""} · ${phase} · smoke ${c.smoke ? `${c.smoke[0]} seg, ${c.smoke[1]} white, ${c.smoke[2]} black` : "—"}${c.wreckTrails.length ? ` · wreck ${c.wreckTrails.join(" ")}` : ""}${c.lost ? ` · LOST: ${c.lost}` : ""}`,
      );
    });
    for (const [i, f] of [0.1, 0.25, 0.45, 0.6, 0.75, 0.9].map((x) => [x, Math.max(1, Math.round(x * SECONDS * D.fps))] as const))
      writeFileSync(join(DIR, `frame-${i}.png`), readFileSync(join(DIR, "frames", `${String(f).padStart(5, "0")}.png`)));
    // (the key moments: the HUD's red cue just before the trigger, the burst, the wreck a second and a half after)
    const key = (name: string, t: number) => {
      const f = Math.min(SECONDS * D.fps, Math.max(1, Math.round(t * D.fps)));
      writeFileSync(join(DIR, `${name}.png`), readFileSync(join(DIR, "frames", `${String(f).padStart(5, "0")}.png`)));
    };
    if (firedAt >= 0) key("key-shoot-cue", firedAt - 0.2);
    if (goneAt >= 0) {
      key("key-burst", goneAt + 0.15);
      key("key-wreck", goneAt + 1.5);
    }
    writeFileSync(join(DIR, "marks.json"), `${JSON.stringify(marks, null, 1)}\n`);
    await app.stepDone(`${SECONDS * D.fps} images · ${marks.map((m) => `${m.t.toFixed(1)} s ${m.what}`).join(" · ")}`);

    await app.step("le son");
    if (TRAIL_PROBE) writeFileSync(join(DIR, "trail-probe.json"), JSON.stringify(trailProbe));
    const film = await D.stop();
    const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
    // (PV6: the render settings asked held the whole film — none drifted)
    expect(cuts.render.drift).toEqual([]);
    console.log(`  cuts.json: frames ${cuts.frames}, a frame ${JSON.stringify(cuts.renderMs)} ms, sound ${JSON.stringify(cuts.audio)}`);
    expect(cuts.audio?.frames).toBe(SECONDS * D.fps);
    expect(cuts.audio.rmsDb).toBeGreaterThan(-45);
    expect(cuts.audio.peakDb).toBeLessThan(0.1);
    await app.stepDone(`RMS ${cuts.audio.rmsDb.toFixed(1)} dBFS · crête ${cuts.audio.peakDb.toFixed(1)} dBFS`);

    await app.step("le bilan");
    expect(cuts.frames).toBe(SECONDS * D.fps);
    for (const c of checks) {
      expect(c.lost).toBeNull();
      expect(c.animate).toBe(true);
    }
    // (the shot fired with the HUD's cue on, red; filmed from behind; its burst filmed, the bandit down)
    expect(cueAt).toBeGreaterThanOrEqual(0);
    expect(shootAtFire as boolean | null).toBe(true);
    expect(marks.some((m) => m.what.startsWith("launch"))).toBe(true);
    expect(marks.some((m) => m.what === "the wreck falling, from beside it")).toBe(true);
    expect(marks.some((m) => m.what === "the bandit down")).toBe(true);
    expect(cuts.dataWaits.filter((w: { gaveUp: boolean }) => w.gaveUp)).toEqual([]);
    expect(film).toBeTruthy();
    await app.stepDone(`${film} · ${cuts.renderMs.median} ms une image (médiane)`);
  }, 1_800_000);
});
