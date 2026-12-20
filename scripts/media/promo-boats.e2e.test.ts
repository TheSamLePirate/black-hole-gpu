import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { geodeticToCart, WGS84_A, WGS84_F } from "../../src/system/ellipsoid";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, lookFrom } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";

// tool-media · « Boats, Phares et Airliners » (Sam, 20 Dec 2026: « Golden hour, temps clair. Vue caméra libre, un seul plan où on suit un
// bateau (un gros), travelling + rotation, puis on s'approche d'un phare, puis on va suivre un avion de ligne. "This is Earth" and it is
// full of life »). One shot, the free camera alone, no craft: off the Gironde's mouth at golden hour, a 300 m container ship coming in by
// the Passe de l'Ouest (a pilot boat beside it), circled as it goes; the eye leaves it over the water for Cordouan, the king of
// lighthouses (the game's heritage tower), turns about it with two sailing boats by; then rises 2 km to an easyJet A320 climbing out of
// Bordeaux towards the setting sun, joins it, turns about it and lets it go into the sunset.
// The traffic is made up as AIS and ADS-B would report it (`camera.traffic` replaced, the live feed set aside), on straight lines, its clock
// the film's — so the camera, computed here from the same lines, is where the drawn ship and airliner are (checked against
// `__bh.film.subject` at each still and every second of the film, within a few metres).
//   PROMO_BOATS_FROM, PROMO_BOATS_TO [s]: the film's window (two machines share the shot: 0–48 and 48–96, joined at the cut).
//   PROMO_BOATS_STILLS ("5,20,…"): no film — one still a time, the scene settled (the composition checked fast).
// Output: remote-results/promo-boats[-<from>-<to>] (frames, film, cuts.json) or remote-results/promo-boats-stills (NN-t.png, poses.json).
// Done when: the film is made, the pipeline raster, the ship and the airliner drawn where the camera looks (≤ 15 m), no data given up
// silently. Duration: ~1.5 s a frame at 1080p HDR10 (≈ 30 min a half on one machine); the stills ~2 min.

const R = promoRender();
if (R.fps === "game") throw Error("Boats requires a fixed frame rate.");
const LIMIT = promoTimeout(10_800_000);
const FILM_S = 96;
const FROM = Number(process.env.PROMO_BOATS_FROM ?? 0);
const TO = Number(process.env.PROMO_BOATS_TO ?? FILM_S);
const STILLS = (process.env.PROMO_BOATS_STILLS ?? "")
  .split(",")
  .map((x) => x.trim())
  .filter(Boolean)
  .map(Number);
if (!(FROM >= 0 && TO > FROM && TO <= FILM_S)) throw Error(`PROMO_BOATS_FROM/TO: 0 ≤ from < to ≤ ${FILM_S}`);
const DIR = STILLS.length ? promoDir("boats-stills") : promoDir(FROM === 0 && TO === FILM_S ? "boats" : `boats-${FROM}-${TO}`);
mkdirSync(DIR, { recursive: true });

/** golden hour off the Gironde, 20 June: the sun ~5° over the sea in the west-north-west at the start */
const GOLD_MS = Date.parse("2026-06-20T19:22:00Z");
/** Cordouan (the heritage tower's place — promo-earth-immense) */
const C = { lat: 45.58632, lon: -1.173325 };
/** the shot's parts for the montage's captions [name, from τ, to τ] */
const SEGMENTS = [
  ["navire", 0, 40],
  ["phare", 40, 62],
  ["avion", 62, FILM_S],
] as const;
/** the traffic's delay (the drawn moment: its clock less this) */
const DELAY = 30;

