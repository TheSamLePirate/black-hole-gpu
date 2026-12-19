import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { gpuTimes, sceneStats, showView } from "./lib/bridge-views";

// PLAN-PONT-ROUTES-AAA (19 Dec 2026, Sam: « les routes sont mal connectées au pont » — the Golden Gate's ends): where a famous bridge's
// deck (bridge-catalogue.ts) meets the roads that carry on from it. At each end of the Golden Gate, read from the CPU's copy of the drawn
// scenery (earthScenery.contact) along the road's line through the end — every metre, on its axis and 5 m either side —: the highest
// deck's top (DECK_PLANE leaves, parapets left out), the ground under it, every step over 25 cm between neighbouring samples, every hole
// (no deck) between two decks, and a walker's capsule standing on the deck — blocked: a solid on the roadway (the anchorage's block stood
// across it, 4 m over the road). Then the views Sam showed (each end from over the water) and a driver's view across each joint.
// Earth data: the disk (E2E_EARTH_DATA, default on).
// Duration: ~4 min on this Mac (estimated: two places, six views).
// Done when: both ends' profiles read and judged (no step over 25 cm, no hole, no solid on the roadway within 300 m of each end), the
// six views shot with their GPU times, no page error.

const OUT = `${process.env.BRIDGES_OUT ?? "remote-results/bridges-joints"}${process.env.AB_SIDE ? `-${process.env.AB_SIDE}` : ""}`;

interface JointProfile {
  error?: string;
  /** samples along the line [m from its first point] */
  n: number;
  /** per offset: [s, deck top over the sea (null: none), ground over the sea] every 5 m — the chart's */
  series: Record<string, [number, number | null, number][]>;
  steps: { off: number; s: number; at: [number, number]; dz: number }[];
  holes: { off: number; from: number; to: number }[];
  blocked: { off: number; s: number; at: [number, number] }[];
  /** the walker's places stopped by a guard rail of OpenStreetMap's on the deck (a median barrier: the world's, not counted a fault) */
  rails: { off: number; s: number }[];
  /** the deck's top at the famous bridge's end and 5/30 m past it, over the sea (the axis) */
  atEnd: (number | null)[];
}

