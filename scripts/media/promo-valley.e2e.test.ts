import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender } from "../../tests/e2e/lib/promo-settings";

// The valley clip (docs/PLAN-VIDEOS-PROMO.md PV4-4b and PV4-7 — the plan's « au ras de la mer puis dans un canyon » and « les Alpes, grue »):
// an F-35A low up the Chamonix valley beneath the Mont-Blanc at a July evening's golden hour, from Les Houches towards Chamonix, then
// the pull-up over the massif; filmed frame by frame, its sound taped:
//   1. a long lens on the valley's floor beside its path: the jet coming up the valley, the Mont-Blanc's glaciers behind it;
//   2. a low chase between the valley's walls;
//   3. the cockpit, the head turned up to the Aiguille du Midi and the Mont-Blanc's dome on the right;
//   4. at 16 s the pull-up — the holds to 5 300 m, the afterburner —, chased, rolling with it;
//   5. a crane: the eye rising and drawing back about the jet as it climbs over the massif (`orbit`, pitch and distance animated).
// Its height: the valley's line sampled first (the ground along it, WGS84 over the ellipsoid, the geoid's N back to the sea), the holds
// 180 m over its highest point. Each second its height over the ground, its speed. Done when: PROMO_S × 24 frames captured (else 30 s),
// the jet under 600 m over the ground until the pull-up (its first 2 s left to the holds) and climbing after it, nothing lost or paused,
// no data given up, the sound as long as the film. Duration: ~8 min (kerr-mini).

const SECONDS = Number(process.env.PROMO_S ?? 30);
const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("valley");
mkdirSync(DIR, { recursive: true });
/** the valley's line: Les Houches → Chamonix (WGS84), the jet's speed [m/s] — run 1 on to Argentière: the straight line crossed the
 *  valley's bend, its ground 765 m over its floor */
const LINE = { a: { lat: 45.8906, lon: 6.7987 }, b: { lat: 45.9237, lon: 6.8694 }, spd: 220 };
const PULL_S = 16;