// ---- the local frame: x east, y north, z over the sea [m] about Cordouan (flat offsets, a few km — the heights over the sea, made over
// the ellipsoid with the geoid there: WGS84)
type V3 = [number, number, number];
const D2R = Math.PI / 180;
const M_LAT = 111_132.954 - 559.822 * Math.cos(2 * C.lat * D2R);
const M_LON = 111_412.84 * Math.cos(C.lat * D2R) - 93.5 * Math.cos(3 * C.lat * D2R);
const geoOf = (p: readonly number[]) => ({ lat: C.lat + p[1]! / M_LAT, lon: C.lon + p[0]! / M_LON, h: p[2]! });
const add = (a: readonly number[], b: readonly number[], k = 1): V3 => [a[0]! + b[0]! * k, a[1]! + b[1]! * k, a[2]! + b[2]! * k];
const mix = (a: readonly number[], b: readonly number[], u: number): V3 => [
  a[0]! + (b[0]! - a[0]!) * u,
  a[1]! + (b[1]! - a[1]!) * u,
  a[2]! + (b[2]! - a[2]!) * u,
];
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** smootherstep over [a, b] */
const ease = (t: number, a: number, b: number) => {
  const u = clamp01((t - a) / (b - a));
  return u * u * u * (u * (u * 6 - 15) + 10);
};
const fwdOf = (hdg: number): V3 => [Math.sin(hdg * D2R), Math.cos(hdg * D2R), 0];
const rightOf = (hdg: number): V3 => [Math.cos(hdg * D2R), -Math.sin(hdg * D2R), 0];

// ---- the traffic: straight lines in the local frame, `at(τ)` the drawn place at the film's time τ [s]
interface Mover {
  /** its place at τ = 0 [m], heading [°], speed over the ground [m/s], climb [m/s] */
  p0: V3;
  hdg: number;
  gs: number;
  vs?: number;
}
const at = (m: Mover, t: number): V3 => add(add(m.p0, fwdOf(m.hdg), m.gs * t), [0, 0, 1], (m.vs ?? 0) * t);

/** the container ship by the Passe de l'Ouest, heading into the estuary: 1.3 km north of Cordouan at its nearest (τ 40) */
const SHIP_HDG = 112;
const SHIP: Mover = { p0: add([0, 1400, 0], fwdOf(SHIP_HDG), -6.2 * 40), hdg: SHIP_HDG, gs: 6.2 };
/** the airliner climbing out of Bordeaux north-west, towards the sun: in the east-south-east sky from the lighthouse at τ 56 */
const PLANE_HDG = 330;
const PLANE: Mover = { p0: add([3000, -1200, 2100], fwdOf(PLANE_HDG), -145 * 56), hdg: PLANE_HDG, gs: 145, vs: 7 };
const ships = [
  { mmsi: 228900001, name: "ATLANTIC AURORA", type: 71, len: 300, beam: 48, m: SHIP },
  // (the pilot boat on its starboard bow — clear of the camera, which turns on the port side)
  {
    mmsi: 228900002,
    name: "PILOTE GIRONDE",
    type: 50,
    len: 18,
    beam: 5.5,
    m: { p0: add(add(SHIP.p0, rightOf(SHIP_HDG), 75), fwdOf(SHIP_HDG), 120), hdg: SHIP_HDG, gs: 6.2 },
  },
  { mmsi: 228900003, name: "CORMORAN", type: 36, len: 12, beam: 3.9, m: { p0: [320, -260, 0], hdg: 205, gs: 2.6 } },
  { mmsi: 228900004, name: "ALIZE", type: 36, len: 11, beam: 3.6, m: { p0: [-520, 380, 0], hdg: 75, gs: 3 } },
  { mmsi: 228900005, name: "MARIE-GALANTE", type: 30, len: 24, beam: 7, m: { p0: [2200, 700, 0], hdg: 250, gs: 4.2 } },
] as const;
const planes = [
  { id: "e2eb01", cs: "EZY93BX", reg: "G-EZWB", type: "A320", m: PLANE },
  // (high over, the Paris–Madrid flow: a white line across the golden sky)
  { id: "e2eb02", cs: "IBE3407", reg: "EC-MXV", type: "A321", m: { p0: [-6000, 14000, 11000] as V3, hdg: 195, gs: 235 } },
] as const;