/** in the page: the decks along a polyline [lat, lon] — `endIndex` the point of it that is the famous bridge's end */
const profileJs = (line: [number, number][], endIndex: number, offsets: number[]) => `(() => {
  const c = __bh.renderer.earthScenery.contact;
  if (!c) return { error: "no contact copy" };
  const f = c.f, fr = c.frame, D = Math.PI / 180, DECK = -1;
  const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F);
  const cart = (lat, lon, h) => { const a = lat * D, b = lon * D, N = A / Math.sqrt(1 - E2 * Math.sin(a) ** 2);
    return [(N + h) * Math.cos(a) * Math.cos(b), (N + h) * Math.cos(a) * Math.sin(b), (N * (1 - E2) + h) * Math.sin(a)]; };
  const world = (p) => [0, 1, 2].map((i) => fr.origin[i] + fr.east[i] * p[0] + fr.north[i] * p[1] + fr.up[i] * p[2]);
  const altOf = (p) => { const [X, Y, Z] = world(p), r = Math.hypot(X, Y), B = A * (1 - F), ep2 = (A * A - B * B) / (B * B);
    const th = Math.atan2(Z * A, r * B), lat = Math.atan2(Z + ep2 * B * Math.sin(th) ** 3, r - E2 * A * Math.cos(th) ** 3);
    const N = A / Math.sqrt(1 - E2 * Math.sin(lat) ** 2); return r / Math.cos(lat) - N; };
  const line = ${JSON.stringify(line)}, offs = ${JSON.stringify(offsets)};
  const lat0 = line[0][0], lon0 = line[0][1];
  const toXY = (lat, lon) => [(lon - lon0) * 111320 * Math.cos(lat0 * D), (lat - lat0) * 111132];
  const toGeo = (x, y) => [lat0 + y / 111132, lon0 + x / (111320 * Math.cos(lat0 * D))];
  const xy = line.map(([a, b]) => toXY(a, b));
  const cum = [0]; for (let i = 1; i < xy.length; i++) cum.push(cum[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]));
  const T = cum[cum.length - 1], sEnd = cum[${endIndex}];
  const pointAt = (s, off) => { let k = 1; while (k < xy.length - 1 && cum[k] < s) k++;
    const a = xy[k - 1], b = xy[k], L = cum[k] - cum[k - 1] || 1, t = (s - cum[k - 1]) / L;
    const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    return toGeo(a[0] + (b[0] - a[0]) * t - uy * off, a[1] + (b[1] - a[1]) * t + ux * off); };
  const deckTop = (p) => { let t = -Infinity;
    c.visit(p, 0, false, (b) => { if (f[b + 11] !== DECK || f[b + 3] === 3 || !c.polygon(p, b)) return; t = Math.max(t, c.topAt(b, p[0], p[1])); });
    return t; };
  // (the decks under a point, said: each one's top over the highest's [m] and its colour's red — 0.095 a road's, 0.3 a footway's,
  // 0.2 a railway's, 0.48 a parapet's)
  const decksAt = (p, t) => { const out = [];
    c.visit(p, 0, false, (b) => { if (f[b + 11] !== DECK || !c.polygon(p, b)) return;
      out.push([+(c.topAt(b, p[0], p[1]) - t).toFixed(2), +f[b + 8].toFixed(3)]); });
    return out; };
  // (every deck and parapet slice within r m of a point, said: top and bottom over t, kind, colour's red, its box in the frame)
  const around = (p, t, r) => { const out = [];
    c.visit(p, r, false, (b) => { if (f[b + 11] !== DECK || !c.polygon(p, b, r)) return; const top = c.topAt(b, p[0], p[1]);
      out.push([+(top - t).toFixed(2), +(top - f[b + 12 + f[b + 2] * 4 + 3] - t).toFixed(2), f[b + 3], +f[b + 8].toFixed(3),
        ...Array.from(f.subarray(b + 4, b + 8), (v) => +v.toFixed(1))]); });
    return out; };
  const series = {}, steps = [], holes = [], blocked = [], rails = [];
  let n = 0;
  for (const off of offs) {
    const ser = []; let last = null, lastS = 0, holeFrom = null, seen = false;
    for (let s = 0; s <= T; s += 1) {
      const g = pointAt(s, off), q = cart(g[0], g[1], 0), p = c.local(q), N = __bh.sys.geoid(g[0], g[1]);
      const t = deckTop(p); n++;
      const alt = t > -Infinity ? altOf([p[0], p[1], t]) - N : null;
      if (s % 5 === 0) ser.push([s, alt === null ? null : +alt.toFixed(2), +(__bh.sys.groundAt(g[0], g[1]) - N).toFixed(2)]);
      if (alt === null) { if (seen && holeFrom === null) holeFrom = s; continue; }
      if (holeFrom !== null) { holes.push({ off, from: holeFrom, to: s }); holeFrom = null; }
      if (last !== null && s - lastS <= 1.01 && Math.abs(alt - last) > 0.25 && steps.length < 24)
        steps.push({ off, s, at: [+g[0].toFixed(6), +g[1].toFixed(6)], dz: +(alt - last).toFixed(2), decks: decksAt(p, t), p: [+p[0].toFixed(1), +p[1].toFixed(1)], around: around(p, t, 2) });
      // (a walker on the deck there: a capsule 0.3 m wide, 1.8 m tall, its foot 5 cm over the top — blocked: a solid on the roadway)
      if (Math.abs(s - sEnd) < 300 && s % 2 === 0) {
        const at = c.at(world([p[0], p[1], t + 0.05]), 0.3, 1.8, 0.25);
        if (at.blocked) {
          // (what blocks it, said: each leaf over that point reaching into the capsule — its box's words, kind and deck flag, its top)
          const why = [];
          c.visit(p, 0.3, false, (b) => { if (!c.polygon(p, b, 0.3)) return; const top = c.topAt(b, p[0], p[1]);
            const bottom = f[b + 11] === DECK ? top - f[b + 12 + f[b + 2] * 4 + 3] : f[b];
            if (bottom < t + 1.85 && top > t + 0.07) why.push({ kind: f[b + 3], deck: f[b + 11] === DECK, over: +(top - t).toFixed(2), under: +(bottom - t).toFixed(2), words: Array.from(f.subarray(b, b + 12), (v) => +v.toFixed(3)) }); });
          // (OpenStreetMap's guard rails — street furniture on the deck, a beam 0.55–0.8 m over it, grey 0.48: the median's barrier
          // where the walker's line crosses it near the toll plaza — the world's, not the joint's: counted apart, not a fault)
          const rail = (w) => w.kind === 3 && w.words[8] === 0.48 && w.words[9] === 0.49 && w.under >= 0.45;
          if (why.length && why.every(rail)) { if (rails.length < 60) rails.push({ off, s }); }
          else if (blocked.length < 24) {
            const first = blocked.filter((x) => x.off === off && x.why).length < 4 && !blocked.some((x) => x.off === off && Math.abs(x.s - s) <= 2);
            blocked.push({ off, s, at: [+g[0].toFixed(6), +g[1].toFixed(6)], ...(first && why.length ? { why, p: [+p[0].toFixed(1), +p[1].toFixed(1)], around: around(p, t, 2) } : {}) });
          }
        }
      }
      last = alt; lastS = s; seen = true;
    }
    series[off] = ser;
  }
  const at0 = (s) => { const g = pointAt(s, 0), p = c.local(cart(g[0], g[1], 0)), t = deckTop(p);
    return t > -Infinity ? +(altOf([p[0], p[1], t]) - __bh.sys.geoid(g[0], g[1])).toFixed(2) : null; };
  return { n, series, steps, holes, blocked, rails, atEnd: [at0(sEnd), at0(sEnd + 5), at0(sEnd + 30)], length: +T.toFixed(1), sEnd: +sEnd.toFixed(1) };
})()`;

