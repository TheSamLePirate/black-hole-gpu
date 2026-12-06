import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type Shot } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";
/** The film's limit, its canvas's pixels counted (a final at ratio 2: 4×). */
const LIMIT = promoTimeout(2_400_000);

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
// `PROMO_FIELD=KLAX` (PV5 film 3 — Sam, 3 Dec 2026: « voler un vrai A320 (c'est trop réel !!), mais c'est trop cool d'atterrir à KLAX
// (temps clair) »): the same landing on Los Angeles's 24R, in clear weather at a July evening's golden hour, the Sun ahead on the
// final from the east over Inglewood — begun 3 km out, the cockpit held longer (its screens, the city ahead), the passenger's window over
// the city, the touch from the grass.

const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };

/** a field's landing: its runway end (the prefix of its id), its date, a place near it where its runways' list loads, how far out the
 *  film begins on the final [m], the touchdown camera's lead (the seconds from its cut to the touch: it is set on the grass where the
 *  jet will be then), the shots' holds before it */
interface Field {
  end: string;
  utc: string;
  near: [number, number];
  startM: number;
  touchLead: number;
  holds: { flyby: number; passenger: number; cockpit: number; chase: number };
  clouds: number;
  name: string;
}
const FIELDS: Record<string, Field> = {
  LFMN: {
    end: "04",
    utc: "2026-07-10T18:25:00Z",
    near: [43.62, 7.27],
    startM: 2100,
    // (not measured: its film not run since the grass camera became the director's — an estimate from its 2.1 km and its holds)
    touchLead: 14,
    holds: { flyby: 6, passenger: 5, cockpit: 6, chase: 5 },
    clouds: 0,
    name: "Nice",
  },
  KLAX: {
    end: "24R",
    utc: "2026-07-11T02:20:00Z",
    near: [33.95, -118.33],
    startM: 3000,
    // (run 1, 3 Dec: the grass camera 110 m off waited 17 s for the jet still far, giant trees beside it — 70 m off, cut in 12 s
    // before the touch: the chase from under held longer; run 2: the touch 11.9 s after that cut)
    touchLead: 12,
    holds: { flyby: 7, passenger: 7, cockpit: 9, chase: 13 },
    clouds: 0,
    name: "Los Angeles",
  },
};
const FIELD = process.env.PROMO_FIELD ?? "LFMN";
const F = FIELDS[FIELD];
if (!F) throw new Error(`PROMO_FIELD: ${FIELD} — one of ${Object.keys(FIELDS).join(", ")}`);
/** where the film begins: this far from the threshold on the final [m] */
const START_M = F.startM;
const DIR = promoDir(FIELD === "LFMN" ? "airliner" : `airliner-${FIELD.toLowerCase()}`);
mkdirSync(DIR, { recursive: true });

describe.skipIf(!E2E)(`the airliner clip — an A320 landing at ${F.name}`, () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(
    "the final over the bay, the touch, the rollout",
    async () => {
      await app.scenario(
        `Vidéo promo · ${FIELD === "LFMN" ? "PV4-6b" : "PV5-3"} · A320 en courte finale à ${F.name} (${FIELD} ${F.end}), ${promoLabel(R)}`,
      );
      app.steps(["l'A320 placé, l'approche engagée", "l'approche jouée jusqu'à 2 km", "le film image par image", "le son et le bilan"]);

      await app.step("l'A320 placé, l'approche engagée");
      await app.js(
        `(() => { Object.assign(__bh.settings, { vessel: "a320", flightMode: "plane", traffic: false, weather: "fair", wind: 0, earthClouds: ${F.clouds}, sound: true }); __bh.game.setDate(${JSON.stringify(F.utc)}); __bh.refresh(); return 1; })()`,
      );
      await app.waitFor(`__bh.fleet.active === "a320"`, 30_000);
      // (its runways' list loads with its tile, the craft near — run 1 asked at once: none yet; run 2 waited from wherever the game began:
      // nothing in 90 s. First put over the bay 6 km off, as approach-detail does)
      await app.js(`(() => { __bh.game.flyAt(${F.near[0]}, ${F.near[1]}, 650, 45, 110); __bh.freeze(true); return 1; })()`);
      await app.waitProgress(`(__bh.camera.ilsRunways(${JSON.stringify(FIELD)})?.ends.length ?? 0) >= 2`, `${FIELD}'s runways`);
      const ends = await app.js<{ id: string; len: number }[]>(
        `__bh.camera.ilsRunways(${JSON.stringify(FIELD)})?.ends.map((e) => ({ id: e.id, len: e.len })) ?? []`,
      );
      console.log(`  ${FIELD}'s ends: ${JSON.stringify(ends)}`);
      const end = ends.find((e) => e.id.startsWith(F.end))?.id ?? ends[0]?.id;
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
      await app.stepDone(`en finale à ${(left / 1000).toFixed(2)} km du seuil`);

      await app.step("le film image par image");
      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R });
      await D.program([
        {
          kind: "flyby",
          lead: 3,
          side: -120,
          up: 4,
          ground: true,
          frame: 0.42,
          shake: 0.08,
          hold: F.holds.flyby,
          label: "the final, a long lens from under its path",
        },
        { kind: "own", mount: "passenger", hold: F.holds.passenger, label: "the passenger's window: the coast, the city" },
        {
          kind: "cockpit",
          yaw: 0,
          pitch: [-9, -6],
          fov: [62, 56],
          hold: F.holds.cockpit,
          label: "the cockpit: the screens, the runway ahead",
        },
        {
          kind: "chase",
          back: 48,
          up: -7,
          bank: 0.2,
          lag: 0.25,
          ahead: 200,
          fov: 50,
          shake: 0.2,
          hold: F.holds.chase,
          label: "chased from under: the gear, the flaps",
        },
        // (the camera on the grass 70 m left of the axis where the jet will touch — `touchLead` s on along its path —, the director's:
        // its lens on the jet each frame, zooming to hold it. Run 2's — the game's tower on a fixed place, 3 Dec 2026 — filmed the
        // sunset and the trees at the touch, the jet out of its frame: Sam, « on doit TOUJOURS voir » the craft)
        {
          kind: "flyby",
          lead: F.touchLead,
          side: -70,
          up: 2,
          ground: true,
          frame: 0.3,
          shake: 0.04,
          hold: 99,
          label: "the touch, from the grass",
        },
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
      const kernels = promoKernels(cuts); // every kernel compiled, the frames held for them, the data given up on (Sam, 3 Dec 2026)
      console.log(kernels.line);
      expect(kernels.failed).toEqual([]);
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
    },
    LIMIT,
  );
});
