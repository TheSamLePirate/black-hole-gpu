import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "./lib/app";
import { Director, type Shot } from "./lib/director";
import { promoDir, promoLabel, promoRender } from "./lib/promo-settings";

// The airliner clip (docs/PLAN-VIDEOS-PROMO.md PV4-6b — the plan's « A320 en courte finale »; Sam, 2 Dec 2026: « les atterrissages »):
// an A320 landing at Nice over the Baie des Anges at a July evening's golden hour, its own FMGC flying the ILS (`ilsStart` → `a320App`).
// Placed 25 km out, 60° off the final's back course (approach-sample's way in, A320 5/5), its approach played unfilmed to 2 km from the
// threshold, then filmed frame by frame, its sound taped:
//   1. a long lens on the sea under its path: the airliner coming over the bay, gear and flaps down;
//   2. the passenger at his window: the coast, the city;
//   3. the cockpit: the screens, the runway ahead;
//   4. chased low from behind and under it: its gear, its flaps;
//   5. a camera on the grass beside the touchdown zone: the touch, the smoke of the tyres;
//   6. along its left wing: the spoilers up, the reversers;
//   7. a tracking shot on the rollout.
// Done when: down on the runway on film, nothing lost or paused, no data given up, the sound as long as the film. Duration: ~10 min
// (kerr-mini).

const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("airliner");
mkdirSync(DIR, { recursive: true });
const FIELD = "LFMN";
/** where the film begins: this far from the threshold on the final [m] */
const START_M = 2100;