// ---- the camera at τ: three rigs — about the ship, about the lighthouse, about the airliner — eased one into the next
const TOWER_AIM: V3 = [0, 0, 36];
const A320_LEN = 37.6;
function camAt(t: number) {
  // the ship: a travelling turning from its bow round its port side, closing in and rising (the lighthouse behind it at the end)
  const S = at(SHIP, t);
  const uS = ease(t, 0, 40);
  const a = lerp(-18, -112, uS) * D2R;
  const RS = lerp(430, 235, uS);
  const eyeS = add(add(add(S, fwdOf(SHIP_HDG), RS * Math.cos(a)), rightOf(SHIP_HDG), RS * Math.sin(a)), [0, 0, lerp(11, 62, uS)]);
  const aimS = add(add(S, fwdOf(SHIP_HDG), 25), [0, 0, 20]);
  // the lighthouse: an arc from its north side round by the west, closing in and coming down to the lantern's height
  const uL = ease(t, 36, 66);
  const b = lerp(18, -112, uL) * D2R;
  const RL = lerp(300, 150, uL);
  const eyeL: V3 = [RL * Math.sin(b), RL * Math.cos(b), lerp(70, 26, uL)];
  // the airliner: ahead on its left (the sun behind the eye: lit), round to abeam, then behind it into the sun — let go at the end
  const P = at(PLANE, t);
  const uP = ease(t, 76, 92);
  const ahead = t < 84 ? lerp(110, 10, ease(t, 76, 84)) : lerp(10, -160, ease(t, 84, 92));
  const left = t < 84 ? lerp(55, 90, ease(t, 76, 84)) : lerp(90, 40, ease(t, 84, 92));
  const up = lerp(6, 24, uP);
  // (let go: the eye slowing to a stop from τ 88 — where it would be, held back along the airliner's way)
  const tHeld = t <= 88 ? t : 88 + 4 * (1 - Math.exp(-(t - 88) / 4));
  const Ph = at(PLANE, tHeld);
  const eyeP = add(add(add(Ph, fwdOf(PLANE_HDG), ahead), rightOf(PLANE_HDG), -left), [0, 0, up]);
  // the blends: ship → lighthouse over τ 30–48 (a hop over the water), lighthouse → airliner over τ 58–80
  const w1 = ease(t, 30, 48);
  const w2 = ease(t, 58, 80);
  let eye = mix(mix(eyeS, eyeL, w1), eyeP, w2);
  eye = add(eye, [0, 0, 1], 70 * Math.sin(Math.PI * w1) * (1 - w2));
  // the look: on the ship, swung to the tower a little before the eye arrives, then up to the airliner (found with a long lens)
  const a1 = ease(t, 30, 44);
  const a2 = ease(t, 56, 63);
  const target = mix(mix(aimS, TOWER_AIM, a1), P, a2);
  // the field: wide on the ship and the tower; on the airliner, the lens that keeps it a share of the height as the eye closes in
  const dP = Math.hypot(...P.map((x, i) => x - eye[i]!));
  const share = lerp(0.12, 0.5, clamp01((2600 - dP) / 2450));
  const fovP = Math.min(52, Math.max(4, (2 * Math.atan(A320_LEN / (2 * share * dP))) / D2R));
  const fovS = lerp(38, 44, uS);
  const fov = lerp(lerp(fovS, 40, w1), fovP, a2);
  // (a slight bank as the eye swings — the hop to the tower, the climb to the airliner)
  const roll = 5 * Math.sin(Math.PI * w1) - 4 * Math.sin(Math.PI * w2);
  return { eye, target, fov, roll, ship: S, plane: P };
}

