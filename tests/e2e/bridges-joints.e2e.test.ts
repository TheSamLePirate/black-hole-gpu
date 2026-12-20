import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import type { JointPlace } from "../../scripts/bridge-joint-lines";
import { App, E2E, stopServer } from "./lib/app";
import JOINT_LINES from "./lib/bridge-joint-lines.json";
import { gpuTimes, sceneStats, showView } from "./lib/bridge-views";

// PLAN-PONT-ROUTES-AAA (19 Dec 2026, Sam: « les routes sont mal connectées au pont » — the Golden Gate's ends): where a famous bridge's
// deck (bridge-catalogue.ts) meets the roads that carry on from it. At each end of the Golden Gate, read from the CPU's copy of the drawn
// scenery (earthScenery.contact) along the road's line through the end — every metre, on its axis and 5 m either side —: the highest
// deck's top (DECK_PLANE leaves, parapets left out), the ground under it, every step over 25 cm between neighbouring samples, every hole
// (no deck) between two decks, and a walker's capsule standing on the deck — blocked: a solid on the roadway (the anchorage's block stood
// across it, 4 m over the road). Then the views Sam showed (each end from over the water) and a driver's view across each joint.
// 20 Dec 2026 (Sam: « fais pareil pour les autres ponts célèbres », then « fais le pont de Pomier et de St Jean de Valériscle parfait
// aussi »): every famous bridge's two ends, and the five small bridges over the Auzonnet at Pomier and Saint-Jean-de-Valériscle — their
// lines chained from OpenMapTiles by scripts/bridge-joint-lines.ts (lib/bridge-joint-lines.json), each carriageway of a pair read —; and
// where a deck stops on the ground, the joint between them: the road's surface (the deck's top, else the ground's) must not step there
// either (`edges`: a deck ending over the road it lands on, or under it).
// Earth data: the disk (E2E_EARTH_DATA, default on). BRIDGES_ONLY=<key prefix>[,…] runs some of the places (gg-, viaduc-de-millau-, pomier…).
// Duration: ~1.5 min a place (estimated), ~35 min for the 23.
// Done when: each place's profiles read and judged (no step over 25 cm on a deck nor at its joint with the ground, no hole, no solid on
// the roadway within 300 m of the joint), its three views shot with their GPU times, no page error.

const OUT = `${process.env.BRIDGES_OUT ?? "remote-results/bridges-joints"}${process.env.AB_SIDE ? `-${process.env.AB_SIDE}` : ""}`;

interface JointProfile {
  error?: string;
  /** samples along the line [m from its first point] */
  n: number;
  /** per offset: [s, deck top over the sea (null: none), ground over the sea] every 5 m — the chart's */
  series: Record<string, [number, number | null, number][]>;
  steps: { off: number; s: number; at: [number, number]; dz: number }[];
  holes: { off: number; from: number; to: number }[];
  /** where a deck starts or stops on the ground: the road's surface stepping there, over 25 cm (the deck's top over the ground's) */
  edges: { off: number; s: number; at: [number, number]; dz: number }[];
  /** the deck's starts and stops on the ground seen, stepping or not (each: offset, abscissa, the deck's top over the ground's) */
  joints: { off: number; s: number; dz: number }[];
  blocked: { off: number; s: number; at: [number, number] }[];
  /** the walker's places stopped by a guard rail of OpenStreetMap's on the deck (a median barrier: the world's, not counted a fault) */
  rails: { off: number; s: number }[];
  /** the deck's top at the famous bridge's end and 5/30 m past it, over the sea (the axis) */
  atEnd: (number | null)[];
  /** a data bridge's line set on its deck's axis: the shift across [m, left +] */
  shift?: number;
  /** the probes across it taken [m] — a famous end's within the roadway found there */
  offsets?: number[];
  /** a data bridge's line its deck's axis as built: its slices and its length [m] (null: none found, the line OpenStreetMap's) */
  axis?: { slices: number; length: number } | null;
}

/** in the page: the decks along a polyline [lat, lon] — `sEndM` the joint's abscissa along it (a famous bridge's end, a small one's
 *  first end) */