describe.skipIf(!E2E)("the airliner clip — an A320 landing at Nice", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("the final over the bay, the touch, the rollout", async () => {
    await app.scenario(`Vidéo promo · PV4-6b · A320 en courte finale à Nice, ${promoLabel(R)}`);
    app.steps(["l'A320 placé, l'approche engagée", "l'approche jouée jusqu'à 2 km", "le film image par image", "le son et le bilan"]);

    await app.step("l'A320 placé, l'approche engagée");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "a320", flightMode: "plane", traffic: false, weather: "fair", wind: 0, earthClouds: 0, sound: true }); __bh.game.setDate("2026-07-10T18:25:00Z"); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "a320"`, 30_000);
    // (its runways' list loads with its tile, the craft near — run 1 asked at once: none yet; run 2 waited from wherever the game began:
    // nothing in 90 s. First put over the bay 6 km off, as approach-detail does)
    await app.js(`(() => { __bh.game.flyAt(43.62, 7.27, 650, 45, 110); __bh.freeze(true); return 1; })()`);
    await app.waitProgress(`(__bh.camera.ilsRunways(${JSON.stringify(FIELD)})?.ends.length ?? 0) >= 2`, `${FIELD}'s runways`);
    const ends = await app.js<{ id: string; len: number }[]>(
      `__bh.camera.ilsRunways(${JSON.stringify(FIELD)})?.ends.map((e) => ({ id: e.id, len: e.len })) ?? []`,
    );
    console.log(`  ${FIELD}'s ends: ${JSON.stringify(ends)}`);
    const end = ends.find((e) => e.id.startsWith("04"))?.id ?? ends[0]?.id;
    expect(end).toBeTruthy();
    const a = await app.js<{ crs: number; thr: { lat: number; lon: number } } | null>(
      `__bh.sys.approaches(${JSON.stringify(FIELD)}).then((l) => { const a = l.find((x) => x.rwy === ${JSON.stringify(end)}); return a ? { crs: a.crs, thr: a.thr } : null; })`,
    );
    expect(a).not.toBeNull();
    // (25 km out, 60° off the final's back course, heading for the threshold — the relief under it in first, then placed again)
    await app.js(`(async () => { const D = Math.PI / 180, R = 6371000, a = ${JSON.stringify(a)};
      const b = (a.crs + 180 + 60) * D, d = 25000 / R, la = a.thr.lat * D, lo = a.thr.lon * D;
      const lat = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
      const lon = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(lat));
      const hdg = (Math.atan2(Math.sin(lo - lon) * Math.cos(la), Math.cos(lat) * Math.sin(la) - Math.sin(lat) * Math.cos(la) * Math.cos(lo - lon)) / D + 360) % 360;
      const frame = () => new Promise((q) => requestAnimationFrame(q));
      const fly = () => { __bh.game.flyAt(lat / D, lon / D, 900, hdg, 120); __bh.settings.shipMount = "cockpit"; };
      __bh.camera.ilsOff(); __bh.freeze(false); fly(); __bh.freeze(true);
      const t0 = performance.now(); let h = NaN, since = performance.now();
      while (performance.now() - t0 < 15000) { __bh.touch(); await frame(); const g = __bh.sys.groundAt(lat / D, lon / D);
        if (Math.abs(g - h) > 1) { h = g; since = performance.now(); } else if (performance.now() - since > 1000) break; }
      fly(); __bh.freeze(true); for (let i = 0; i < 3; i++) __bh.step(1 / 30); return 1; })()`);
    await app.js(
      `(() => { __bh.camera.pilot.throttle = 0.62; __bh.camera.gearDown = false; for (let i = 0; i < 30 * 7; i++) __bh.step(1 / 30); return 1; })()`,
    );
    const said = await app.js<string>(`__bh.camera.ilsStart(${JSON.stringify(FIELD)}, { runway: ${JSON.stringify(end)} })`);
    console.log(`  ${said}`);
    expect(await app.js<boolean>(`!!__bh.camera.a320App`)).toBe(true);
    await app.stepDone(`${FIELD} ${end} · ${said}`);

    await app.step("l'approche jouée jusqu'à 2 km");
    // (10 s of flight a call, the clock held; done on the final within START_M of the threshold — 15 min of flight at most)
    const DIST = `(() => { const c = __bh.camera, A = c.a320App, g = c.geoNow(); if (!A || !g) return 1e9; const D = Math.PI / 180;
      const dn = (g.lat - A.rwy.lat) * 111195, de = (g.lon - A.rwy.lon) * 111195 * Math.cos(A.rwy.lat * D);
      return -(dn * Math.cos(A.rwy.hdg * D) + de * Math.sin(A.rwy.hdg * D)); })()`;
    let left = 1e9;
    let leg = "";
    for (let k = 0; k < 90; k++) {
      const r = await app.js<{ left: number; leg: string; alt: number | null }>(`(() => { let left = ${DIST};
        for (let i = 0; i < 300 && !(left < ${START_M} && __bh.camera.a320App?.leg === "final"); i++) { __bh.step(1 / 30); left = ${DIST}; }
        return { left, leg: String(__bh.camera.a320App?.leg ?? "—"), alt: __bh.camera.geoNow()?.alt ?? null }; })()`);
      left = r.left;
      leg = r.leg;
      if (k % 6 === 0)
        console.log(`  ${(k * 10).toFixed(0)} s · ${r.leg} · ${(left / 1000).toFixed(1)} km to the threshold · ${r.alt?.toFixed(0)} m`);
      if (left < START_M && leg === "final") break;
      await Bun.sleep(30);
    }
    expect(leg).toBe("final");
    expect(left).toBeLessThan(START_M);
    await app.js(`(() => { __bh.camera.gearDown = true; __bh.freeze(true); return 1; })()`);
    await app.settled(60_000);
    const thr = await app.js<{ lat: number; lon: number; hdg: number }>(
      `(() => { const R = __bh.camera.a320App.rwy; return { lat: R.lat, lon: R.lon, hdg: R.hdg }; })()`,
    );
    await app.stepDone(`en finale à ${(left / 1000).toFixed(2)} km du seuil`);

    await app.step("le film image par image");
    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ ...R });
    // (the camera on the grass beside the touchdown zone: 420 m past the threshold, 95 m left of the axis)
    const Dg = Math.PI / 180;
    const h = thr.hdg * Dg;
    const tz = {
      lat: thr.lat + (420 * Math.cos(h) + 95 * Math.sin(h)) / 111_195,
      lon: thr.lon + (420 * Math.sin(h) - 95 * Math.cos(h)) / (111_195 * Math.cos(thr.lat * Dg)),
    };
    await D.program([
      {
        kind: "flyby",
        lead: 3,
        side: -120,
        up: 4,
        ground: true,
        frame: 0.42,
        shake: 0.08,
        hold: 6,
        label: "over the bay, a long lens on the sea",
      },
      { kind: "own", mount: "passenger", hold: 5, label: "the passenger's window: the coast, the city" },
      { kind: "cockpit", yaw: 0, pitch: [-9, -6], fov: [62, 56], hold: 6, label: "the cockpit: the screens, the runway ahead" },
      {
        kind: "chase",
        back: 48,
        up: -7,
        bank: 0.2,
        lag: 0.25,
        ahead: 200,
        fov: 50,
        shake: 0.2,
        hold: 5,
        label: "chased from under: the gear, the flaps",
      },
      { kind: "tripod", lat: tz.lat, lon: tz.lon, h: 2, hold: 99, label: "the touch, from the grass" },
    ]);
    const marks: { t: number; what: string }[] = [];
    const checks: { t: number; lost: string | null; animate: boolean }[] = [];
    let touchAt = -1;
    let phase = "air";
    const cut = async (t: number, what: string, s: Shot) => {
      marks.push({ t, what });
      console.log(`  ✂ ${t.toFixed(2)} s · ${what}`);
      await D.play(s);
    };
    // (a minute at most — the touch some 30 s on, the rollout after it)
    let film = 0;
    for (let n = 0; n < 60 * D.fps; n++) {
      let stop = false;
      await D.roll(1 / D.fps, async (t) => {
        film = t;
        const e = await app.js<{ ground: boolean; gs: number | null }>(
          `(() => ({ ground: !!__bh.camera.a320FmgcIn?.onGround, gs: __bh.camera.geoNow()?.gs ?? null }))()`,
        );
        if (e.ground && touchAt < 0) {
          touchAt = t;
          marks.push({ t, what: "the touch" });
          console.log(`  ● ${t.toFixed(2)} s · the touch`);
        }
        if (touchAt >= 0 && phase === "air" && t - touchAt > 2.5) {
          phase = "wing";
          await cut(t, "along the left wing: the spoilers, the reversers", {
            kind: "own",
            mount: "wing",
            preroll: 0,
            hold: 99,
            label: "the spoilers, the reversers",
          });
        } else if (phase === "wing" && t - touchAt > 7.5) {
          phase = "track";
          await cut(t, "the rollout, tracked", {
            kind: "track",
            side: -45,
            up: 6,
            along: [-25, 15],
            fov: 46,
            lag: 0,
            shake: 0.1,
            preroll: 0,
            hold: 99,
            label: "the rollout",
          });
        } else if (phase === "track" && t - touchAt > 12) stop = true;
        if (Math.round(t * D.fps) % D.fps === 0) {
          const c = await app.js<{ lost: string | null; animate: boolean; alt: number | null }>(
            `(() => ({ lost: document.querySelector(".craft-lost")?.textContent ?? null, animate: !!__bh.settings.animate, alt: __bh.camera.geoNow()?.alt ?? null }))()`,
          );
          checks.push({ t, lost: c.lost, animate: c.animate });
          console.log(
            `  t ${t.toFixed(0)} s · ${c.alt?.toFixed(0)} m · ${e.gs?.toFixed(0)} m/s · ${e.ground ? "on the ground" : "in the air"}${c.lost ? ` · LOST: ${c.lost}` : ""}`,
          );
        }
      });
      if (stop) break;
    }
    writeFileSync(join(DIR, "marks.json"), `${JSON.stringify(marks, null, 1)}\n`);
    await app.stepDone(`${film.toFixed(1)} s filmées · toucher à ${touchAt.toFixed(1)} s`);

    await app.step("le son et le bilan");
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
    expect(touchAt).toBeGreaterThan(0);
    expect(cuts.dataWaits.filter((w: { gaveUp: boolean }) => w.gaveUp)).toEqual([]);
    expect(out).toBeTruthy();
    await app.stepDone(`${out} · ${(cuts.frames / cuts.fps).toFixed(1)} s · ${cuts.renderMs.median} ms une image`);
  }, 2_400_000);
});
