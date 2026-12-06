import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender } from "../../tests/e2e/lib/promo-settings";

// The formation clip (docs/PLAN-VIDEOS-PROMO.md PV4-3 — Sam, 2 Dec 2026: « les vols en formation »): four F-35s in echelon right over the
// Mont-Blanc massif at a July evening's golden hour, 5 200 m over the sea; filmed frame by frame, its sound taped:
//   1. a tracking shot off the leader's left, sliding from behind the formation to abeam: the echelon in a line, the summits below;
//   2. the leader's cockpit, the head turned right: the wingmen through the canopy;
//   3. the formation coming head-on, the eye ahead of it, turning about it;
//   4. at 18 s the break — « break right »: the wingmen peel off one after another —, chased from behind the leader;
//   5. a tracking shot on the last wingman pulling away.
//
// Each second: the leader's place, the wingmen's modes, the shot filmed. Done when: PROMO_S × 24 frames captured (else 30 s), the three
// wingmen in formation until the break and breaking after it, nothing lost or paused, no data given up, the sound as long as the film.
// Duration: ~8 min (kerr-mini).

const SECONDS = Number(process.env.PROMO_S ?? 30);
const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("formation");
mkdirSync(DIR, { recursive: true });
/** west of the Mont-Blanc over the Arve's valley, heading east-south-east across the massif, the evening sun behind */
const AT = { lat: 45.93, lon: 6.72, msl: 5200, hdg: 115, spd: 200 };
const BREAK_S = 18;