const profileJs = (line: [number, number][], sEndM: number, offsets: number[], centreAtM: number | null = null, axisToo = true) => `(() => {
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
  let line = ${JSON.stringify(line)}, sEnd = ${sEndM};
  let offs = ${JSON.stringify(offsets)};
  const lat0 = line[0][0], lon0 = line[0][1];
  const toXY = (lat, lon) => [(lon - lon0) * 111320 * Math.cos(lat0 * D), (lat - lat0) * 111132];
  const toGeo = (x, y) => [lat0 + y / 111132, lon0 + x / (111320 * Math.cos(lat0 * D))];
  let xy, cum, T;
  const setLine = (l) => { line = l; xy = line.map(([a, b]) => toXY(a, b)); cum = [0];
    for (let i = 1; i < xy.length; i++) cum.push(cum[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]));
    T = cum[cum.length - 1]; };
  setLine(line);
  // (a frame point's place [lat, lon]: its world point, geodetic)
  const geoOf = (p) => { const [X, Y, Z] = world([p[0], p[1], 0]), r = Math.hypot(X, Y), B = A * (1 - F), ep2 = (A * A - B * B) / (B * B);
    const th = Math.atan2(Z * A, r * B); return [Math.atan2(Z + ep2 * B * Math.sin(th) ** 3, r - E2 * A * Math.cos(th) ** 3) / D, Math.atan2(Y, X) / D]; };
  const pointAt0 = (s, off) => { let k = 1; while (k < xy.length - 1 && cum[k] < s) k++;
    const a = xy[k - 1], b = xy[k], L = cum[k] - cum[k - 1] || 1, t = (s - cum[k - 1]) / L;
    const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
    return toGeo(a[0] + (b[0] - a[0]) * t - uy * off, a[1] + (b[1] - a[1]) * t + ux * off); };
  // (a data bridge's line set on its deck's axis as built — over France the decks and the roads drawn are the BD TOPO's, the line
  // OpenStreetMap's, a metre or two aside —: the deck's roadway across the line at its middle, within 8 m, its centre the shift)
  const centreAt = ${JSON.stringify(centreAtM)};
  let shift = 0;
  if (centreAt !== null) { const on = [];
    for (let o = -8; o <= 8.001; o += 0.25) { const g = pointAt0(centreAt, o), p = c.local(cart(g[0], g[1], 0)); let deck = false;
      // (a famous bridge's end: the roadway's decks alone — a tram's or a footway's beside it moved the line onto them, the Pont Rouge's
      // north end a metre aside, its probes off the deck's edge)
      c.visit(p, 0, false, (b) => { if (f[b + 11] === DECK && f[b + 3] !== 3 && (${axisToo} || Math.abs(f[b + 8] - 0.095) < 2e-3) && c.polygon(p, b)) deck = true; }); if (deck) on.push(o); }
    // (the run of offsets on a deck nearest the line)
    let best = null; for (let i = 0; i < on.length; ) { let j = i; while (j + 1 < on.length && on[j + 1] - on[j] < 0.3) j++;
      const run = [on[i], on[j]], d = run[0] <= 0 && run[1] >= 0 ? 0 : Math.min(Math.abs(run[0]), Math.abs(run[1]));
      if (!best || d < best.d) best = { d, run }; i = j + 1; }
    // (a famous bridge's end: only the deck under the line itself — a twin carriageway's beside it is another road)
    if (best && (${axisToo} || best.d === 0)) {
      shift = (best.run[0] + best.run[1]) / 2;
      // (and its probes within that roadway, 0.75 m inside its edges: the Pont Rouge's north end, a one-lane carriageway of 4 m past
      // the end, its probes 3 m off on the ground beside it)
      const half = Math.max(0, (best.run[1] - best.run[0]) / 2 - 0.75);
      if (!${axisToo}) offs = [...new Set(offs.map((o) => Math.max(-half, Math.min(half, o))))]; } }
  // (then the line the deck's own axis: its slices joined from the one under that middle — the same colour, their boxes touching —,
  // their centres' principal direction, from 40 m before its first end to 40 m past its last — OpenStreetMap's footpath at
  // Saint-Jean-de-Valériscle ran down into the river beside the BD TOPO's footbridge)
  let axis = null;
  if (centreAt !== null && ${axisToo}) {
    const g = pointAt0(centreAt, shift), p = c.local(cart(g[0], g[1], 0));
    const box = (b) => [f[b + 4], f[b + 5], f[b + 6], f[b + 7]];
    let seed = null; c.visit(p, 0, false, (b) => { if (seed === null && f[b + 11] === DECK && f[b + 3] !== 3 && c.polygon(p, b)) seed = b; });
    if (seed !== null) {
      const colour = f[seed + 8], all = [];
      c.visit(p, 60 + T / 2, false, (b) => { if (f[b + 11] === DECK && f[b + 3] !== 3 && Math.abs(f[b + 8] - colour) < 1e-3) all.push(b); });
      const inC = new Set([seed]), touch = (a, b) => a[0] <= b[2] + 0.3 && b[0] <= a[2] + 0.3 && a[1] <= b[3] + 0.3 && b[1] <= a[3] + 0.3;
      for (let grew = true; grew; ) { grew = false;
        for (const b of all) if (!inC.has(b) && [...inC].some((k) => touch(box(k), box(b)))) { inC.add(b); grew = true; } }
      const cs = [...inC].map((b) => { const q = box(b); return [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2]; });
      const mx = cs.reduce((s, q) => s + q[0], 0) / cs.length, my = cs.reduce((s, q) => s + q[1], 0) / cs.length;
      let sxx = 0, sxy = 0, syy = 0; for (const [x, y] of cs) { sxx += (x - mx) ** 2; sxy += (x - mx) * (y - my); syy += (y - my) ** 2; }
      const th = 0.5 * Math.atan2(2 * sxy, sxx - syy); let ux = Math.cos(th), uy = Math.sin(th);
      // (oriented as the line: its first end first)
      const a0 = c.local(cart(...pointAt0(Math.max(0, centreAt - 10), shift), 0)), a1 = c.local(cart(...pointAt0(centreAt + 10, shift), 0));
      if ((a1[0] - a0[0]) * ux + (a1[1] - a0[1]) * uy < 0) { ux = -ux; uy = -uy; }
      let s0 = Infinity, s1 = -Infinity;
      for (const b of inC) { const q = box(b); for (const [x, y] of [[q[0], q[1]], [q[2], q[1]], [q[0], q[3]], [q[2], q[3]]]) {
        const s = (x - mx) * ux + (y - my) * uy; s0 = Math.min(s0, s); s1 = Math.max(s1, s); } }
      // (a box's corners reach past the deck's slanted end by up to half its width: the ends taken from the axis itself below)
      const P = (s) => geoOf([mx + ux * s, my + uy * s]);
      axis = { slices: inC.size, length: +(s1 - s0).toFixed(1) };
      setLine([P(s0 - 40), P(s1 + 40)]); sEnd = 40; shift = 0;
    }
  }
  const pointAt = (s, off) => pointAt0(s, off + shift);
  // (the deck the road runs on at a point: among the decks there — parapets left out —, the one whose top is nearest the road's surface
  // just before (within 3 m: a deck crossing over or under it, a footway above a carriageway, is another's), the highest at the first;
  // -Infinity: none — the road on the ground there, or a hole)
  const deckTop = (p, near) => { let t = -Infinity, best = Infinity;
    c.visit(p, 0, false, (b) => { if (f[b + 11] !== DECK || f[b + 3] === 3 || !c.polygon(p, b)) return; const top = c.topAt(b, p[0], p[1]);
      if (near === null) { t = Math.max(t, top); return; }
      const d = Math.abs(top - near); if (d < 3 && d < best) { best = d; t = top; } });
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
  // (the drawn ground at a joint, said: its tiles' height over the sea, its level and source, the drawn level's own — the deck's
  // ends sit on the scenery worker's survey ground; a coarser level drawn there is the edge's other half)
  const groundOf = (g) => { const k = __bh.renderer.earthTiles?.contactAt?.(g[0], g[1]);
    return k ? { h: +k.h.toFixed(2), z: k.z, src: k.src, drawnH: k.drawnH === undefined ? null : +(+k.drawnH).toFixed(2), drawnZ: k.drawnZ } : null; };
  const series = {}, steps = [], holes = [], blocked = [], rails = [], edges = [], joints = [];
  let n = 0;
  for (const off of offs) {
    const ser = []; let last = null, lastS = 0, holeFrom = null, seen = false, prev = null, surf = null;
    for (let s = 0; s <= T; s += 1) {
      const g = pointAt(s, off), q = cart(g[0], g[1], 0), p = c.local(q), N = __bh.sys.geoid(g[0], g[1]);
      const groundE = __bh.sys.groundAt(g[0], g[1]), groundZ = c.local(cart(g[0], g[1], groundE))[2];
      const t = deckTop(p, surf); n++;
      // (the road's surface here, in the frame: the deck's top, else the ground's — the next point's deck is the one nearest it)
      surf = t > -Infinity ? t : groundZ;
      const alt = t > -Infinity ? altOf([p[0], p[1], t]) - N : null, ground = groundE - N;
      if (s % 5 === 0) ser.push([s, alt === null ? null : +alt.toFixed(2), +ground.toFixed(2)]);
      // (a deck starting or stopping where the road goes on on the ground — its top within 3 m of the ground's there, else it is a
      // deck over a valley or the water, its own hole —: the road's surface on either side of the joint, the deck's top and the ground's)
      if (prev && (prev.alt === null) !== (alt === null)) {
        const deckZ = alt ?? prev.alt, groundZ = alt === null ? ground : prev.ground;
        if (Math.abs(deckZ - groundZ) < 3) {
          const dz = +(deckZ - groundZ).toFixed(2);
          if (joints.length < 60) joints.push({ off, s, dz });
          if (Math.abs(dz) > 0.25 && Math.abs(s - sEnd) < 300 && edges.length < 24) edges.push({ off, s, at: [+g[0].toFixed(6), +g[1].toFixed(6)], dz, ground: groundOf(g), around: around(p, t > -Infinity ? t : prev.t, 3) });
        }
      }
      prev = { alt, ground, t };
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
          // where the walker's line crosses it near the toll plaza — the world's, not the joint's: counted apart, not a fault. Told from a
          // deck's parapet — the same grey — by being no deck's: on the ground by the Pont de Normandie's south end, the embankment's top
          // 0.27 m over the deck's last metres, its beam's underside 0.22 m over the road —, or by its beam over the deck: the median's
          // on the Pont de Normandie's and the Viaduc de Millau's decks, 0.55 m up, where the walker's line, 3 m off a carriageway's
          // line, reaches it — 20 Dec 2026)
          const rail = (w) => w.kind === 3 && w.words[8] === 0.48 && w.words[9] === 0.49 && (!w.deck || w.under >= 0.45);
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
  const at0 = (s) => { const g = pointAt(s, 0), p = c.local(cart(g[0], g[1], 0)), t = deckTop(p, null);
    return t > -Infinity ? +(altOf([p[0], p[1], t]) - __bh.sys.geoid(g[0], g[1])).toFixed(2) : null; };
  return { n, series, steps, holes, blocked, rails, edges, joints, atEnd: [at0(sEnd), at0(sEnd + 5), at0(sEnd + 30)], length: +T.toFixed(1), sEnd: +sEnd.toFixed(1), shift, offsets: offs, axis };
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

/** a point along a polyline [lat, lon] at `s` m from its first, and its heading there [rad from the east, counter-clockwise] */
function along(line: [number, number][], s: number): { at: [number, number]; h: number } {
  const D = Math.PI / 180,
    k = 111320 * Math.cos(line[0]![0] * D);
  let acc = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!,
      b = line[i]!,
      ex = (b[1] - a[1]) * k,
      ny = (b[0] - a[0]) * 111132,
      L = Math.hypot(ex, ny);
    if (L < 1e-6) continue;
    if (acc + L >= s || i === line.length - 1) {
      const t = Math.max(0, Math.min(1.5, (s - acc) / L));
      return { at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], h: Math.atan2(ny, ex) };
    }
    acc += L;
  }
  return { at: line[0]!, h: 0 };
}
/** the place `dx` m along heading h and `dy` m to its left, from p */
const offset = (p: [number, number], h: number, dx: number, dy: number): [number, number] => {
  const e = Math.cos(h) * dx - Math.sin(h) * dy,
    n = Math.sin(h) * dx + Math.cos(h) * dy;
  return [p[0] + n / 111132, p[1] + e / (111320 * Math.cos((p[0] * Math.PI) / 180))];
};

interface Line {
  pts: [number, number][];
  /** the joint's abscissa along it [m] */
  sEnd: number;
  offsets: number[];
}
interface End {
  key: string;
  label: string;
  /** a famous bridge's (its structures drawn: the scene must hold one), or a small bridge of the data's */
  notable: boolean;
  /** a small bridge's length [m]: its drivers' views from before it to past it */
  lengthM?: number;
  /** the roads through the joint: from 60 m inside the famous deck out along the approach (each carriageway of a pair), or across a small
   *  bridge from 40 m before it */
  lines: Line[];
  /** Sam's view (19 Dec 2026) — from over the water — and the drivers'; the other places' are framed from the profile (below) */
  overview?: { at: [number, number]; altM: number; look: [number, number]; lookAltM: number };
  driveOut?: { at: [number, number]; look: [number, number] };
  driveIn?: { at: [number, number]; look: [number, number] };
}

const GG_SOUTH: [number, number][] = [
  [37.8124, -122.47773],
  [37.81092, -122.47758],
  [37.80953, -122.47738],
  [37.80899, -122.47718],
  [37.80853, -122.47688],
  [37.80808, -122.47652],
];
const GG_NORTH: [number, number][] = [
  [37.82798, -122.47957],
  [37.82852, -122.47964],
  [37.82952, -122.47971],
  [37.83076, -122.47984],
  [37.83141, -122.47997],
  [37.83233, -122.48079],
];
const LABEL_END = ["first", "second"];
const ALL_ENDS: End[] = [
  {
    key: "gg-south",
    label: "the Golden Gate's south end (San Francisco, Fort Point): the deck, the anchorage, the approach viaduct to the toll plaza",
    notable: true,
    lines: [{ pts: GG_SOUTH, sEnd: sOf(GG_SOUTH, GG_SOUTH[1]!), offsets: [-5, 0, 5] }],
    overview: { at: [37.8072, -122.4742], altM: 190, look: [37.8118, -122.4776], lookAltM: 50 },
    driveOut: { at: [37.8122, -122.47771], look: [37.8085, -122.4769] },
    driveIn: { at: [37.8085, -122.4769], look: [37.8125, -122.4777] },
  },
  {
    key: "gg-north",
    label: "the Golden Gate's north end (Marin, Vista Point): the deck, the anchorage, the road on to the north approach viaduct",
    notable: true,
    lines: [{ pts: GG_NORTH, sEnd: sOf(GG_NORTH, GG_NORTH[1]!), offsets: [-5, 0, 5] }],
    // (from the south-east over the water, as Sam's: the north tower to the left, the end and Vista Point beyond — the first try, from the
    // south-west, had Lime Point's hill before the end)
    overview: { at: [37.8238, -122.4738], altM: 170, look: [37.8287, -122.4797], lookAltM: 50 },
    // (on the profile's line — 90 m before its start, at 37.8272°, the deck rises toward the span and a camera set 2.2 m over the
    // line's first top stood in its girder)
    driveOut: { at: [37.82805, -122.47958], look: [37.8312, -122.4799] },
    driveIn: { at: [37.8306, -122.47982], look: [37.827, -122.4795] },
  },
  // (the others: lib/bridge-joint-lines.json, from scripts/bridge-joint-lines.ts)
  ...(JOINT_LINES as JointPlace[]).map(
    (p): End => ({
      key: p.key,
      label:
        p.end === null
          ? `${p.bridge} (${p.lengthM} m): the deck and the road on the ground either side`
          : `${p.bridge}'s ${LABEL_END[p.end]} end: the deck joined to the road that carries on from it`,
      notable: p.end !== null,
      lengthM: p.lengthM,
      lines: p.lines.map((l) => ({ pts: l.pts, sEnd: l.sEnd, offsets: l.offsets })),
    }),
  ),
];
const ONLY = (process.env.BRIDGES_ONLY ?? "").split(",").filter(Boolean);
const ENDS = ONLY.length ? ALL_ENDS.filter((e) => ONLY.some((o) => e.key.startsWith(o))) : ALL_ENDS;