describe.skipIf(!E2E)("the valley clip — an F-35 up the Chamonix valley, the crane over the Mont-Blanc", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(`${SECONDS} s up the Chamonix valley, the pull-up, the crane`, async () => {
    await app.scenario(`Vidéo promo · PV4-4b · vallée de Chamonix sous le Mont-Blanc, ${SECONDS} s en ${promoLabel(R)}`);
    app.steps(["le F-35 dans la vallée", "le film image par image", "le son", "le bilan"]);

    await app.step("le F-35 dans la vallée");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", f35Variant: "A", flightMode: "plane", traffic: false, weather: "fair", wind: 1, wingmen: 0, earthClouds: 0, sound: true, f35Vapour: true, f35AutoProtect: false }); __bh.game.setDate("2026-07-10T18:00:00Z"); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    const hdg =
      await app.js<number>(`(() => { const D = Math.PI / 180, la = ${LINE.a.lat} * D, lb = ${LINE.b.lat} * D, dl = (${LINE.b.lon} - ${LINE.a.lon}) * D;
      return (Math.atan2(Math.sin(dl) * Math.cos(lb), Math.cos(la) * Math.sin(lb) - Math.sin(la) * Math.cos(lb) * Math.cos(dl)) / D + 360) % 360; })()`);
    // (the relief there in first, then the line's highest ground over the sea within 150 m of it)
    await app.js(
      `(() => { __bh.game.flyAt(${LINE.a.lat}, ${LINE.a.lon}, 1500, ${hdg}, 150); __bh.step(1 / 30); __bh.freeze(true); return 1; })()`,
    );
    await app.settled(60_000);
    const line = await app.js<{
      top: number;
      floor: number;
    }>(`(() => { const S = __bh.sys, H = (la, lo) => S.groundAt(la, lo) - S.geoid(la, lo);
      let top = -1e9, floor = 1e9; const n = 80, dLat = 150 / 111195, dLon = 150 / (111195 * Math.cos(${LINE.a.lat} * Math.PI / 180));
      for (let i = 0; i <= n; i++) { const la = ${LINE.a.lat} + (${LINE.b.lat} - ${LINE.a.lat}) * i / n, lo = ${LINE.a.lon} + (${LINE.b.lon} - ${LINE.a.lon}) * i / n;
        const h0 = H(la, lo); floor = Math.min(floor, h0);
        for (const [x, y] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) top = Math.max(top, H(la + y * dLat, lo + x * dLon)); }
      return { top, floor }; })()`);
    const MSL = Math.round(line.top + 180);
    console.log(
      `  the valley's line: heading ${hdg.toFixed(1)}°, its floor ${line.floor.toFixed(0)} m, its highest ${line.top.toFixed(0)} m → held at ${MSL} m over the sea`,
    );
    expect(line.top - line.floor).toBeLessThan(500);
    const said = await app.js<string>(
      `(() => { const S = __bh.sys, agl = Math.max(60, ${MSL} - (S.groundAt(${LINE.a.lat}, ${LINE.a.lon}) - S.geoid(${LINE.a.lat}, ${LINE.a.lon})));
        __bh.game.flyAt(${LINE.a.lat}, ${LINE.a.lon}, agl, ${hdg}, ${LINE.spd}); const c = __bh.camera; c.airFlight.cfg.flaps = 0; c.gearDown = false; c.gearExt = 0;
        for (let i = 0; i < 6; i++) __bh.step(1 / 30); __bh.freeze(true);
        return c.apSet({ ap: true, athr: true, alt: ${MSL}, hdg: ${(hdg * Math.PI) / 180}, spd: ${LINE.spd} }); })()`,
    );
    await app.settled(60_000);
    await app.stepDone(`cap ${hdg.toFixed(0)}° · tenu à ${MSL} m · fond ${line.floor.toFixed(0)} m · ${said}`);

    await app.step("le film image par image");
    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ ...R });
    await D.program([
      // (on the valley's side off its path's left, the massif's side, near the jet's height — the jet coming up the valley, the glaciers
      // behind it; run 2 from 25 m over the floor: the jet against the sky alone, the valley out of the frame)
      {
        kind: "flyby",
        lead: 2.8,
        side: 300,
        up: 300,
        ground: true,
        fov: 34,
        frame: 0.36,
        shake: 0.1,
        hold: 5,
        label: "up the valley, a long lens from its floor",
      },
      {
        kind: "chase",
        back: 24,
        up: 3,
        bank: 0.3,
        lag: 0.25,
        ahead: 200,
        fov: 62,
        shake: 0.6,
        hold: 5.5,
        label: "the low chase between the walls",
      },
      {
        kind: "cockpit",
        yaw: [35, 70],
        pitch: [8, 24],
        fov: [70, 60],
        hold: PULL_S - 10.5 + 0.2,
        label: "the cockpit: the Aiguille du Midi, the dome",
      },
      {
        kind: "chase",
        back: 22,
        up: 2,
        bank: 0.85,
        lag: 0.3,
        ahead: 80,
        fov: 62,
        shake: 0.6,
        preroll: 0,
        hold: 5,
        label: "the pull-up, chased",
      },
      // (a crane: the eye rising and drawing back from behind the jet to high on its side as it climbs over the massif)
      {
        kind: "orbit",
        yaw: [170, 245],
        pitch: [-4, 30],
        dist: [45, 320],
        fov: [52, 46],
        // (its moves spread over its hold: run 2's 99 s played 9 % of them — the eye all but still)
        hold: SECONDS - PULL_S - 5 + 0.5,
        label: "a crane over the Mont-Blanc",
      },
    ]);
    D.when(
      PULL_S,
      `(() => { const c = __bh.camera; c.apSet({ alt: 5300 }); if (!c.jetModes.ab) c.jetToggle("ab"); })()`,
      "the pull-up, the afterburner",
    );
    const checks: { t: number; agl: number | null; alt: number | null; gs: number | null; lost: string | null; animate: boolean }[] = [];
    await D.roll(SECONDS, async (t) => {
      if (Math.abs(t - Math.round(t)) > 1e-6) return;
      const c = await app.js<{ agl: number | null; alt: number | null; gs: number | null; lost: string | null; animate: boolean }>(
        `(() => { const g = __bh.camera.geoNow(); const S = __bh.sys; const agl = g ? g.alt - (S.groundAt(g.lat, g.lon) - S.geoid(g.lat, g.lon)) : null;
          return { agl, alt: g?.alt ?? null, gs: g?.gs ?? null, lost: document.querySelector(".craft-lost")?.textContent ?? null, animate: !!__bh.settings.animate }; })()`,
      );
      checks.push({ t, ...c });
      console.log(
        `  t ${t} s · ${c.alt?.toFixed(0)} m · ${c.agl?.toFixed(0)} m sol · ${c.gs?.toFixed(0)} m/s${c.lost ? ` · LOST: ${c.lost}` : ""}`,
      );
    });
    for (const [i, f] of [0.08, 0.2, 0.33, 0.45, 0.58, 0.72, 0.9].map((x) => [x, Math.max(1, Math.round(x * SECONDS * D.fps))] as const))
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
      if (c.t >= 2 && c.t < PULL_S) expect(c.agl!).toBeLessThan(600);
      if (c.t < PULL_S) expect(c.agl!).toBeGreaterThan(40);
    }
    expect(checks.at(-1)!.alt!).toBeGreaterThan(checks.find((c) => c.t === PULL_S)?.alt ?? 0);
    expect(cuts.dataWaits.filter((x: { gaveUp: boolean }) => x.gaveUp)).toEqual([]);
    expect(film).toBeTruthy();
    await app.stepDone(`${film} · ${cuts.renderMs.median} ms une image (médiane)`);
  }, 1_800_000);
});