/** a place's abscissa along a polyline [m] (its nearest point's) */
function sOf(line: [number, number][], g: [number, number]): number {
  const D = Math.PI / 180,
    k = 111320 * Math.cos(line[0]![0] * D);
  let acc = 0,
    best = 0,
    bd = Infinity;
  for (let i = 1; i < line.length; i++) {
    const ax = line[i - 1]![1] * k,
      ay = line[i - 1]![0] * 111132,
      bx = line[i]![1] * k,
      by = line[i]![0] * 111132;
    const L = Math.hypot(bx - ax, by - ay) || 1;
    const t = Math.max(0, Math.min(L, ((g[1] * k - ax) * (bx - ax) + (g[0] * 111132 - ay) * (by - ay)) / L));
    const d = Math.hypot(ax + ((bx - ax) * t) / L - g[1] * k, ay + ((by - ay) * t) / L - g[0] * 111132);
    if (d < bd) [bd, best] = [d, acc + t];
    acc += L;
  }
  return best;
}

interface End {
  key: string;
  label: string;
  /** the road through the end: from 60 m inside the famous deck, out along the approach (OpenMapTiles' carriageways, their middle) */
  line: [number, number][];
  endIndex: number;
  /** Sam's view (19 Dec 2026) — from over the water — and the drivers' */
  overview: { at: [number, number]; altM: number; look: [number, number]; lookAltM: number };
  driveOut: { at: [number, number]; look: [number, number] };
  driveIn: { at: [number, number]; look: [number, number] };
}

const ENDS: End[] = [
  {
    key: "gg-south",
    label: "the Golden Gate's south end (San Francisco, Fort Point): the deck, the anchorage, the approach viaduct to the toll plaza",
    line: [
      [37.8124, -122.47773],
      [37.81092, -122.47758],
      [37.80953, -122.47738],
      [37.80899, -122.47718],
      [37.80853, -122.47688],
      [37.80808, -122.47652],
    ],
    endIndex: 1,
    overview: { at: [37.8072, -122.4742], altM: 190, look: [37.8118, -122.4776], lookAltM: 50 },
    driveOut: { at: [37.8122, -122.47771], look: [37.8085, -122.4769] },
    driveIn: { at: [37.8085, -122.4769], look: [37.8125, -122.4777] },
  },
  {
    key: "gg-north",
    label: "the Golden Gate's north end (Marin, Vista Point): the deck, the anchorage, the road on to the north approach viaduct",
    line: [
      [37.82798, -122.47957],
      [37.82852, -122.47964],
      [37.82952, -122.47971],
      [37.83076, -122.47984],
      [37.83141, -122.47997],
      [37.83233, -122.48079],
    ],
    endIndex: 1,
    // (from the south-east over the water, as Sam's: the north tower to the left, the end and Vista Point beyond — the first try, from the
    // south-west, had Lime Point's hill before the end)
    overview: { at: [37.8238, -122.4738], altM: 170, look: [37.8287, -122.4797], lookAltM: 50 },
    // (on the profile's line — 90 m before its start, at 37.8272°, the deck rises toward the span and a camera set 2.2 m over the
    // line's first top stood in its girder)
    driveOut: { at: [37.82805, -122.47958], look: [37.8312, -122.4799] },
    driveIn: { at: [37.8306, -122.47982], look: [37.827, -122.4795] },
  },
];

