import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender } from "../../tests/e2e/lib/promo-settings";

// The cockpit clip (docs/PLAN-VIDEOS-PROMO.md PV4-5 — Sam, 2 Dec 2026: « les vues cockpit, les instruments cockpit »): an F-35A off Toulon
// at a July evening's golden hour, a wingman on its right, two frigates 7 km ahead (the fight « fregates », W7b) — the lead one locked;
// the pilot's head and eyes, frame by frame, its sound taped:
//   1. the canopy at dusk, the head turning from the left to the front: the HUD over the sea;
//   2. down to the panoramic display's left: the EOTS in white-hot on the frigate locked — the lens's focus on the display, the world
//      blurred beyond the canopy (`__bh.film.focus`);
//   3. its right half: the tactical map, the radar;
//   4. the head over the right shoulder: the wingman through the canopy, the helmet's symbology;
//   5. the HUD close, the frigate's box: a JSM fired at it, off the rail;
//   6. outside: the missile's view, low over the sea towards the frigate.
// Each second: the lock, the EOTS's frames drawn, the missiles. Done when: PROMO_S × 24 frames captured (else 32 s), the frigate locked,
// the EOTS drawn while filmed, the JSM off, nothing lost or paused, no data given up, the sound as long as the film.
// Duration: ~8 min (kerr-mini).

const SECONDS = Number(process.env.PROMO_S ?? 32);
const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("cockpit");
mkdirSync(DIR, { recursive: true });
const FIRE_S = 22.5;