describe.skipIf(!E2E)("Boats, Phares et Airliners · one shot", () => {
  let app: App;
  let geoidN = 0;
  beforeAll(async () => {
    app = await App.boot({ width: R.width, height: R.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  /** the eye set for τ (WGS84: the heights over the sea raised by the geoid there) */
  const place = async (t: number) => {
    const k = camAt(t);
    const g = geoOf(k.eye),
      q = geoOf(k.target);
    const E = geodeticToCart(WGS84_A, WGS84_F, g.lat * D2R, g.lon * D2R, g.h + geoidN) as V3;
    const T = geodeticToCart(WGS84_A, WGS84_F, q.lat * D2R, q.lon * D2R, q.h + geoidN) as V3;
    const l = lookFrom(E, T);
    const ok = await app.js<boolean>(
      `__bh.film.eye(${l.lat}, ${l.lon}, ${l.h}, ${l.heading}, ${l.pitch}, ${k.fov.toFixed(3)}, ${k.roll.toFixed(3)})`,
    );
    if (ok === false) throw Error("__bh.film.eye refused");
    return k;
  };
  /** the scene about the eye complete — the scenery, the tiles, the near meshes, the kernels, the heritage tower when near, the rigged
   *  A320 when near — five frames running (the time running, 120 s at most, said when given up) */
  const settleScene = async (label: string) => {
    const start = Date.now();
    let stable = 0,
      last = "";
    while (stable < 5) {
      if (Date.now() - start > 120_000) {
        console.log(`  ⚠ ${label}: the scene still incomplete after 120 s — ${last}`);
        return;
      }
      await Bun.sleep(250);
      const st = await app.js<{ ok: boolean; why: string }>(`(() => {
        const r = __bh.renderer, s = r.earthScenery.stats(), t = r.earthTiles, L = __bh.lighthouses?.state();
        const tower = (__bh.lighthouses?.near(1)?.[0]?.d ?? 1e9) > 3000 || (L?.heritage ?? 0) > 0;
        const rig = !r.combatOthers.some((o) => o.a320 && !r.ship.has(o.id));
        const ok = tower && rig && (s.status === "ready" || s.status === "altitude") && !s.pending && !t.pending && !t.orthoPending
          && !r.nearMeshes?.stats()?.missing && !r.compilesPending;
        return { ok, why: JSON.stringify({ sc: s.status, scp: s.pending, tiles: t.pending, ortho: t.orthoPending, tower, rig, heritage: L?.heritage, comp: r.compilesPending }) };
      })()`);
      last = st.why;
      stable = st.ok ? stable + 1 : 0;
    }
  };
  /** the traffic's clock at τ (the film's own clock overridden: the drawn moment is τ exactly) */
  const clockTo = (t: number) => app.js(`(() => { window.__boatsT = window.__boatsC0 + ${t}; return 1; })()`);
  /** the drawn ship's and airliner's places against the lines [m] */
  const drift = async (t: number) => {
    const k = camAt(t);
    const s = await app.js<{ a: number[] | null; b: number[] | null }>(
      `(() => ({ a: __bh.film.subject("ais:${ships[0].mmsi}")?.p ?? null, b: __bh.film.subject("trf:${planes[0].id}")?.p ?? null }))()`,
    );
    const ecef = (p: V3) => {
      const g = geoOf(p);
      return geodeticToCart(WGS84_A, WGS84_F, g.lat * D2R, g.lon * D2R, g.h + geoidN);
    };
    const d = (x: number[] | null, p: V3) => (x ? Math.hypot(...x.map((v, i) => v - ecef(p)[i]!)) : Number.NaN);
    return { ship: d(s.a, k.ship), plane: d(s.b, k.plane) };
  };

  test(
    STILLS.length ? `stills at ${STILLS.join(", ")} s` : `${TO - FROM} s of Boats, Phares et Airliners (${FROM}–${TO} s)`,
    async () => {
      await app.scenario(
        `Vidéo promo · Boats, Phares et Airliners, ${STILLS.length ? `images fixes ${STILLS.join(", ")} s` : `${FROM}–${TO} s`} en ${promoLabel(R)}`,
      );
      app.steps(["la caméra seule, l'heure dorée", "le trafic inventé", STILLS.length ? "les images fixes" : "le film image par image"]);

      await app.step("la caméra seule, l'heure dorée");
      await app.js(
        `(() => { Object.assign(__bh.settings, { traffic: true, seaLife: false, trafficDelay: ${DELAY}, volumetricClouds: true, cloudDetail: 'ultra',
          motionBlur: 0, dof: false, earthPipeline: 'raster', wind: 1, ship: false, detailReach: "veryFar", earthScenery: "high", earthOrtho: true,
          earthOverture: true, lighthouses: true, lighthouseBeams: true, autosave: false });
          __bh.gis.flight(true);
          __bh.game.warp(1); __bh.game.setDate(${JSON.stringify(new Date(GOLD_MS + FROM * 1000).toISOString())});
          __bh.game.orbit("earth", { altKm: 400, inc: 51.6 }); __bh.settings.earthClouds = 0.25;
          __bh.game.set("weather", "custom"); __bh.game.set("cloudForm", "cirrus");
          const d = { wxFogTop: 0, wxVisibility: 70000, wxSpeed: 5, wxRain: 0, wxLightning: 0, wx1Base: 1800, wx1Depth: 300, wx1Cover: 4, wx2Cover: 0, wx3Base: 9500, wx3Cover: 18 };
          for (const k in d) __bh.game.set(k, d[k]);
          __bh.freeze(true); __bh.refresh(); return 1; })()`,
      );
      geoidN = await app.js<number>(`__bh.sys.geoid(${C.lat}, ${C.lon})`);
      console.log(`  geoid N at Cordouan: ${geoidN.toFixed(1)} m`);
      await app.settled(60_000);
      await app.stepDone(`l'Artemis en orbite, caché · N ${geoidN.toFixed(1)} m`);

      await app.step("le trafic inventé");
      // (the reports every 5 s from 5 min before the film to 2 min after it — a way known whatever the moment drawn; times on the clock
      // set below: report τ at C0 − DELAY + τ)
      const report = (t: number) => {
        const sh = ships.map((s) => {
          const g = geoOf(at(s.m, t));
          return {
            mmsi: s.mmsi,
            name: s.name,
            type: s.type,
            len: s.len,
            beam: s.beam,
            dest: "FR BOD",
            sog: s.m.gs,
            cog: s.m.hdg,
            hdg: s.m.hdg,
            lat: g.lat,
            lon: g.lon,
            t,
          };
        });
        const pl = planes.map((p) => {
          const g = geoOf(at(p.m, t));
          return {
            id: p.id,
            cs: p.cs,
            reg: p.reg,
            type: p.type,
            cat: "A3",
            lat: g.lat,
            lon: g.lon,
            alt: g.h + geoidN,
            gs: p.m.gs,
            trk: p.m.hdg,
            hdg: p.m.hdg,
            vs: "vs" in p.m ? (p.m.vs ?? 0) : 0,
            roll: 0,
            gnd: false,
            t,
            src: "adsb.lol",
          };
        });
        return { sh, pl };
      };
      const times: number[] = [];
      for (let t = -300; t <= FILM_S + 120; t += 5) times.push(t);
      const reports = times.map(report);
      const n = await app.js<number>(`(() => {
        const R = ${JSON.stringify(reports)};
        window.__boatsC0 = 1_900_000_000;
        window.__boatsT = window.__boatsC0 + ${FROM};
        const T0 = window.__boatsC0 - ${DELAY};
        const planes = new Map(), ships = new Map();
        for (const r of R) {
          for (const p of r.pl) { const q = { ...p, t: T0 + p.t }; const h = planes.get(p.id) ?? { hist: [], heard: 1e12 }; h.hist.push(q); planes.set(p.id, h); }
          for (const s of r.sh) { const q = { ...s, t: T0 + s.t }; const h = ships.get(s.mmsi) ?? { hist: [] }; h.hist.push(q); ships.set(s.mmsi, h); }
        }
        for (const h of planes.values()) { h.p = h.hist.at(-1); h.prev = h.hist.at(-2); }
        for (const h of ships.values()) h.s = h.hist.at(-1);
        __bh.camera.traffic = { planes, ships, status: "live", credit: {}, attribution: [], focus: null, asks: { air: 0, sea: 0, trace: 0 } };
        __bh.camera.trafficClock = () => window.__boatsT;
        return planes.size + ships.size; })()`);
      expect(n).toBe(ships.length + planes.length);
      await app.stepDone(`${ships.length} navires, ${planes.length} avions, ${times.length} positions chacun`);

      if (STILLS.length) {
        await app.step("les images fixes");
        const out: Record<string, unknown>[] = [];
        for (const [i, t] of STILLS.entries()) {
          await app.js(
            `(() => { __bh.game.setDate(${JSON.stringify(new Date(GOLD_MS + t * 1000).toISOString())}); __bh.freeze(true); return 1; })()`,
          );
          await clockTo(t);
          await place(t);
          await app.js(`(() => { __bh.freeze(false); return 1; })()`);
          try {
            await app.dataSettled(`τ ${t}`, { maxMs: 90_000 });
          } catch (e) {
            console.log(`  ⚠ ${String(e)}`);
          }
          await settleScene(`τ ${t}`);
          await app.js(`(() => { __bh.freeze(true); return 1; })()`);
          await clockTo(t);
          const k = await place(t);
          await Bun.sleep(1500);
          const f = `${DIR}/${String(i).padStart(2, "0")}-${t}.png`;
          await app.shot(f);
          const d = await drift(t);
          const sun = await app.js<number>(`__bh.lighthouses?.state()?.sunAlt ?? NaN`);
          const pipe = await app.js<string>(`String(__bh.renderer.earthPipelineNow(__bh.settings))`);
          if (process.env.PROMO_BOATS_DEBUG)
            console.log(
              await app.js<string>(`JSON.stringify({ others: __bh.renderer.combatOthers.filter((o) => o.traffic).map((o) => ({ id: o.id, d: Math.round(Math.hypot(...o.rel)), hidden: o.hidden, has: __bh.renderer.ship.has?.(o.id), alt: o.alt?.id, rigVis: __bh.renderer.trafficRigVisible(o, __bh.settings) })),
                draws: __bh.renderer.ship.lastDraws?.map((x) => ({ id: x.id, d: Math.round(x.d), r: +x.r.toFixed(2), tris: x.tris })) })`),
            );
          out.push({ t, eye: k.eye.map(Math.round), fov: +k.fov.toFixed(1), drift: d, sun, pipe });
          console.log(
            `  τ ${t}: ${f} · fov ${k.fov.toFixed(1)}° · drift ship ${d.ship.toFixed(1)} m plane ${d.plane.toFixed(1)} m · sun ${sun.toFixed(1)}°`,
          );
        }
        writeFileSync(join(DIR, "poses.json"), `${JSON.stringify(out, null, 1)}\n`);
        await app.stepDone(`${STILLS.length} images`);
        return;
      }

      await app.step("le film image par image");
      // (the window's heavy moments made once before the film — Cordouan's heritage tower, the rigged A320 near the eye: the first time
      // the rigged airliner was asked, a still showed the sky without it), then the first frame's scene: its data, its kernels
      for (const t of [44, 81, FROM].filter((t) => t >= FROM && t <= TO)) {
        await clockTo(t);
        await place(t);
        await app.js(`(() => { __bh.freeze(false); return 1; })()`);
        await app.dataSettled(`τ ${t}`, { maxMs: 120_000 }).catch((e) => console.log(`  ⚠ ${String(e)}`));
        await settleScene(`τ ${t}`);
        await app.js(`(() => { __bh.freeze(true); return 1; })()`);
      }
      await app.js(
        `(() => { __bh.freeze(true); __bh.game.setDate(${JSON.stringify(new Date(GOLD_MS + FROM * 1000).toISOString())}); return 1; })()`,
      );
      const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R, audio: true, shutter: 0.4 });
      // (the film's own traffic clock replaced again by ours — τ exactly)
      await app.js(`(() => { __bh.camera.trafficClock = () => window.__boatsT; return 1; })()`);
      await D.play({ kind: "free", hold: TO - FROM, label: "boats · one shot", preroll: 0 });
      const drifts: { t: number; ship: number; plane: number }[] = [];
      await D.roll(TO - FROM, async (tf) => {
        // (the frame about to be drawn shows τ: the step's time added — the clock and the eye set for it)
        const t = FROM + tf + 1 / D.fps;
        await clockTo(t);
        await place(t);
        if (Math.abs(tf - Math.round(tf)) < 1e-6) {
          const d = await drift(t);
          drifts.push({ t, ...d });
          if (Math.round(tf) % 4 === 0)
            console.log(`  τ ${t.toFixed(2)} · drift ship ${d.ship.toFixed(1)} m plane ${d.plane.toFixed(1)} m`);
        }
      });
      const film = await D.stop();
      writeFileSync(join(DIR, "drift.json"), `${JSON.stringify(drifts)}\n`);
      // (the montage's parts — this-is-earth-montage.ts --film boats —: frame k shows τ = FROM + k/fps; a window that does not start
      // the film leaves out its first second, filmed only to fill the image's history at the join)
      const lo = FROM === 0 ? 0 : FROM + 1;
      const parts = SEGMENTS.map(([name, a, b]) => [name, Math.max(a, lo), Math.min(b, TO)] as const)
        .filter(([, a, b]) => b > a)
        .map(([name, a, b]) => {
          const f0 = Math.round((a - FROM) * D.fps) + 1,
            f1 = Math.round((b - FROM) * D.fps);
          return { name: `${name}-${FROM}`, frames: [f0, Math.round((f0 + f1) / 2), f1] };
        });
      writeFileSync(join(DIR, "shots.json"), `${JSON.stringify({ shots: parts, fps: D.fps }, null, 1)}\n`);
      console.log(`  film: ${film}`);
      expect(film).toBeTruthy();
      // (the ship drawn where the camera looks while it is filmed, the airliner while it is)
      const bad = drifts.filter((d) => (d.t < 46 && d.ship > 15) || (d.t > 60 && d.plane > 15));
      expect(bad).toEqual([]);
      await app.stepDone(`film ${film}`);
    },
    LIMIT,
  );
});