describe.skipIf(!E2E)("a famous bridge's ends: the deck joined to the roads that carry on from it", () => {
  let app: App;
  const results: Record<string, unknown>[] = [];

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 1000, hash: `scene=${encodeURIComponent("Earth: the Blue Marble")}`, tiles: true });
    app.steps(ENDS.map((e) => e.label));
    app.estimate(240);
  }, 180_000);

  afterAll(async () => {
    await Bun.write(`${OUT}/results.json`, JSON.stringify(results, null, 1));
    app?.close();
    stopServer();
  });

  for (const e of ENDS)
    test(e.label, async () => {
      await app.step(e.label);
      const w = await showView(app, { key: `${e.key}-overview`, ...e.overview, holds: "sc.notableBridges >= 1", dataMs: 60_000 });
      await app.exposureSettled();
      const gpu = await gpuTimes(app);
      const sc = await sceneStats(app);
      const joins = await app.js<{ notableJoins: number; notableLinks: number; notableDoubles: number }>(`(() => {
        const s = __bh.renderer.earthScenery.stats();
        return { notableJoins: s.notableJoins ?? -1, notableLinks: s.notableLinks ?? -1, notableDoubles: s.notableDoubles ?? -1, twinSidewalks: s.twinSidewalks ?? -1, twinFollowed: s.twinFollowed ?? -1 };
      })()`);
      console.log(`  ${e.key}: ${JSON.stringify(joins)}`);
      const shots = [`${OUT}/${e.key}-overview.png`];
      await app.shot(shots[0]!);
      const prof = await app.js<JointProfile>(profileJs(e.line, e.endIndex, [-5, 0, 5]));
      console.log(
        `  ${e.key}: at the end ${JSON.stringify(prof.atEnd)} · steps ${JSON.stringify(prof.steps)} · holes ${JSON.stringify(prof.holes)} · blocked ${JSON.stringify(prof.blocked)} · guard rails ${JSON.stringify(prof.rails)}`,
      );
      // (the drivers' views: 2.2 m over the deck read on the axis, each way across the joint)
      for (const [k, v] of [
        ["drive-out", e.driveOut],
        ["drive-in", e.driveIn],
      ] as const) {
        // (the deck's top over the sea nearest each place, read from the axis's profile)
        const near = (g: [number, number]) => {
          const ser = prof.series["0"] ?? [];
          let best: number | null = null,
            bd = Infinity;
          for (const [s, t] of ser) {
            if (t === null) continue;
            const d = Math.abs(s - sOf(e.line, g));
            if (d < bd) [bd, best] = [d, t];
          }
          return best ?? 60;
        };
        await showView(app, {
          key: `${e.key}-${k}`,
          at: v.at,
          altM: near(v.at) + 2.2 + (await app.js<number>(`__bh.sys.geoid(${v.at[0]}, ${v.at[1]})`)),
          look: v.look,
          lookAltM: near(v.look) + 2.2 + (await app.js<number>(`__bh.sys.geoid(${v.look[0]}, ${v.look[1]})`)),
          fov: 60,
          holds: "sc.notableBridges >= 1",
        });
        const s = `${OUT}/${e.key}-${k}.png`;
        await app.shot(s);
        shots.push(s);
      }
      results.push({ key: e.key, view: w, gpu, ...sc, ...joins, profile: prof, shots });
      await app.stepDone(
        `${e.key}: marches ${prof.steps.length} · trous ${prof.holes.length} · obstacles ${prof.blocked.length} · bout ${JSON.stringify(prof.atEnd)} · GPU p50 ${gpu.p50} ms`,
        w.ready && prof.steps.length === 0 && prof.holes.length === 0 && prof.blocked.length === 0,
      );
      expect(w.ready, `the Golden Gate not in the scene (${JSON.stringify(sc)})`).toBe(true);
      expect(prof.error).toBeUndefined();
      expect(sc.gpuErrors).toBe(0);
      expect(prof.steps, `steps over 25 cm along the road through ${e.key}`).toEqual([]);
      expect(prof.holes, `holes in the deck along the road through ${e.key}`).toEqual([]);
      expect(prof.blocked, `solids on the roadway within 300 m of ${e.key}`).toEqual([]);
      expect(app.cdp.errors).toEqual([]);
    }, 360_000);
});
