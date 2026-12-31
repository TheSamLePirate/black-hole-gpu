import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";
import { type At, holdOf, type Shore, SIZE_TAKES, SKIES, TAKES, type Take } from "./mer-film";
import { sideBySide } from "./mer-resolution";

// « KERR — Le bord de mer » (docs/VIDEOS-PROMO.md §16 — Sam, 29 Dec 2026) — class: tool-media. The shots of mer-film.ts filmed frame by frame: the
// shore found where the game reads it, the Sun put at the height asked, the sky, the swell, the ships, the helicopter on its autopilot (its own flight,
// nothing on rails), then the film's own camera. Duration: ~5 min a shot on kerr-mini, its loading included.
//   PROMO_MER=aube,raz    some shots (all by default)
//   PROMO_MER_SPAN=0.1    each shot's camera played over that share of its time: its framing seen fast (a scouting, not a film)
//   PROMO_MER_SIZES=0.6,0.75   each of the SIZE_TAKES (PROMO_MER: one of them) filmed once a size of the near sea's own image, from the same second of
//                         the same swell, at the game's own settings and 1440 × 810; the images a second first, the game running; then the sizes side
//                         by side (mer-resolution.ts), each one's share written in the picture
// Output: remote-results/promo-mer (film, film.wav, cuts.json, shots.json, stills/: the first, middle and last frame of each shot).
// Done when: every shot filmed whole, the near sea drawn where it is asked, no helicopter lost, no setting drifted, no kernel failed, no page error.
const R = promoRender();
const SPAN = Number(process.env.PROMO_MER_SPAN ?? 1);
const SIZES = process.env.PROMO_MER_SIZES?.split(",").map(Number) ?? [];
if (SIZES.some((x) => ![0.6, 0.75, 1].includes(x))) throw new Error("PROMO_MER_SIZES: 0.6, 0.75, 1");
const OF: Take[] = SIZES.length ? SIZE_TAKES : TAKES;
if (SIZES.length) Object.assign(R, { width: 1440, height: 810, scale: 1 });
const asked = process.env.PROMO_MER?.split(",") ?? OF.map((t) => t.name);
for (const n of asked)
  if (!OF.some((t) => t.name === n)) throw new Error(`PROMO_MER: no shot « ${n} » (${OF.map((t) => t.name).join(", ")})`);
const LIST: (Take & { size?: number })[] = asked
  .map((n) => OF.find((t) => t.name === n)!)
  .flatMap((t) => (SIZES.length ? SIZES.map((size) => ({ ...t, name: `${t.name}-${size * 100}`, size })) : [t]));
const D2R = Math.PI / 180;

/** the Sun's bearing and height [°] there and then (low precision: some hundredths of a degree) */
function sunAt(lat: number, lon: number, ms: number): { az: number; el: number } {
  const n = ms / 86_400_000 + 2440587.5 - 2451545;
  const L = 280.46 + 0.9856474 * n,
    g = (357.528 + 0.9856003 * n) * D2R;
  const l = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D2R,
    e = (23.439 - 4e-7 * n) * D2R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)),
    dec = Math.asin(Math.sin(e) * Math.sin(l));
  const H = ((280.46061837 + 360.98564736629 * n + lon) % 360) * D2R - ra;
  const el = Math.asin(Math.sin(lat * D2R) * Math.sin(dec) + Math.cos(lat * D2R) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(lat * D2R) - Math.sin(lat * D2R) * Math.cos(H));
  return { az: (((az / D2R) % 360) + 360) % 360, el: el / D2R };
}
/** a flight told along the way to the Sun, `turn` [°] from the open sea's bearing, told from the shore */
function sunward(h: NonNullable<Take["heli"]>, turn: number) {
  const c = Math.cos(turn * D2R),
    s = Math.sin(turn * D2R);
  return { ...h, at: [h.at[0] * c - h.at[1] * s, h.at[0] * s + h.at[1] * c, h.at[2]] as At, turn: h.turn + turn };
}
/** the moment of that local day the Sun stands so high, rising or setting */
function momentOf(t: Take): number {
  const noon = Date.parse(`${t.day}T12:00:00Z`) - (t.place[1] / 15) * 3_600_000;
  let best = noon,
    least = 1e9;
  for (let m = 0; m < 720; m += 0.5) {
    const ms = noon + (t.rise ? -m : m) * 60_000,
      d = Math.abs(sunAt(...t.place, ms).el - t.sun);
    if (d < least) [best, least] = [ms, d];
    else if (least < 0.3 && d > least + 1) break;
  }
  return best;
}

