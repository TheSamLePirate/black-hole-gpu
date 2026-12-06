import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type Shot } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender } from "../../tests/e2e/lib/promo-settings";

// The bridges clip (docs/PLAN-VIDEOS-PROMO.md PV4-7 — Sam, 2 Dec 2026: « aussi des vues des ponts exceptionnels de France »; « plus
// cinématographiques … faut que ça déchire ! »): an F-35A under two of France's great bridges at a July evening's golden hour, filmed
// frame by frame, its sound taped:
//   the Millau viaduct — along the Tarn's valley, westward, under its deck between piers P3 and P4 (342 m apart), its height chosen by
//   the relief (for each span and heading the path's highest ground; the lowest kept, + 55 m) and kept under the deck (its level from the two plateaus' ground at its
//   ends — bridge-catalogue.ts « from one plateau to the other »):
//     1. behind the jet, the viaduct beyond it (`poi`);
//     2. the cockpit: the viaduct growing ahead, the look rising to the deck;
//     3. an eye at its height beyond the deck, looking back: the jet coming at it under the deck (`flyby`);
//     4. out the other side: the pull-up on the afterburner, chased close, rolling;
//   — a cut in place and time: the Pont de Normandie, 25 m over the Seine's estuary, westward under its main span (856 m) —
//     5. behind the jet, the bridge beyond it (`poi`);
//     6. a low chase, wide, shaken: under the deck;
//     7. out the other side: the pull-up on the afterburner, from an eye on the water ahead looking back — the bridge behind it.
// The cuts on the flight's place (how far from the bridge's line), not on a clock. The scene's data not waited for (a test's film —
// PROMO_WAIT=1 or PROMO_FULL=1 waits).
//
// Each second: its height over the sea, its speed, the place, the shot filmed. Done when: PROMO_S × 24 frames captured (else 34 s), the
// jet under each deck where it crosses its line (lower than the deck), nothing lost or paused, the sound as long as the film.
// Duration: ~6 min (kerr-mini).

const SECONDS = Number(process.env.PROMO_S ?? 34);
/** (3 Dec 2026 — PROBLEMES « Millau : taches sombres », « Normandie : pylône pas entier ») PROMO_PROBE_IDS=10.4,20.33: at those times of
 *  the film, what each pixel of the frame is (renderer.surfaceAt over a 64 × 36 grid: a map of its kinds, each kind's distances) */
const PROBE_IDS = (process.env.PROMO_PROBE_IDS ?? "").split(",").filter(Boolean).map(Number);
/** (3 Dec 2026) PROMO_PROBE_TRAILS=1: the trails, vapour and smoke (ship.ts debugSkip "trails") left out of the frames from each probe
 *  time to 0.5 s after it — the frames before and after it the A/B */
const PROBE_TRAILS = process.env.PROMO_PROBE_TRAILS === "1";
/** (3 Dec 2026, Sam: « refais cet e2e avec temps nuageux ») PROMO_WEATHER=cloudy (any weather.ts preset): the film's weather, its
 *  clouds drawn (earthClouds 1) — "fair" and a clear sky by default */
const WEATHER = process.env.PROMO_WEATHER ?? "fair";
/** (3 Dec 2026 — PROBLEMES « Millau : taches sombres ») PROMO_SILHOUETTES=0: the IGN's far overground (earthIgnSilhouettes, MNS − MNT,
 *  which holds the viaduct's deck) left out — the A/B of the dark band under the deck */
const SILHOUETTES = process.env.PROMO_SILHOUETTES !== "0";
const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("bridges");
mkdirSync(DIR, { recursive: true });
/** the Millau viaduct: its seven piers and its ends (the plateaus) — bridge-catalogue.ts —; the path through one of its spans, its heading
 *  chosen by the relief (run 1, 2 Dec 2026: due west between P3 and P4 crossed a hill at 546 m, the deck at 629) */