describe.skipIf(!E2E)("the formation clip — four F-35s over the Mont-Blanc, the break", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(`${SECONDS} s of formation flight over the Mont-Blanc, the break`, async () => {
    await app.scenario(`Vidéo promo · PV4-3 · patrouille de quatre F-35 sur le Mont-Blanc, ${SECONDS} s en ${promoLabel(R)}`);
    app.steps(["la patrouille formée", "le film image par image", "le son", "le bilan"]);

    await app.step("la patrouille formée");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", f35Variant: "A", flightMode: "plane", traffic: false, weather: "fair", wind: 1, wingmen: 3, formShape: "echelonR", formSpacing: "tight", earthClouds: 0, sound: true, f35Vapour: true }); __bh.game.setDate("2026-07-10T18:10:00Z"); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await app.js(
      `(() => { __bh.game.flyAt(${AT.lat}, ${AT.lon}, ${AT.msl}, ${AT.hdg}, ${AT.spd}); const c = __bh.camera; c.airFlight.cfg.flaps = 0; c.gearDown = false; c.gearExt = 0; return 1; })()`,
    );
    // (the holds; the wingmen given time to take their places — stepped, frozen between)
    await app.js(
      `(() => { const c = __bh.camera; for (let i = 0; i < 6; i++) __bh.step(1 / 30); __bh.freeze(true); return c.apSet({ ap: true, athr: true, alt: ${AT.msl}, hdg: ${(AT.hdg * Math.PI) / 180}, spd: ${AT.spd} }); })()`,
    );
    const WING = `(() => (__bh.camera.wing?.list ?? []).map((w) => ({ k: w.k, mode: w.mode, alive: w.alive, d: Math.round(Math.hypot(...w.jet.p.map((x, i) => x - __bh.camera.netOwn().p[i]))) })))()`;
    type Wing = { k: number; mode: string; alive: boolean; d: number }[];
    let w: Wing = [];
    for (let k = 0; k < 40; k++) {
      await app.js(`(() => { for (let i = 0; i < 30; i++) __bh.step(1 / 30); return 1; })()`);
      w = await app.js<Wing>(WING);
      await app.progress("la patrouille se forme", `${k + 1} s · ${w.map((x) => `${x.k}:${x.mode} ${x.d} m`).join(" · ")}`);
      if (w.length === 3 && w.every((x) => x.mode === "form" && x.d < 120)) break;
    }
    console.log(`  wingmen: ${JSON.stringify(w)}`);
    expect(w.length).toBe(3);
    await app.settled(60_000);
    await app.stepDone(w.map((x) => `${x.k} à ${x.d} m`).join(" · "));

    await app.step("le film image par image");
    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ ...R });
    await D.program([
      {
        kind: "track",
        side: [-95, -70],
        up: [12, 6],
        along: [-110, 5],
        fov: 40,
        shake: 0.15,
        hold: 6,
        label: "the echelon, tracked from behind to abeam",
      },
      {
        kind: "cockpit",
        // (the echelon right stands behind the right wing: some 130° from the nose — run 1 looked 55–72° and saw none)
        yaw: [105, 135],
        pitch: [-2, -5],
        fov: [60, 52],
        hold: 5,
        label: "the leader's cockpit: the wingmen through the canopy",
      },
      {
        kind: "orbit",
        yaw: [205, 160],
        pitch: [8, 3],
        dist: [140, 110],
        fov: 38,
        hold: BREAK_S - 11,
        label: "the formation head-on, the eye turning about it",
      },
      // (behind the leader and off its left, wide, the echelon on its right in the picture as it peels off — run 1 on the mini, 2 Dec
      // 2026: 55 m back with a 0.5 s lag put the eye some 160 m behind it at 213 m/s, the leader a speck, and 6 s let the wingmen go 1 km;
      // run 2, 26 m straight behind at 56°: the leader filled the frame, the echelon — 25 to 67 m to its right — beyond its edge)
      {
        kind: "chase",
        back: 42,
        up: 9,
        side: -14,
        bank: 0.3,
        lag: 0.15,
        ahead: 160,
        fov: 64,
        shake: 0.25,
        preroll: 0,
        hold: 4,
        label: "the break, from behind the leader",
      },
      {
        kind: "track",
        about: "wing:4",
        side: [-40, -28],
        up: [6, 3],
        along: [-30, 10],
        fov: 44,
        shake: 0.3,
        lag: 0.4,
        preroll: 0,
        hold: 20,
        label: "the last wingman pulling away",
      },
    ]);
    D.when(BREAK_S + 0.5, `__bh.camera.flightOrder("breakR")`, "« break right »");
    const checks: { t: number; alt: number | null; modes: string[]; lost: string | null; animate: boolean }[] = [];
    await D.roll(SECONDS, async (t) => {
      if (Math.abs(t - Math.round(t)) > 1e-6) return;
      const c = await app.js<{ alt: number | null; gs: number | null; lost: string | null; animate: boolean }>(
        `(() => { const g = __bh.camera.geoNow(); return { alt: g?.alt ?? null, gs: g?.gs ?? null, lost: document.querySelector(".craft-lost")?.textContent ?? null, animate: !!__bh.settings.animate }; })()`,
      );
      const wg = await app.js<Wing>(WING);
      checks.push({ t, alt: c.alt, modes: wg.map((x) => x.mode), lost: c.lost, animate: c.animate });
      console.log(
        `  t ${t} s · ${c.alt?.toFixed(0)} m · ${c.gs?.toFixed(0)} m/s · ${wg.map((x) => `${x.k}:${x.mode} ${x.d} m`).join(" · ")}${c.lost ? ` · LOST: ${c.lost}` : ""}`,
      );
    });
    for (const [i, f] of [0.1, 0.25, 0.45, 0.6, 0.7, 0.9].map((x) => [x, Math.max(1, Math.round(x * SECONDS * D.fps))] as const))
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
      // (in formation until the break, breaking after it)
      if (c.t < BREAK_S) expect(c.modes.every((m) => m === "form")).toBe(true);
      if (c.t >= BREAK_S + 2) expect(c.modes.some((m) => m === "break")).toBe(true);
    }
    expect(cuts.dataWaits.filter((x: { gaveUp: boolean }) => x.gaveUp)).toEqual([]);
    expect(film).toBeTruthy();
    await app.stepDone(`${film} · ${cuts.renderMs.median} ms une image (médiane)`);
  }, 1_800_000);
});