describe.skipIf(!E2E)("Le bord de mer", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: R.width, height: R.height, hash: "scene=game:artemis", lang: "fr", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
    app.steps(LIST.map((t) => t.name));
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  const turns = (n: number) =>
    `(async () => { for (let i = 0; i < ${n}; i++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`;
  /** while a scene is prepared the film holds the game's loop: frames drawn for what loads as it is drawn (the tiles, the coast, the water), on
   *  the wall's clock — the film's stands still, and the near sea reads its ground again some seconds after the last */
  const pump = (on: boolean) =>
    app.js(`(() => { const R = __bh.renderer; clearInterval(window.__pump); window.__pump = 0;
      if (${on}) { window.__film ??= R.film; R.film = null; window.__pump = setInterval(() => __bh.film.converge(1), 40); }
      else if (window.__film) { R.film = window.__film; window.__film = null; } return 1; })()`);
  /** the eye there [m over the sea] */
  const look = (lat: number, lon: number, h: number, heading: number, pitch: number) =>
    app.js(
      `(__bh.viewAt(${lat}, ${lon}, { altM: ${h} + __bh.sys.geoid(${lat}, ${lon}), heading: ${heading}, pitch: ${pitch}, fov: 55 }) ?? null)`,
    );

  /** the water's edge nearest to the place, the open sea's bearing there */
  const shoreOf = async (t: Take) => {
    const [lat, lon] = t.place;
    // (a hill of the coarse relief can hold the eye over the height the near sea is read from: put there again, lower)
    for (const h of [220, 160, 110]) {
      await look(lat, lon, h, 0, -40);
      await app.js(turns(8));
      if (!(await app.js<string>("__bh.renderer.nearSea?.state ?? ''")).includes("high")) break;
    }
    await app
      .dataSettled(`${t.name}: the relief`, { maxMs: 60_000 })
      .catch((e) => console.log(`  (${t.name}: ${String(e).slice(0, 160)})`));
    const got = await app.js<{ lat: number; lon: number; sea: number } | string>(`(async () => {
      const R = __bh.renderer, f = () => new Promise((q) => requestAnimationFrame(q)), D = Math.PI / 180, t0 = performance.now();
      const here = () => { const c = R.nearSea?.coast, w = c?.window; if (!w) return false; const u = ((${lon} * D - c.anchor.lon) * c.anchor.east) / 4 - w.i, v = (-(${lat} * D - c.anchor.lat) * c.anchor.north) / 4 - w.j; return Math.min(u, v, 512 - u, 512 - v) > 180; };
      for (let i = 0; i < 6; i++) { __bh.touch(); await f(); }
      while (performance.now() - t0 < 75000 && !(here() && R.nearSea?.coast?.ready && R.nearSea.stamp === R.earthTiles.stamp && R.nearSea.coast.idle)) { __bh.touch(); await f(); }
      const c = R.nearSea?.coast; if (!c?.ready || !here()) return "no coast read: " + R.nearSea?.state;
      const A = c.anchor, x0 = (${lon} * D - A.lon) * A.east, z0 = -(${lat} * D - A.lat) * A.north; let best = null, least = 1e9;
      for (let dz = -900; dz <= 900; dz += 6) for (let dx = -900; dx <= 900; dx += 6) { const d = Math.hypot(dx, dz); if (d >= least) continue;
        const s = c.toShore(x0 + dx, z0 + dz); if (s > 1 && s < 9) { least = d; best = [x0 + dx, z0 + dz]; } }
      if (!best) return "no shore within 900 m";
      let sea = 0, most = -1; for (let h = 0; h < 360; h += 5) { let w = 0; for (let s = 10; s <= 700; s += 10) { const q = c.toShore(best[0] + Math.sin(h * D) * s, best[1] - Math.cos(h * D) * s); if (q <= 0) break; w += 1 + Math.min(q, 300) / 100; } if (w > most) { most = w; sea = h; } }
      return { lat: (A.lat - best[1] / A.north) / D, lon: (A.lon + best[0] / A.east) / D, sea }; })()`);
    if (typeof got === "string") throw new Error(`${t.name}: ${got}`);
    return { ...got, sea: t.sea ?? got.sea };
  };
  /** the scene of a shot set, its data waited for, the clock held */
  const stage = async (t: Take) => {
    const ms = momentOf(t);
    await app.js(`(() => { __bh.freeze(false); __bh.camera.spectator = null; __bh.camera.carrierClear();
      Object.assign(__bh.settings, { damage: true, sound: true, dof: false, traffic: true, trafficDelay: 0, seaLife: false, autosave: false, tide: "mean", weather: "custom", cloudForm: "cumulus", cloudDetail: "ultra",
        volumetricClouds: true, earthPipeline: "raster", detailReach: "veryFar", earthScenery: "high", earthOrtho: true, earthOverture: true, wind: 1, nearSea: "high", heliAssist: "gtc", heliProtect: true,
        sunShafts: ${t.shafts ?? 100}, exposure: ${t.ev ?? 0}, cabinLight: 0.6 }, ${JSON.stringify(SKIES[t.sky])}${SIZES.length ? `, { nearSea: "medium", nearSeaRes: ${(t as { size?: number }).size}, cloudDetail: "balanced", dynamicResolution: false }` : ""});
      __bh.game.warp(1); __bh.game.setDate(${JSON.stringify(new Date(ms).toISOString())}); __bh.renderer.stage0On = false;
      __bh.camera.traffic = { planes: new Map(), ships: new Map(), status: "live", credit: {}, attribution: [], focus: null, asks: { air: 0, sea: 0, trace: 0 } };
      return 1; })()`);
    const edge = await shoreOf(t);
    // (its coast tells the shore to every shot, those without its water too)
    if (t.far) await app.js('((__bh.settings.nearSea = "off"), 1)');
    const { az, el } = sunAt(edge.lat, edge.lon, ms);
    const a = edge.sea * D2R;
    const at = ([out, along, h]: At) => {
      const e = out * Math.sin(a) + along * Math.cos(a),
        n = out * Math.cos(a) - along * Math.sin(a);
      return {
        lat: edge.lat + n / (111_132.95 - 559.82 * Math.cos(2 * edge.lat * D2R)),
        lon: edge.lon + e / (111_412.84 * Math.cos(edge.lat * D2R)),
        h,
      };
    };
    const shore: Shore = { at, sea: edge.sea, sun: az, sunEl: el };
    const to = (edge.sea + 180 + (t.swell[2] ?? 0)) * D2R;
    // (the ships told as the AIS would, on straight lines through their place at the film's clock when the shot is cut)
    const ships = (t.boats ?? []).map((b, i) => {
      const h = (edge.sea + b.turn) * D2R,
        hdg = (((edge.sea + b.turn) % 360) + 360) % 360;
      const p = at(b.at);
      return {
        mmsi: 228800001 + i,
        name: "",
        type: b.type,
        len: b.len,
        beam: b.beam,
        dest: "",
        sog: b.speed,
        cog: hdg,
        hdg,
        ...{ lat: p.lat, lon: p.lon },
        n: Math.cos(h) * b.speed,
        e: Math.sin(h) * b.speed,
      };
    });
    await app.js(`(() => { __bh.renderer.seaOverride = { wind: { hs: ${Math.min(0.5, t.swell[0] / 2)}, tp: 3.5, to: ${to} }, swell: { hs: ${t.swell[0]}, tp: ${t.swell[1]}, to: ${to} }, source: "marine" };
      __bh.renderer.nearSea?.release?.();
      window.__T ??= 1_900_000_000; window.__shipsAt = (lead) => { const ships = new Map(), T0 = window.__T + lead;
        for (const { n, e, lat, lon, ...s } of ${JSON.stringify(ships)}) { const hist = [];
          for (let k = -40; k <= 40; k++) hist.push({ ...s, lat: lat + (n * 5 * k) / 111132, lon: lon + (e * 5 * k) / (111320 * Math.cos(lat * Math.PI / 180)), t: T0 + 5 * k });
          ships.set(s.mmsi, { s: hist.at(-1), hist }); }
        __bh.camera.traffic.ships = ships; __bh.camera.trafficClock = () => window.__T; return ships.size; };
      return __shipsAt(${t.before ?? 3}); })()`);
    const lead = t.before ?? 3;
    if (t.carrier) {
      const V = t.carrier,
        d = V.turn * D2R;
      // (as far behind as it steams unseen)
      const p = at([V.at[0] - Math.cos(d) * V.speed * lead, V.at[1] - Math.sin(d) * V.speed * lead, 0]);
      const hdg = (((edge.sea + V.turn) % 360) + 360) % 360;
      await app.js(
        `(__bh.freeze(true), __bh.camera.carrierSpawn(${JSON.stringify(V.kind)}, { lat: ${p.lat}, lon: ${p.lon}, heading: ${hdg}, speed: ${V.speed} }), 1)`,
      );
    }
    if (t.heli) {
      const H = t.heli.sunward ? sunward(t.heli, az - edge.sea) : t.heli,
        hd = H.turn * D2R;
      // (put as far behind as it flies unseen: at its place when the shot opens)
      const p = at([H.at[0] - Math.cos(hd) * H.speed * lead, H.at[1] - Math.sin(hd) * H.speed * lead, H.at[2]]);
      const hdg = (((edge.sea + H.turn) % 360) + 360) % 360;
      const why = await app.js<
        string | null
      >(`(async () => { __bh.settings.ship = true; const no = __bh.heli.fly(${JSON.stringify(H.kind)}); if (no) return no;
        for (let i = 0; i < 1200 && __bh.fleet.active !== ${JSON.stringify(H.kind)}; i++) await new Promise((r) => requestAnimationFrame(r));
        const w = __bh.heli.air({ lat: ${p.lat}, lon: ${p.lon}, h: ${H.at[2]} + __bh.sys.geoid(${p.lat}, ${p.lon}), hdg: ${hdg}, speed: ${H.speed} }); if (w) return w;
        ${H.speed > 12 ? `__bh.heli.ap({ hdg: ${hdg}, ias: ${H.speed}, alt: ${H.at[2]} });` : ""} __bh.freeze(true); return null; })()`);
      if (why) throw new Error(`${t.name}: ${why}`);
    } else
      await app.js(
        `(() => { const p = ${JSON.stringify(at([0, 0, 0]))}; __bh.settings.ship = true; __bh.game.orbitOver("earth", p.lat, p.lon, { altKm: 400, inc: 51.6 }); __bh.game.warp(1); __bh.freeze(true); __bh.renderer.debugSkipShip = true; return 1; })()`,
      );
    await app.js(`(__bh.renderer.debugSkipShip = ${!t.heli}, 1)`);
    return { shore, edge, ms };
  };
  /** the near sea drawn, its bed and its tiles in */
  const water = async (t: Take) => {
    if (t.high || t.far) return "not asked";
    const ok =
      "(() => { const n = __bh.renderer.nearSea; __bh.touch(); return !!n && n.state === 'drawn' && n.share >= 1 && n.settled; })()";
    const t0 = Date.now();
    while (Date.now() - t0 < 60_000 && !(await app.js<boolean>(ok))) await Bun.sleep(300);
    return app.js<string>(
      "(() => { const n = __bh.renderer.nearSea; return n ? n.state + ' ' + n.share.toFixed(2) + (n.settled ? '' : ' (still reading)') : 'none'; })()",
    );
  };

  /** the images a second at each size, the game running, the eye held at the shot's opening: turn about, four times each */
  const rates = async () => {
    const got: Record<string, number[]> = {};
    await app.js(`(__bh.freeze(false), Object.assign(__bh.settings, { animate: true, fpsCap: 120 }), 1)`);
    for (let k = 0; k < 4; k++)
      for (const size of k % 2 ? [...SIZES].reverse() : SIZES) {
        const fps =
          await app.js<number>(`(async () => { const r = __bh.renderer, f = () => new Promise((q) => requestAnimationFrame(q)); __bh.settings.nearSeaRes = ${size};
          for (const t = performance.now(); performance.now() - t < 1500; ) { __bh.touch(); await f(); }
          const n0 = r.completedFrames, t0 = r.lastDoneAt; let n = n0, t1 = t0;
          for (const t = performance.now(); performance.now() - t < 3000; ) { __bh.touch(); await f(); if (r.completedFrames !== n) { n = r.completedFrames; t1 = r.lastDoneAt; } }
          return (1000 * (n - n0)) / (t1 - t0); })()`);
        got[size] = [...(got[size] ?? []), +fps.toFixed(2)];
      }
    await app.js(`(__bh.freeze(true), __bh.settings.nearSeaRes = ${SIZES[0]}, 1)`);
    return got;
  };
  /** the scene's clock and the water's, this one put at `at` when given: the same second of the same swell for each size. (The scene's is its date's,
   *  the same each time; put elsewhere, the water stood still and was lost: 31 Dec 2026) */
  const clocks = async (at: number | null) => {
    return app.js<[number, number]>(
      `(() => { const s = __bh.renderer.nearSea.sea; if (!s) return [0, -1]; ${at ? `s.clock = ${at};` : ""} return [__bh.sim.time, s.clock]; })()`,
    );
  };

  test(
    `${LIST.length} shots`,
    async () => {
      const DIR = promoDir("mer");
      mkdirSync(join(DIR, "stills"), { recursive: true });
      const errors = app.cdp.errors.length;
      const D = new Director(app, { filmDir: DIR, log: (x) => console.log(`  ${x}`) });
      const marks: {
        name: string;
        frames: [number, number, number];
        s: number;
        edge: unknown;
        sun: number[];
        water: string;
        heli: unknown;
        clocks?: number[][];
      }[] = [];

      let fps: Record<string, number[]> | null = null;
      const wrong: string[] = [];
      let n = 0,
        begun = false;
      for (const t of LIST) {
        await app.step(t.name);
        const t0 = Date.now();
        if (begun) await pump(true);
        // (a shot whose scene cannot be set is said and left out: the others are filmed)
        const set = await stage(t).catch((e) => String(e).slice(0, 200));
        if (typeof set === "string") {
          console.log(`  ⚠ ${set}`);
          wrong.push(set);
          continue;
        }
        const { shore, edge, ms } = set;
        if (!begun && SIZES.length) {
          await D.program([{ ...t.shot(shore), preroll: 0 }]);
          await D.tick();
          await app.dataSettled(t.name, { maxMs: 60_000 }).catch((e) => console.log(`  (${t.name}: ${String(e).slice(0, 160)})`));
          console.log(`  the near sea before the measure: ${await water(t)}`);
          fps = await rates();
          console.log(`  images a second, by size: ${JSON.stringify(fps)}`);
          // (the scene set anew: its date, its water made afresh, as each shot after it finds them)
          await stage(t);
        }
        if (!begun) {
          // (the real one, HDR10: each frame waits for what its way uncovers; a scouting waits for a shot's opening only)
          await D.recordPromo({ ...R, audio: true, fastPng: true, shutter: 0.35, shotDataS: 15, dataS: R.hdr ? 8 : 0, gaveUpS: 0 });
          // (the film's own clock moves with each of its steps, seen or not: the ships sail on it)
          await app.js(
            `(() => { const f = __bh.film.frame; __bh.film.frame = (o) => { window.__T += o?.dt ?? 0; return f(o); }; __bh.camera.trafficClock = () => window.__T; return 1; })()`,
          );
        }
        begun = true;
        await app.js(`__shipsAt(${t.before ?? 3})`);
        const shot = { ...t.shot(shore), hold: Math.round((t.size ? t.hold : holdOf(t.name)) * SPAN * 24) / 24 };
        // (its opening view held while its data and its water come)
        await D.program([{ ...shot, preroll: 0 }]);
        await D.tick();
        await pump(true);
        await app.js(turns(20));
        await app.dataSettled(t.name, { maxMs: 60_000 }).catch((e) => console.log(`  (${t.name}: ${String(e).slice(0, 160)})`));
        const sea = await water(t);
        await pump(false);
        await Bun.sleep(400);
        const told: number[][] = [];
        if (t.size) {
          told.push(await clocks(101));
        }
        await D.program([{ ...shot, preroll: t.before ?? 3 }]);
        const then = (t.heli?.then ?? []).map(([s, o]) => ({
          s,
          js: `__bh.heli.ap(${JSON.stringify({ ...(o.turn === undefined ? {} : { hdg: (((edge.sea + o.turn) % 360) + 360) % 360 }), ...(o.ias === undefined ? {} : { ias: o.ias }), ...(o.alt === undefined ? {} : { alt: o.alt }) })})`,
        }));
        const from = n;
        let base = -1;
        await D.roll(shot.hold, async (x) => {
          if (base < 0) base = x;
          while (then.length && x - base >= then[0]!.s * SPAN) await app.js(`(${then.shift()!.js}, 1)`);
        });
        n += Math.round(shot.hold * D.fps);
        if (t.size) {
          told.push(await clocks(null));
          const went = told[1]![1]! - told[0]![1]!,
            asked = (t.before ?? 3) + shot.hold;
          if (Math.abs(went - asked) > 0.2) wrong.push(`${t.name}: the water went on ${went.toFixed(2)} s, not ${asked.toFixed(2)}`);
        }
        const heli = t.heli
          ? await app.js<{ lost: string | null } | null>(
              `(() => { const s = __bh.heli.state(); return s && { lost: s.lost, agl: Math.round(s.agl), ahead: Math.round(s.ahead), bank: Math.round(s.bank), h: Math.round(s.h) }; })()`,
            )
          : null;
        marks.push({
          name: t.name,
          frames: [from + 1, from + 1 + ((n - from) >> 1), n],
          s: shot.hold,
          edge,
          sun: [shore.sun, shore.sunEl].map((x) => +x.toFixed(1)),
          water: sea,
          heli,
          ...(told.length ? { clocks: told } : {}),
        });
        if (told.length) console.log(`  ${t.name}: the scene's clock and the water's, before and after: ${JSON.stringify(told)}`);
        for (const [k, f] of marks.at(-1)!.frames.entries()) {
          const p = join(DIR, "frames", `${String(f).padStart(5, "0")}.png`);
          if (existsSync(p)) copyFileSync(p, join(DIR, "stills", `${t.name}-${k}.png`));
        }
        console.log(
          `  ${t.name}: ${new Date(ms).toISOString()} · sea ${edge.sea}° · sun ${shore.sun.toFixed(0)}° / ${shore.sunEl.toFixed(1)}° · water ${sea} · ${JSON.stringify(heli)} · ${((Date.now() - t0) / 1000).toFixed(0)} s`,
        );
        if (!t.high && !sea.startsWith("drawn")) wrong.push(`${t.name}: the near sea ${sea}`);
        if (heli?.lost) wrong.push(`${t.name}: the helicopter lost (${heli.lost})`);
        writeFileSync(join(DIR, "shots.json"), `${JSON.stringify({ shots: marks }, null, 1)}\n`);
        // (PROMO_MER_TRY=wx3Cover:0/wx3Cover:30+cloudDetail:cinematic: settings after settings, each over the shot's last view, a picture after half a
        // second of it — what draws a fault)
        for (const [k, set] of (process.env.PROMO_MER_TRY?.split("/") ?? []).entries()) {
          const want = Object.fromEntries(
            set
              .split("+")
              .map((x) => x.split(":") as [string, string])
              .map(([a, b]) => [a, b === "false" ? false : Number.isFinite(Number(b)) ? Number(b) : b]),
          );
          await app.js(`(Object.assign(__bh.settings, ${JSON.stringify(want)}), 1)`);
          await D.roll(0.5);
          n += 12;
          copyFileSync(join(DIR, "frames", `${String(n).padStart(5, "0")}.png`), join(DIR, "stills", `${t.name}-try${k}.png`));
        }
        await app.stepDone(t.label);
      }
      const labels: Record<number, string> = {};
      for (const size of SIZES)
        labels[size] =
          await app.js<string>(`(() => { const c = document.createElement("canvas"); c.width = 230; c.height = 84; const g = c.getContext("2d");
          g.fillStyle = "rgba(0,0,0,.62)"; g.beginPath(); g.roundRect(0, 0, 230, 84, 14); g.fill(); g.fillStyle = "#fff"; g.font = "600 52px -apple-system, Helvetica, Arial"; g.textAlign = "center"; g.textBaseline = "middle";
          g.fillText("${size * 100} %", 115, 45); return c.toDataURL("image/png").split(",")[1]; })()`);
      const out = await D.stop();
      if (SIZES.length) {
        writeFileSync(join(DIR, "sizes.json"), `${JSON.stringify({ sizes: SIZES, fps, shots: marks }, null, 1)}\n`);
        for (const n of asked)
          await sideBySide({ dir: DIR, name: n, crest: SIZE_TAKES.find((x) => x.name === n)!.crest, labels, fps: 24, marks, wrong });
      }
      const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
      const kernels = promoKernels(cuts);
      console.log(kernels.line, promoLabel(R));
      // (the frames — gigabytes — let go once the film is made: one in 48 kept)
      const frames = join(DIR, "frames");
      if (existsSync(frames) && out) for (const f of readdirSync(frames)) if (Number.parseInt(f, 10) % 48 !== 1) rmSync(join(frames, f));
      expect(wrong).toEqual([]);
      expect(app.cdp.errors.slice(errors)).toEqual([]);
      expect(cuts.render.drift).toEqual([]);
      expect(kernels.failed).toEqual([]);
      expect(out).toBeTruthy();
    },
    promoTimeout(14_400_000),
  );
});