describe.skipIf(!E2E)("the cockpit clip — an F-35's HUD, PCD and helmet off Toulon", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(`${SECONDS} s in the cockpit: the canopy, the EOTS, the map, the wingman, the HUD, a JSM`, async () => {
    await app.scenario(`Vidéo promo · PV4-5 · cockpit et instruments F-35, frégates au large de Toulon, ${SECONDS} s en ${promoLabel(R)}`);
    app.steps(["la frégate verrouillée", "le film image par image", "le son", "le bilan"]);

    await app.step("la frégate verrouillée");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", f35Variant: "A", flightMode: "plane", traffic: false, weather: "fair", wind: 2, wingmen: 1, earthClouds: 0, sound: true, f35Vapour: true, f35AutoProtect: false, f35EnemyMissiles: false, f35Invulnerable: true, f35InfiniteAmmo: true }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await app.js(`(() => { __bh.game.setDate("2026-07-10T18:15:00Z"); __bh.game.fight("fregates"); return 1; })()`);
    await app.waitFor(`__bh.camera.combat?.status === "run" && __bh.camera.combat.world.targets.some((q) => q.kind === "ship")`, 30_000);
    // (7 km from the lead frigate on the line from where we are, 900 m over the sea, towards it — E2E-VOLS rule 13: placed, ten steps,
    // then the holds; its wingman mustered on its right. Run 1 at 12 km: in the EOTS's narrow field the frigate a grey nothing — as
    // war-eots's own picture at that range —; by the JSM 8 s on, 6 km)
    await app.js(`(() => { const c = __bh.camera, W = c.combat.world, P = c.combat.last, A = c.combat.def.anchor, q = W.targets.find((x) => x.kind === "ship" && x.alive);
      const dx = q.p[0] - P.p[0], dy = q.p[1] - P.p[1], d = Math.hypot(dx, dy), k = (d - 7000) / d, e = P.p[0] + dx * k, n = P.p[1] + dy * k;
      const D = Math.PI / 180, R = 6371008.8, h = (Math.atan2(dx, dy) / D + 360) % 360;
      __bh.game.flyAt(A.lat + n / (D * R), A.lon + e / (D * R * Math.cos(A.lat * D)), 900, h, 230);
      for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      c.gearDown = false; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), hdg: h * D, spd: 230 }); c.radarSweep = true;
      Object.assign(__bh.settings, { shipMount: "cockpit" });
      const p = __bh.pcd.pcd; p.pages = ["EOTS", "EOTS", "TSD", "FCR"]; p.halves = ["full", "split"]; p.eots.fov = "W"; p.eots.whot = true; return 1; })()`);
    await app.waitFor(
      `(() => { const c = __bh.camera, W = c.combat.world; for (let i = 0; i < 8 && W.target(W.lock)?.kind !== "ship"; i++) c.combatTrigger("lock"); return W.target(W.lock)?.kind === "ship"; })()`,
      40_000,
    );
    // (the field narrowed on the frigate — about a third of it, as a pilot zooms: `fov = "N"` alone left the zoom at 30°, the frigate
    // some 9 px under the reticle, the video a flat grey — the probe of 3 Dec 2026, its raw picture read back)
    await app.js(
      `(() => { const p = __bh.pcd.pcd, W = __bh.camera.combat.world, P = __bh.camera.combat.last, q = W.target(W.lock);
        const d = Math.hypot(q.p[0] - P.p[0], q.p[1] - P.p[1], q.p[2] - P.p[2]);
        p.eots.zoom = Math.min(30, Math.max(0.5, 2 * Math.atan(220 / d) * 57.3)); p.eots.fov = "N"; p.eots.slave = true; __bh.camera.combat.weapon = "jsm"; return 1; })()`,
    );
    await app.waitFor(`__bh.renderer.eotsLive === true && (__bh.renderer.thermal?.stats.drawn ?? 0) > 10`, 40_000);
    await app.waitFor(`(__bh.camera.wing?.list.filter((w) => w.alive && w.mode === "form").length ?? 0) === 1`, 40_000);
    await app.js(`(() => { __bh.freeze(true); return 1; })()`);
    await app.settled(60_000);
    const lock = await app.js<string>(`__bh.camera.combat.world.target(__bh.camera.combat.world.lock).name`);
    await app.stepDone(`verrouillée : ${lock} · EOTS en blanc-chaud · ailier en formation`);

    await app.step("le film image par image");
    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ ...R });
    await D.program([
      { kind: "cockpit", yaw: [-55, -4], pitch: [3, -4], fov: [80, 66], hold: 5, label: "the canopy at dusk, the head to the HUD" },
      // (the panoramic display's left half — the EOTS — from the seat: 14° left, 30° down, war-eots's look; the lens pushed in)
      { kind: "cockpit", yaw: [-16, -13], pitch: [-31, -29], fov: [46, 32], hold: 6, label: "the EOTS: the frigate in white-hot" },
      { kind: "cockpit", yaw: [12, 17], pitch: [-30, -28], fov: [44, 38], hold: 4, label: "the tactical map, the radar" },
      // (the echelon right stands behind the right wing: some 110–130° from the nose — the formation clip's look)
      // (run 2 at 85→120°: the wingman at the frame's right edge behind the stores' list — it flies ~125° off the nose)
      { kind: "cockpit", yaw: [108, 124], pitch: [-1, 1], fov: [62, 52], hold: 5, label: "the wingman, the helmet's symbology" },
      {
        kind: "cockpit",
        yaw: [1, 0],
        pitch: [-2, -3],
        fov: [42, 30],
        hold: FIRE_S + 1.2 - 20,
        label: "the HUD: the frigate's box, the JSM",
      },
      {
        kind: "chase",
        about: "msl:last",
        back: 7,
        up: 1.4,
        side: 2.8,
        lag: 0.12,
        bank: 0.15,
        ahead: 80,
        fov: 46,
        shake: 0.45,
        preroll: 0,
        hold: 99,
        label: "the JSM's view, low over the sea",
      },
    ]);
    // (the lens's focus on the display — some 70 cm from the eye — while it is filmed, the world beyond the canopy blurred; then off)
    D.when(5, `__bh.film.focus(0.7, 1.4)`, "the focus on the display");
    D.when(15, `(() => { __bh.settings.dof = false; __bh.settings.dofFocus = 0; })()`, "the focus let go");
    D.when(FIRE_S, `(() => { const c = __bh.camera, C = c.combat; C.weapon = "jsm"; c.combatTrigger("fire"); })()`, "the JSM fired");
    const checks: {
      t: number;
      lock: string | null;
      eots: number;
      msl: number;
      lost: string | null;
      animate: boolean;
    }[] = [];
    await D.roll(SECONDS, async (t) => {
      if (Math.abs(t - Math.round(t)) > 1e-6) return;
      const c = await app.js<{ lock: string | null; eots: number; msl: number; lost: string | null; animate: boolean }>(
        `(() => { const W = __bh.camera.combat.world; return { lock: W.target(W.lock)?.kind ?? null, eots: __bh.renderer.thermal?.stats.drawn ?? 0,
          msl: W.missiles.filter((m) => m.alive && m.owner === "blue").length, lost: document.querySelector(".craft-lost")?.textContent ?? null, animate: !!__bh.settings.animate }; })()`,
      );
      checks.push({ t, ...c });
      console.log(`  t ${t} s · lock ${c.lock ?? "—"} · EOTS ${c.eots} frames · missiles ${c.msl}${c.lost ? ` · LOST: ${c.lost}` : ""}`);
    });
    for (const [i, f] of [0.08, 0.25, 0.4, 0.55, 0.68, 0.78, 0.92].map((x) => [x, Math.max(1, Math.round(x * SECONDS * D.fps))] as const))
      writeFileSync(join(DIR, `frame-${i}.png`), readFileSync(join(DIR, "frames", `${String(f).padStart(5, "0")}.png`)));
    await app.stepDone(`${SECONDS * D.fps} images`);

    await app.step("le son");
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
    // (the frigate locked until the shot; the EOTS drawn while its shot is filmed — its frame count growing from 5 to 11 s)
    expect(checks.filter((c) => c.t <= FIRE_S).every((c) => c.lock === "ship")).toBe(true);
    const e5 = checks.find((c) => c.t === 5)?.eots ?? 0;
    const e11 = checks.find((c) => c.t === 11)?.eots ?? 0;
    expect(e11).toBeGreaterThan(e5);
    expect(checks.some((c) => c.t > FIRE_S && c.msl > 0)).toBe(true);
    expect(cuts.dataWaits.filter((x: { gaveUp: boolean }) => x.gaveUp)).toEqual([]);
    expect(film).toBeTruthy();
    await app.stepDone(`${film} · ${cuts.renderMs.median} ms une image (médiane) · EOTS ${e5} → ${e11} images`);
  }, 1_800_000);
});