describe.skipIf(!E2E)("the bridges' joints: each deck joined to the roads that carry on from it, on decks or on the ground", () => {
  let app: App;
  const results: Record<string, unknown>[] = [];

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1600, height: 1000, hash: `scene=${encodeURIComponent("Earth: the Blue Marble")}`, tiles: true });
    app.steps(ENDS.map((e) => e.label));
    app.estimate(30 + ENDS.length * 90);
  }, 180_000);

  afterAll(async () => {
    await Bun.write(`${OUT}/results.json`, JSON.stringify(results, null, 1));
    app?.close();
    stopServer();
  });

  for (const e of ENDS)
    test(e.label, async () => {
      await app.step(e.label);
      // (a famous bridge's structures must be in the scene; a small bridge's deck, the data's — OpenMapTiles' or the BD TOPO's)
      const holds = e.notable ? "sc.notableBridges >= 1" : "(sc.bridges ?? 0) + (sc.cellBridges ?? 0) >= 1";
      const main = e.lines[0]!;
      const joint = along(main.pts, main.sEnd);
      // (the side view: from 200 m to the joint's left and 100 m back over the bridge — 35 m and 15 m for a small one —, first placed
      // over the ground to load the place, then, the deck's height read, over it)
      const far = e.notable ? 200 : 35;
      const side = offset(joint.at, joint.h, -far / 2, far);
      const w0 = await showView(app, {
        key: `${e.key}-place`,
        ...(e.overview ?? { at: side, aglM: e.notable ? 120 : 25, look: joint.at }),
        holds,
        // (the profiles' ground is the relief loaded: Luxembourg's ACT tiles came in over 45 s on kerr-mini — 20 Dec 2026)
        dataMs: 90_000,
      });
      const profs: JointProfile[] = [];
      // (a data bridge's lines on its deck's axis — taken at its middle —; a famous one's on the catalogue's, OpenStreetMap's roadway, set on its deck)
      // (a famous bridge's end: its line shifted onto the middle of the deck it rides 15 m past the end — the link or the data's
      // approach —, a driver's lanes: OpenMapTiles' line a metre or more aside, its probes 3 m off it at the parapets — the Viaduc de
      // Millau's south end, the line between the two carriageways' links; the Brooklyn Bridge's, 20 Dec 2026)
      for (const l of e.lines)
        profs.push(
          await app.js<JointProfile>(
            e.notable
              ? profileJs(l.pts, l.sEnd, l.offsets, l.sEnd + 15, false)
              : profileJs(l.pts, l.sEnd, l.offsets, l.sEnd + (e.lengthM ?? 0) / 2),
          ),
        );
      const prof = profs[0]!;
      const geoid = (g: [number, number]) => app.js<number>(`__bh.sys.geoid(${g[0]}, ${g[1]})`);
      /** the road's surface over the sea nearest an abscissa of the main line: the deck's top there, else the ground's */
      const surface = (s: number) => {
        let best: number | null = null,
          bd = Number.POSITIVE_INFINITY;
        for (const [x, t, g] of prof.series["0"] ?? []) {
          const d = Math.abs(x - s);
          if (d < bd) [bd, best] = [d, t ?? g];
        }
        return best ?? 0;
      };
      const w = e.overview
        ? w0
        : await showView(app, {
            key: `${e.key}-overview`,
            at: side,
            altM: surface(main.sEnd) + (e.notable ? 60 : 12) + (await geoid(side)),
            look: joint.at,
            lookAltM: surface(main.sEnd) + (await geoid(joint.at)),
            holds,
          });
      await app.exposureSettled();
      const gpu = await gpuTimes(app);
      const sc = await sceneStats(app);
      const joins = await app.js<{ notableJoins: number; notableLinks: number; notableDoubles: number }>(`(() => {
        const s = __bh.renderer.earthScenery.stats();
        return { notableJoins: s.notableJoins ?? -1, notableLinks: s.notableLinks ?? -1, notableDoubles: s.notableDoubles ?? -1, surveyedLowered: s.surveyedLowered ?? -1, fineEnds: s.fineEnds ?? -1, fineTiles: s.fineTiles ?? -1, abutMoved: s.abutMoved ?? -1, twinSidewalks: s.twinSidewalks ?? -1, twinFollowed: s.twinFollowed ?? -1,
          // (the page's streets' levelling of its relief — tiles levelled, levelled again at a cell's arrival, surveys dropped: a tile
          // whose survey was dropped is not levelled again — beside the worker's own levelling of its fine tiles)
          streetLevel: (() => { try { const v = __bh.renderer.earthTiles.streetLevelStats(); return { tiles: v.tiles, moved: v.moved, relevelled: v.relevelled, dropped: v.dropped, kept: v.kept }; } catch { return null; } })() };
      })()`);
      console.log(`  ${e.key}: ${JSON.stringify(joins)}`);
      const shots = [`${OUT}/${e.key}-overview.png`];
      await app.shot(shots[0]!);
      for (const [i, p] of profs.entries())
        console.log(
          `  ${e.key} line ${i}: at the joint ${JSON.stringify(p.atEnd)} · steps ${JSON.stringify(p.steps)} · holes ${JSON.stringify(p.holes)} · edges ${JSON.stringify(p.edges)} · joints ${JSON.stringify(p.joints)} · blocked ${JSON.stringify(p.blocked)} · guard rails ${JSON.stringify(p.rails)} · shift ${p.shift ?? 0} · probes ${JSON.stringify(p.offsets)}`,
        );
      // (a step where a deck meets the ground: whether the drawn ground there was levelled under its streets — the worker's end is set
      // on the levelled ground — and the cell it took them from)
      for (const p of profs.filter((p) => p.edges?.length).slice(0, 2)) {
        const [lat, lon] = p.edges[0]!.at;
        console.log(
          `  ${e.key} the levelling at the step ${lat},${lon}: ${await app.js(`(async () => { try { const r = await __bh.renderer.streetLevelProbe(${lat}, ${lon}, 15); return JSON.stringify({ cell: r.cell, present: r.present, complete: r.complete, tile: r.tile, roads: (r.roads ?? []).map((x) => ({ cls: x.cls, flags: x.flags, d: x.d, levelled: x.levelled })) }); } catch (err) { return String(err); } })()`)}`,
        );
      }
      // (the drivers' views: 2.2 m over the road's surface read on the main line's axis, each way across the joint — 40 m inside the famous
      // deck looking 60 m past its end, or from 30 m before a small bridge to 30 m past it)
      const [sA, sB] = e.notable ? [main.sEnd - 40, main.sEnd + 60] : [main.sEnd - 30, main.sEnd + (e.lengthM ?? 0) + 30];
      const drives =
        e.driveOut && e.driveIn
          ? ([
              ["drive-out", e.driveOut, sOf(main.pts, e.driveOut.at), sOf(main.pts, e.driveOut.look)],
              ["drive-in", e.driveIn, sOf(main.pts, e.driveIn.at), sOf(main.pts, e.driveIn.look)],
            ] as const)
          : ([
              ["drive-out", { at: along(main.pts, sA).at, look: along(main.pts, sB).at }, sA, sB],
              ["drive-in", { at: along(main.pts, sB).at, look: along(main.pts, sA).at }, sB, sA],
            ] as const);
      for (const [k, v, s0, s1] of drives) {
        await showView(app, {
          key: `${e.key}-${k}`,
          at: v.at,
          altM: surface(s0) + 2.2 + (await geoid(v.at)),
          look: v.look,
          lookAltM: surface(s1) + 2.2 + (await geoid(v.look)),
          fov: 60,
          holds,
        });
        const s = `${OUT}/${e.key}-${k}.png`;
        await app.shot(s);
        shots.push(s);
      }
      const all = <K extends "steps" | "holes" | "edges" | "blocked">(k: K) =>
        profs.flatMap((p, i) => (p[k] ?? []).map((x) => ({ line: i, ...x })));
      const [steps, holes, edges, blocked] = [all("steps"), all("holes"), all("edges"), all("blocked")];
      results.push({ key: e.key, label: e.label, view: w, gpu, ...sc, ...joins, profile: prof, profiles: profs, shots });
      await app.stepDone(
        `${e.key}: marches ${steps.length} · raccords au sol ${edges.length}/${profs.reduce((n, p) => n + (p.joints?.length ?? 0), 0)} · trous ${holes.length} · obstacles ${blocked.length} · bout ${JSON.stringify(prof.atEnd)} · GPU p50 ${gpu.p50} ms`,
        w.ready && steps.length === 0 && holes.length === 0 && edges.length === 0 && blocked.length === 0,
      );
      expect(w.ready, `${e.key}: the bridge not in the scene (${JSON.stringify(sc)})`).toBe(true);
      for (const p of profs) expect(p.error).toBeUndefined();
      expect(sc.gpuErrors).toBe(0);
      expect(steps, `steps over 25 cm along the road through ${e.key}`).toEqual([]);
      expect(edges, `steps over 25 cm where a deck meets the ground through ${e.key}`).toEqual([]);
      expect(holes, `holes in the deck along the road through ${e.key}`).toEqual([]);
      expect(blocked, `solids on the roadway within 300 m of ${e.key}`).toEqual([]);
      expect(app.cdp.errors).toEqual([]);
    }, 600_000);
});