const MILLAU = {
  lat: 44.0785,
  lon: 3.0226,
  piers: [
    [44.0709, 3.0241],
    [44.0739, 3.0237],
    [44.077, 3.0229],
    [44.08, 3.0224],
    [44.0831, 3.022],
    [44.0861, 3.0216],
    [44.0891, 3.0213],
  ],
  ends: [[44.06907, 3.02434] as const, [44.09093, 3.02112] as const],
};
/** the path's length before its crossing and after it, looked over [m] */
const BEFORE_M = 2400;
const AFTER_M = 1200;
/** the Pont de Normandie: its main span's middle (pylons 49.42841 / 49.43611 at ~0.274°), its deck 59 m over the Seine at the crest */
const NORMANDIE = { lat: 49.4322, lon: 0.2741, deck: 59, startLon: 0.3, msl: 25 };
const SPD = 200;
/** when the film cuts from Millau to Normandie [s] */
const CUT_S = 17;

describe.skipIf(!E2E)("the bridges clip — an F-35A under Millau and the Pont de Normandie", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(`${SECONDS} s under Millau and the Pont de Normandie`, async () => {
    await app.scenario(`Vidéo promo · PV4-7 · ponts de France, Millau et Normandie, ${SECONDS} s en ${promoLabel(R)}`);
    app.steps(["le F-35 dans la vallée du Tarn", "le film image par image", "le son", "le bilan"]);

    await app.step("le F-35 dans la vallée du Tarn");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", f35Variant: "A", flightMode: "plane", traffic: false, weather: ${JSON.stringify(WEATHER)}, wind: 1, wingmen: 0, earthClouds: ${WEATHER === "fair" ? 0 : 1}, earthIgnSilhouettes: ${SILHOUETTES}, sound: true, f35Vapour: true, f35AutoProtect: false }); __bh.game.setDate("2026-07-10T18:35:00Z"); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await app.js(
      `(() => { __bh.game.flyAt(${MILLAU.lat}, ${MILLAU.lon + 0.02}, 900, 270, 150); __bh.step(1 / 30); __bh.freeze(true); return 1; })()`,
    );
    await app.settled(60_000);
    // (the deck's level — the plateaus' ground at its two ends, over the sea; straight between them —; then each span's middle and each
    // heading toward the west's half (the sun ahead or aside), the path's highest ground ±80 m off it from BEFORE_M before the crossing
    // to AFTER_M after: the lowest kept, flown 55 m over it)
    type Plan = { deck: number; ridge: number; msl: number; lat: number; lon: number; hdg: number; start: [number, number] };
    const plan = await app.js<Plan>(`(() => { const S = __bh.sys, D = Math.PI / 180, H = (la, lo) => S.groundAt(la, lo) - S.geoid(la, lo);
      const deck = (${JSON.stringify(MILLAU.ends)}).map(([la, lo]) => H(la, lo)).reduce((a, b) => a + b, 0) / 2;
      const P = ${JSON.stringify(MILLAU.piers)};
      const at = (la, lo, h, s, x) => { const c = Math.cos(la * D); return [la + (Math.cos(h) * s - Math.sin(h) * x) / 111320, lo + (Math.sin(h) * s + Math.cos(h) * x) / (111320 * c)]; };
      let best = null;
      for (let k = 0; k + 1 < P.length; k++) {
        const la = (P[k][0] + P[k + 1][0]) / 2, lo = (P[k][1] + P[k + 1][1]) / 2;
        for (let hd = 190; hd <= 350; hd += 5) {
          const h = hd * D;
          let ridge = -1e9;
          for (let s = -${BEFORE_M}; s <= ${AFTER_M}; s += 50) for (const x of [-80, 0, 80]) { const q = at(la, lo, h, s, x); ridge = Math.max(ridge, H(q[0], q[1])); }
          if (!best || ridge < best.ridge) best = { deck, ridge, msl: Math.round(ridge + 55), lat: la, lon: lo, hdg: hd, start: at(la, lo, h, -${BEFORE_M}, 0) };
        }
      }
      return best; })()`);
    console.log(`  Millau: ${JSON.stringify(plan)}`);
    // (under the deck — its girder 4.2 m deep — by 40 m at least)
    expect(plan.msl).toBeLessThan(plan.deck - 45);
    const ML = { lat: plan.lat, lon: plan.lon, hdg: plan.hdg };
    const NL = { lat: NORMANDIE.lat, lon: NORMANDIE.lon, hdg: 270 };
    const place = (lat: number, lon: number, msl: number, hdg: number) =>
      app.js<string>(
        // (flyAt takes its height over the ground — run 2, 2 Dec 2026: 536 given, 994 m over the sea, the deck crossed over; the ground
        // there over the sea taken off — `groundAt` is over the ellipsoid, the geoid's N back —, the holds then at `msl` over the sea)
        `(() => { const agl = Math.max(10, ${msl} - (__bh.sys.groundAt(${lat}, ${lon}) - __bh.sys.geoid(${lat}, ${lon})));
        __bh.game.flyAt(${lat}, ${lon}, agl, ${hdg}, ${SPD}); const c = __bh.camera; c.airFlight.cfg.flaps = 0; c.gearDown = false; c.gearExt = 0;
        c.brk = null; c.jetModes.bankMax = undefined; if (c.jetModes.ab) c.jetToggle("ab");
        for (let i = 0; i < 6; i++) __bh.step(1 / 30); __bh.freeze(true);
        return c.apSet({ ap: true, athr: true, alt: ${msl}, hdg: ${(hdg * Math.PI) / 180}, spd: ${SPD} }); })()`,
      );
    const said = await place(plan.start[0], plan.start[1], plan.msl, plan.hdg);
    await app.settled(60_000);
    await app.stepDone(`pont à ${plan.deck.toFixed(0)} m, vallée ${plan.ridge.toFixed(0)} m, vol à ${plan.msl} m · ${said}`);

    await app.step("le film image par image");
    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ ...R });
    const bridge = (b: { lat: number; lon: number }, h: number) => ({ lat: b.lat, lon: b.lon, h });
    await D.program([
      {
        kind: "poi",
        at: bridge(ML, plan.deck - 20),
        yaw: [18, 32],
        pitch: [5, 9],
        dist: [55, 42],
        aim: 0.55,
        fovMax: 62,
        hold: 99,
        label: "Millau ahead",
      },
    ]);
    type Ev = { alt: number | null; gs: number | null; lat: number; lon: number };
    const EV = `(() => { const g = __bh.camera.geoNow(); return { alt: g?.alt ?? null, gs: g?.gs ?? null, lat: g?.lat ?? 0, lon: g?.lon ?? 0 }; })()`;
    let phase: "m-ahead" | "m-pass" | "m-cockpit" | "m-out" | "n-water" | "n-chase" | "n-out" = "m-ahead";
    let at = 0;
    const marks: { t: number; what: string }[] = [];
    const cut = async (t: number, what: string, s: Shot) => {
      marks.push({ t, what });
      at = t;
      console.log(`  ✂ ${t.toFixed(2)} s · ${what}`);
      await D.play(s);
    };
    // (the metres still to fly along the path to a bridge's crossing: + before it)
    const toGo = (e: Ev, L: { lat: number; lon: number; hdg: number }) => {
      const D = Math.PI / 180,
        dn = (L.lat - e.lat) * 111320,
        de = (L.lon - e.lon) * 111320 * Math.cos(L.lat * D);
      return dn * Math.cos(L.hdg * D) + de * Math.sin(L.hdg * D);
    };
    const under: { millau: number | null; normandie: number | null } = { millau: null, normandie: null };
    const checks: { t: number; alt: number | null; lost: string | null; animate: boolean }[] = [];
    let last: Ev | null = null;
    const pull = `(() => { const c = __bh.camera; c.apSet({ alt: 2500 }); if (!c.jetModes.ab) c.jetToggle("ab"); return 1; })()`;
    await D.roll(SECONDS, async (t) => {
      if (PROBE_TRAILS) {
        const off = PROBE_IDS.some((p) => t >= p - 1 / 48 && t < p + 0.5);
        await app.js(`(() => { const k = __bh.renderer.ship.debugSkip; ${off ? `k.add("trails")` : `k.delete("trails")`}; return 1; })()`);
      }
      if (PROBE_IDS.some((p) => Math.abs(p - t) < 1 / 48)) {
        const ids = await app.js<{ counts: Record<string, number>; far: Record<string, number[]>; map: string[] }>(`(async () => {
          const counts = {}, far = {}, map = [], ch = { none: " ", ground: ".", tree: "t", building: "B", box: "X", bridge: "=", bridgeMesh: "M", turbine: "T", pylon: "P", cloud: "c" };
          for (let j = 0; j < 36; j++) { let row = "";
            for (let i = 0; i < 64; i++) { const s = await __bh.renderer.surfaceAt((i + 0.5) / 64, (j + 0.5) / 36); const k = s?.kind ?? "?";
              counts[k] = (counts[k] ?? 0) + 1; row += ch[k] ?? "?"; if (s && k !== "none") (far[k] ??= []).push(Math.round(s.nearest ?? -1)); }
            map.push(row); }
          for (const k in far) { const a = far[k].sort((x, y) => x - y); far[k] = [a[0], a[a.length >> 1], a[a.length - 1]]; }
          return { counts, far, map }; })()`);
        console.log(`  🔬 ${t.toFixed(2)} s kinds ${JSON.stringify(ids.counts)} · distances min/median/max ${JSON.stringify(ids.far)}`);
        for (const r of ids.map) console.log(`  |${r}|`);
        // (the near scene then: built where, how far, the catalogue's bridges in it — the Normandie's deck and pylon legs were missing)
        const sc =
          await app.js(`(() => { const s = __bh.renderer.earthScenery.stats(); return { status: s.status, quick: s.quick, pending: s.pending,
          lat: s.lat, lon: s.lon, notable: s.notableBridges, budget: s.budgetLimited, err: s.surveyError, box: __bh.renderer.earthScenery.drawnBox() }; })()`);
        console.log(`  🔬 scene ${JSON.stringify(sc)}`);
        // (the packed scene's solids up each of Normandie's pylons — the contact's own query, the drawn geometry's: a column a place
        // across the axis (−13…+13 m east of the pylon), a character a 5 m step from 0 to 230 m over the ellipsoid: # a solid, . none)
        const cols = await app.js<string[]>(`(() => { const c = __bh.renderer.earthScenery.contact; if (!c) return ["no contact"];
          const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), D = Math.PI / 180;
          const ecef = (lat, lon, h) => { const a = lat * D, b = lon * D, n = A / Math.sqrt(1 - E2 * Math.sin(a) ** 2);
            return [(n + h) * Math.cos(a) * Math.cos(b), (n + h) * Math.cos(a) * Math.sin(b), (n * (1 - E2) + h) * Math.sin(a)]; };
          const out = [];
          for (const [name, lat, lon] of [["south", 49.42841, 0.27457], ["north", 49.43611, 0.27349], ["mid", 49.43226, 0.27403]])
            for (const e of [-13, -8, 0, 8, 13]) { let s = "";
              for (let h = 0; h <= 230; h += 5) s += c.at(ecef(lat, lon + e / (111320 * Math.cos(lat * D)), h), 1.5, 1, 0.25).blocked ? "#" : ".";
              out.push(name + " " + String(e).padStart(3) + " m " + s); }
          return out; })()`);
        for (const r of cols) console.log(`  🔬 ${r}`);
      }
      const e = await app.js<Ev>(EV);
      // (its height where it crosses a bridge's line)
      if (last) {
        if (under.millau === null && toGo(last, ML) > 0 && toGo(e, ML) <= 0 && phase.startsWith("m")) under.millau = e.alt;
        if (under.normandie === null && toGo(last, NL) > 0 && toGo(e, NL) <= 0 && phase.startsWith("n")) under.normandie = e.alt;
      }
      last = e;
      const dm = toGo(e, ML),
        dn = toGo(e, NL);
      if (phase === "m-ahead" && dm < 1150) {
        phase = "m-cockpit";
        // (the cockpit first: the viaduct growing ahead, the look rising to the deck)
        await cut(t, "Millau: the cockpit, the deck ahead", {
          kind: "cockpit",
          yaw: 0,
          pitch: [2, 16],
          fov: [70, 76],
          hold: 99,
          label: "the deck coming",
        });
      } else if (phase === "m-cockpit" && dm < 450) {
        phase = "m-pass";
        // (then an eye at its height ~240 m beyond the deck, looking back: the jet coming under the deck at it, the piers about it —
        // run 3's eye on the valley floor held the jet against the sky alone; runs 4–5 — the eye 240 m beyond, its lens set by the
        // jet's share — had the deck ~25° up, out of the frame until the jet was under it: the eye ~450 m beyond the deck, 10 m
        // under the jet's line, a fixed lens — the deck ~12° up, spanning the frame's top all through)
        await cut(t, "Millau: under the deck, from beyond it", {
          kind: "flyby",
          lead: 4.6,
          side: -25,
          up: -10,
          fov: 48,
          shake: 0.08,
          preroll: 0,
          hold: 99,
          label: "under the deck, coming at us",
        });
      } else if (phase === "m-pass" && dm < -480) {
        phase = "m-out";
        await app.js(pull);
        await cut(t, "Millau: the pull-up, chased", {
          kind: "chase",
          back: 22,
          up: 2,
          bank: 0.9,
          lag: 0.3,
          ahead: 60,
          fov: 62,
          shake: 0.6,
          preroll: 0,
          hold: 99,
          label: "out the other side: the pull-up",
        });
      } else if (phase === "m-out" && t >= CUT_S) {
        phase = "n-water";
        // (a cut in place and time: the Seine's estuary, the sun lower)
        await app.js(`(() => { __bh.game.setDate("2026-07-10T19:25:00Z"); return 1; })()`);
        console.log(`  ${await place(NORMANDIE.lat, NORMANDIE.startLon, NORMANDIE.msl, 270)}`);
        // (behind the jet the bridge beyond it, as at Millau — run 2's fly-by off its side held it against the sky alone)
        await cut(t, "Normandie: the bridge ahead", {
          kind: "poi",
          at: bridge(NORMANDIE, NORMANDIE.deck),
          yaw: [16, 26],
          pitch: [3, 5],
          dist: [45, 34],
          aim: 0.5,
          fovMax: 62,
          preroll: 0,
          hold: 99,
          label: "the estuary, the bridge ahead",
        });
      } else if (phase === "n-water" && t - at > 3.2) {
        phase = "n-chase";
        await cut(t, "Normandie: a low chase under the deck", {
          kind: "chase",
          back: 20,
          up: 2.5,
          bank: 0.2,
          lag: 0.25,
          ahead: 160,
          fov: 66,
          shake: 0.6,
          preroll: 0,
          hold: 99,
          label: "under the Pont de Normandie",
        });
      } else if (phase === "n-chase" && dn < -300) {
        phase = "n-out";
        await app.js(pull);
        // (an eye on the water ahead looking back: the jet climbing, the bridge behind it — run 2's poi lost the bridge, too far)
        await cut(t, "Normandie: the pull-up, the bridge behind", {
          kind: "flyby",
          lead: 3.2,
          side: -25,
          up: 4,
          ground: true,
          fov: 40,
          frame: 0.3,
          shake: 0.1,
          preroll: 0,
          hold: 99,
          label: "the pull-up, the bridge behind",
        });
      }
      if (Math.abs(t - Math.round(t)) > 1e-6) return;
      const c = await app.js<{ lost: string | null; animate: boolean }>(
        `(() => ({ lost: document.querySelector(".craft-lost")?.textContent ?? null, animate: !!__bh.settings.animate }))()`,
      );
      checks.push({ t, alt: e.alt, ...c });
      console.log(
        `  t ${t} s · ${e.alt?.toFixed(0)} m · ${e.gs?.toFixed(0)} m/s · Millau ${dm.toFixed(0)} m · Normandie ${(dn / 1000).toFixed(1)} km · ${phase}${c.lost ? ` · LOST: ${c.lost}` : ""}`,
      );
    });
    console.log(`  under the decks: ${JSON.stringify(under)}`);
    for (const [i, f] of [0.06, 0.2, 0.32, 0.45, 0.6, 0.75, 0.9].map((x) => [x, Math.max(1, Math.round(x * SECONDS * D.fps))] as const))
      writeFileSync(join(DIR, `frame-${i}.png`), readFileSync(join(DIR, "frames", `${String(f).padStart(5, "0")}.png`)));
    writeFileSync(join(DIR, "marks.json"), `${JSON.stringify({ marks, under, plan }, null, 1)}\n`);
    await app.stepDone(
      `${SECONDS * D.fps} images · sous Millau à ${under.millau?.toFixed(0)} m · sous Normandie à ${under.normandie?.toFixed(0)} m`,
    );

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
    // (under each deck where it crossed its line)
    expect(under.millau).not.toBeNull();
    expect(under.millau!).toBeLessThan(plan.deck - 10);
    // (Normandie's deck crossed ~26 s in: a shorter film — PROMO_S=14, Millau alone — never reaches it)
    if (SECONDS >= 30) {
      expect(under.normandie).not.toBeNull();
      expect(under.normandie!).toBeLessThan(NORMANDIE.deck - 15);
    }
    expect(film).toBeTruthy();
    await app.stepDone(`${film} · ${cuts.renderMs.median} ms une image (médiane)`);
  }, 1_800_000);
});
