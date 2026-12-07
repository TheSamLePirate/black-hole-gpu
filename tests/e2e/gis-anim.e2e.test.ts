import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { craneGlb } from "../../scripts/lib/gis-crane-model";
import { zipWrite } from "../../src/gis/zip";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// The GIS objects' glTF animations (docs/PLAN-GIS-VIEWER-AAA.md G4-3D, animations): a lattice tower crane made here — its mast
// still; its slewing jib turned LINEAR 0 → 120° → 0 over 8 s, a cab under it moving with it (a still node under a moved one); its
// trolley run along the jib CUBICSPLINE 6 → 20 → 6 m (eased: zero tangents); its two falls of cable scaled 4 → 20 → 4 m; its hook
// block lowered 4 → 20 → 4 m and turned evenly a whole turn (LINEAR 90° keys, slerped), a magenta load cell on it; the jib's tip
// lamp blinking by STEP (scale 1 / 0.02 each half second) — stood on the Plan de l'Aiguille's ground under a KML heading of 210°.
// At set times the hook block's, the load cell's and the trolley's places are computed here by a plain evaluation (closed forms,
// not the game's sampler), their boxes' silhouettes projected on the screen and compared with the red, magenta and cyan pixels'
// centres (a part hidden behind another said so); the lamp's amber pixels lit and out by its keys. Witnesses (rule 3): the same time shot twice (A/A,
// the centres still) and the crane drawn at rest (ship debugSkip "gis-anim": the centres far from the computed places). Then the
// clip played (the moving parts' motion against the witness without it — "gis-anim-motion" —, observed), the triggers (near, once:
// out and back), the card's controls by a real click, the settings kept across a reload; Khronos's BoxAnimated and InterpolationTest
// (tests/fixtures/gltf-khronos) beside for the eye.
// Steps: 1 boot · 2 the KMZ and the view · 3 poses at set times · 4 witnesses · 5 playing · 6 triggers · 7 the card · 8 kept ·
// 9 Khronos · 10 notes.
// The shipped example opens at Hirtshals with OSM dimensions and close-up views, then shows the sourced profiles in Antwerp,
// Glasgow, Den Helder and Bremerton, including the historic cranes paused and manually posed.
// @class: journey
// Shots in remote-results/gis-anim/. Each failed check is collected (the test goes on) and said at the end.
// Duration: about 3 min for the pixel witnesses, plus the time to load the five OSM sites for the shipped example.
// Done when: the pixel witnesses agree, the shipped crane pauses, and the five sites show their expected models.
afterAll(stopServer);

const OUT = "remote-results/gis-anim";
const HASH = "scene=game:artemis";
const FIX = `${import.meta.dir}/../fixtures/gltf-khronos`;
const AT = { lat: 45.905, lon: 6.89 };
const HEADING = 210;
const KM = 1 / 111_320;
const lonOf = (east: number, lat = AT.lat) => AT.lon + (east * KM) / Math.cos((lat * Math.PI) / 180);
const D = Math.PI / 180;
const lampOn = (t: number) => Math.floor(t / 0.5 + 1e-9) % 2 === 0;
const HOOK = { lo: [-1, -1.8, -0.6], hi: [1, 0, 0.6] };
const POINTER = { lo: [1, -1.5, -0.4], hi: [2.4, -0.3, 0.4] };
const TROLLEY = { lo: [-1.2, -0.9, -1], hi: [1.2, 0, 1] };
const LAMP = { lo: [-0.5, 0, -0.5], hi: [0.5, 1, 0.5] };
const LAMP_AT = [31.5, 1.9, 0];

// ------------------------------------------------------------------- the plain evaluation (closed forms, glTF's axes)
type M4 = number[];
const mul4 = (a: M4, b: M4): M4 => {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r]! * b[c * 4 + k]!;
  return o;
};
const T = (x: number, y: number, z: number): M4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const Ry = (deg: number): M4 => {
  const c = Math.cos(deg * D),
    s = Math.sin(deg * D);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
};
const apply = (m: M4, p: number[]) => [0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!);
/** the clip's values at t: the slew's angle (linear: one axis, under 180°), the trolley's run (Hermite, zero tangents), the hook's
 *  drop (linear), its even turn (90° keys slerped about one axis: the angle linear); each part's centre and its box's eight corners */
function crane(t: number) {
  const k = t < 4 ? 0 : 1,
    u = (t - 4 * k) / 4;
  const lin = (a: number, b: number) => (k ? b + (a - b) * u : a + (b - a) * u);
  const slew = lin(0, 120);
  const s = 3 * u * u - 2 * u * u * u;
  const run = k ? 20 + (6 - 20) * s : 6 + (20 - 6) * s;
  const drop = lin(-4, -20);
  const turn = 45 * t;
  const G_trolley = mul4(mul4(T(0, 30, 0), Ry(slew)), T(run, 0, 0));
  const G_hook = mul4(mul4(G_trolley, T(0, drop, 0)), Ry(turn));
  const G_slew = mul4(T(0, 30, 0), Ry(slew));
  const centre = (b: { lo: number[]; hi: number[] }) => b.lo.map((v, i) => (v + b.hi[i]!) / 2);
  const corners = (G: M4, b: { lo: number[]; hi: number[] }) =>
    Array.from({ length: 8 }, (_, c) => apply(G, [c & 1 ? b.hi[0]! : b.lo[0]!, c & 2 ? b.hi[1]! : b.lo[1]!, c & 4 ? b.hi[2]! : b.lo[2]!]));
  return {
    hook: apply(G_hook, centre(HOOK)),
    pointer: apply(G_hook, centre(POINTER)),
    trolley: apply(G_trolley, centre(TROLLEY)),
    lamp: apply(mul4(G_slew, T(LAMP_AT[0]!, LAMP_AT[1]!, LAMP_AT[2]!)), centre(LAMP)),
    box: { hook: corners(G_hook, HOOK), pointer: corners(G_hook, POINTER), trolley: corners(G_trolley, TROLLEY) },
  };
}
/** a convex polygon's hull (Andrew's monotone chain), area and area centroid — a box's silhouette on the screen */
function hullOf(pts: { x: number; y: number }[]) {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  const cr = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo: typeof p = [],
    hi: typeof p = [];
  for (const q of p) {
    while (lo.length >= 2 && cr(lo[lo.length - 2]!, lo[lo.length - 1]!, q) <= 0) lo.pop();
    lo.push(q);
  }
  for (const q of [...p].reverse()) {
    while (hi.length >= 2 && cr(hi[hi.length - 2]!, hi[hi.length - 1]!, q) <= 0) hi.pop();
    hi.push(q);
  }
  const h = [...lo.slice(0, -1), ...hi.slice(0, -1)];
  let A = 0,
    cx = 0,
    cy = 0;
  for (let i = 0; i < h.length; i++) {
    const a = h[i]!,
      b = h[(i + 1) % h.length]!,
      w = a.x * b.y - b.x * a.y;
    A += w;
    cx += (a.x + b.x) * w;
    cy += (a.y + b.y) * w;
  }
  return A ? { x: cx / (3 * A), y: cy / (3 * A), area: Math.abs(A) / 2 } : null;
}
/** a glTF point → east, north, up about the anchor under the KML heading (gltf.ts's axes: east −x, north z, up y; heading clockwise) */
function enu(g: number[]): number[] {
  const e = -g[0]!,
    n = g[2]!,
    h = HEADING * D;
  return [e * Math.cos(h) + n * Math.sin(h), -e * Math.sin(h) + n * Math.cos(h), g[1]!];
}

// ------------------------------------------------------------------------------------------------ the KMZ
const placemark = (
  name: string,
  east: number,
  north: number,
  heading: number,
  scale: number,
  file: string,
) => `<Placemark><name>${name}</name>
<Model><altitudeMode>relativeToGround</altitudeMode><Location><longitude>${lonOf(east)}</longitude><latitude>${AT.lat + north / 111_132}</latitude><altitude>0</altitude></Location>
<Orientation><heading>${heading}</heading><tilt>0</tilt><roll>0</roll></Orientation><Scale><x>${scale}</x><y>${scale}</y><z>${scale}</z></Scale>
<Link><href>models/${file}.glb</href></Link></Model></Placemark>`;
const DOC_KML = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Anim</name>
${placemark("Crane", 0, 0, HEADING, 1, "Crane")}
${placemark("BoxAnimated", 140, 0, 180, 6, "BoxAnimated")}
${placemark("InterpolationTest", 175, 0, 180, 3, "InterpolationTest")}
</Document></kml>`;

const hsv = (r: number, g: number, b: number) => {
  const M = Math.max(r, g, b),
    m = Math.min(r, g, b),
    d = M - m;
  let h = 0;
  if (d > 0) h = M === r ? ((g - b) / d) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: M ? d / M : 0, v: M / 255 };
};
type Is = (r: number, g: number, b: number) => boolean;
const hue =
  (lo: number, hi: number, sMin = 0.5): Is =>
  (r, g, b) => {
    const c = hsv(r, g, b);
    if (c.s < sMin || c.v < 0.12) return false;
    return lo <= hi ? c.h >= lo && c.h <= hi : c.h >= lo || c.h <= hi;
  };
const RED = hue(350, 14);
const CYAN = hue(176, 200);
const MAGENTA = hue(290, 330);
const AMBER = hue(18, 40, 0.6);

test.skipIf(!E2E)(
  "the GIS objects' glTF animations (G4-3D): a crane's parts at set times where a plain evaluation puts them, its witnesses, playing, triggers, the card, kept",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const t0 = Date.now();
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const enc = new TextEncoder();
    const kmzFull = await zipWrite([
      { name: "doc.kml", data: enc.encode(DOC_KML), deflate: true },
      { name: "models/Crane.glb", data: craneGlb(), deflate: true },
      ...(await Promise.all(
        ["BoxAnimated", "InterpolationTest"].map(async (n) => ({
          name: `models/${n}.glb`,
          data: new Uint8Array(await Bun.file(`${FIX}/${n}.glb`).arrayBuffer()),
          deflate: true,
        })),
      )),
    ]);
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps([
      "1 · démarrage",
      "2 · le KMZ et la vue",
      "3 · poses à des instants donnés",
      "4 · témoins",
      "5 · lecture",
      "6 · déclencheurs",
      "7 · la carte",
      "8 · conservé",
      "9 · Khronos",
      "10 · notes",
    ]);
    const SETUP = `(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0 });
      __bh.game.setDate("2026-07-10T10:00:00Z"); __bh.touch(); return 1; })()`;
    const ready = `(() => { const r = __bh.renderer, sc = r.earthScenery.stats(); __bh.touch();
      return r.earthMaps.tier === "high" && r.earthTiles.pending === 0 && r.earthTiles.orthoPending === 0 && !r.earthSurface.pending
        && (sc.status === "ready" || sc.status === "altitude") && !sc.pending; })()`;
    const relief = (lat: number, lon: number) => app.js<number>(`__bh.relief("earth", ${lat}, ${lon})`);
    /** the camera `back` m south-south-west of a point east of the crane, its eye `agl` over the ground there, aimed `aim` m up */
    // (run 20261206-000535: from 95 m south, 24 m up, the hook lowered behind the brow the crane stands on — not seen at t 4 s —; now
    // from the south-south-east — the jib's sweep, bearings 120° → 0°, across the view —, 40 m up, looking down on it)
    const lookAt = async (east: number, dist: number, agl: number, aim: number, bearing = 150) => {
      const at = { lat: AT.lat, lon: lonOf(east) };
      const b = bearing * D;
      const from = { lat: AT.lat + (dist * Math.cos(b)) / 111_132, lon: lonOf(east + dist * Math.sin(b)) };
      const g0 = await relief(at.lat, at.lon),
        gf = await relief(from.lat, from.lon);
      return app.js<string | null>(
        `__bh.gis.look(${JSON.stringify({ ...from, agl: Math.max(5, g0 + agl - gf) })}, ${JSON.stringify({ ...at, agl: aim })})`,
      );
    };
    const PROJ = `window.__gisToScreen = (lat, lon, h) => {
        const F = __bh.gis.camera();
        if (!F) return null;
        const A = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), D = Math.PI / 180;
        const cart = (la, lo, hh) => { const s = Math.sin(la), c = Math.cos(la), N = A / Math.sqrt(1 - e2 * s * s);
          return [(N + hh) * c * Math.cos(lo), (N + hh) * c * Math.sin(lo), (N * (1 - e2) + hh) * s]; };
        const P = cart(lat * D, lon * D, h);
        const d = [P[0] - F.p0[0], P[1] - F.p0[1], P[2] - F.p0[2]];
        const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        const x = dot(d, F.right), y = dot(d, F.up), z = dot(d, F.fwd);
        if (z <= 0) return null;
        const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
        const r = c.getBoundingClientRect(), tan = Math.tan((__bh.settings.fov * D) / 2), aspect = c.width / c.height;
        return { x: r.left + (0.5 + x / z / (tan * aspect) / 2) * r.width, y: r.top + (0.5 - y / z / tan / 2) * r.height };
      }`;
    let kzId = "";
    let crane0 = "";
    let anchor: { lat: number; lon: number; h: number } | null = null;
    /** a glTF point of the crane on the screen [CSS px] */
    const screenOf = async (g: number[]) => {
      if (!anchor) return null;
      const [e, n, u] = enu(g);
      return app.js<{ x: number; y: number } | null>(
        `window.__gisToScreen(${anchor.lat + n! / 111_132}, ${anchor.lon + (e! * KM) / Math.cos(anchor.lat * D)}, ${anchor.h + u!})`,
      );
    };
    /** the centre [CSS px] and count of a colour's pixels within `r` px of a point */
    const blob = async (file: string, is: Is, at: { x: number; y: number }, r = 90) => {
      const p = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
      const s = p.width / (await app.js<number>("innerWidth"));
      let n = 0,
        sx = 0,
        sy = 0;
      for (let y = Math.max(0, Math.floor((at.y - r) * s)); y < Math.min(p.height, Math.ceil((at.y + r) * s)); y++)
        for (let x = Math.max(0, Math.floor((at.x - r) * s)); x < Math.min(p.width, Math.ceil((at.x + r) * s)); x++) {
          const i = (y * p.width + x) * p.channels;
          if (!is(p.data[i]!, p.data[i + 1]!, p.data[i + 2]!)) continue;
          n++;
          sx += x;
          sy += y;
        }
      return n ? { x: sx / n / s, y: sy / n / s, n: n / (s * s) } : null;
    };
    const setTime = (t: number) => app.js(`__bh.gis.animate(${JSON.stringify(crane0)}, { playing: false, t: ${t} })`);
    const still = async (file: string) => {
      await app.js("(__bh.freeze(true), __bh.touch(), true)");
      await Bun.sleep(1400);
      await app.shot(file);
    };
    type Part = { err: number; n: number; area: number; seen: number };
    /**
     * The hook block's, the load cell's and the trolley's computed places against their pixels' centres at t: each error [px] — the
     * computed place the centre of its box's silhouette (the hull of its eight projected corners), not of the box (run
     * 20261206-000931: 5 px apart seen from above); `seen` its pixels over its silhouette's area (under ½: hidden behind another part);
     * and the jib's tip lamp's pixels.
     */
    const poseAt = async (t: number, tag: string, as = t) => {
      await setTime(t);
      const file = `${OUT}/${tag}.png`;
      await still(file);
      // (`as`: the time whose computed places the pixels are compared with — a witness drawn at rest against t 0's)
      const c = crane(as);
      const out: Record<string, Part | null> = {};
      for (const [k, is] of [
        ["hook", RED],
        ["pointer", MAGENTA],
        ["trolley", CYAN],
      ] as const) {
        const pts = await Promise.all(c.box[k].map((g) => screenOf(g)));
        const want = pts.every(Boolean) ? hullOf(pts as { x: number; y: number }[]) : null;
        const got = want ? await blob(file, is, want, 40 + Math.sqrt(want.area)) : null;
        out[k] =
          want && got ? { err: Math.hypot(got.x - want.x, got.y - want.y), n: got.n, area: want.area, seen: got.n / want.area } : null;
      }
      const lp = await screenOf(c.lamp);
      const W = await app.js<{ w: number; h: number }>("({ w: innerWidth, h: innerHeight })");
      const lampIn = !!lp && lp.x > 20 && lp.y > 20 && lp.x < W.w - 20 && lp.y < W.h - 20;
      const lamp = { on: lampOn(t), in: lampIn, n: lampIn && lp ? ((await blob(file, AMBER, lp, 18))?.n ?? 0) : 0 };
      return { file, out, lamp };
    };
    /** a part measured (most of its silhouette seen), hidden (under half seen) */
    const hidden = (v: Part) => v.seen < 0.5;
    const tolOf = (v: Part) => Math.max(3, 0.12 * Math.sqrt(v.area)) * (v.seen < 0.85 ? 2 : 1);
    const fmt = (o: Record<string, Part | null>) =>
      Object.entries(o)
        .map(
          ([k, v]) =>
            `${k} ${v ? (hidden(v) ? `masqué (${(100 * v.seen).toFixed(0)} % vu)` : `${v.err.toFixed(1)} px (${v.n.toFixed(0)} px², ${(100 * v.seen).toFixed(0)} % vu)`) : "none"}`,
        )
        .join(", ");
    const errs: { t: number; hook: number; pointer: number; trolley: number }[] = [];
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(SETUP);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "open() in the free camera without a craft");
      await app.stepDone("prêt", true);

      // ---------------------------------------------------------------- 2
      await app.step("2 · le KMZ et la vue");
      const kz = await app.js<{ id: string; state: string; error: string | null }>(
        `__bh.gis.addFile("anim.kmz", new Uint8Array(${JSON.stringify([...kmzFull])}))`,
      );
      kzId = kz.id;
      check(kz.state === "ready", `the KMZ ready (${kz.state}${kz.error ? `: ${kz.error}` : ""})`);
      check((await lookAt(0, 80, 40, 14)) === null, "look() at the crane from the south-south-east");
      const groundOk = await app.waitProgress(ready, "the Plan de l'Aiguille's ground", { stallMs: 30_000, maxMs: 60_000 }).then(
        () => true,
        (e) => (console.log(`  (not in: ${String(e).slice(0, 300)})`), false),
      );
      check(groundOk, "the ground in within 60 s");
      await app.settled(60_000);
      check((await lookAt(0, 80, 40, 14)) === null, "look() again on the ground loaded");
      crane0 = (await app.js<{ id: string }[]>(`__bh.gis.find("Crane")`))[0]?.id ?? "";
      check(!!crane0, "the crane's feature found");
      type Row = {
        id: string;
        clips: { name: string; duration: number }[];
        groups: number;
        settings: { t: number; playing: boolean; mode: string; trigger: string; near: number; speed: number; clip: number | null };
        from: string;
        running: boolean;
        drawn: boolean;
        posed: number;
      };
      let row: Row | null = null;
      for (let k = 0; k < 40 && !row?.drawn; k++) {
        row = (await app.js<Row[]>(`(__bh.touch(), __bh.gis.animations(${JSON.stringify(crane0)}))`))[0] ?? null;
        if (!row?.drawn) {
          if (k % 4 === 3) console.log(`  … the crane ${row ? "made, not drawn yet" : "not made yet"} (${(k + 1) / 2} s)`);
          await Bun.sleep(500);
        }
      }
      console.log(`  the crane: ${JSON.stringify(row)}`);
      check(!!row?.drawn, "the crane made and drawn, animated");
      check(
        row?.clips.length === 1 && row.clips[0]!.name === "lift" && Math.abs(row.clips[0]!.duration - 8) < 1e-3,
        "its clip « lift », 8 s",
      );
      check(row?.groups === 5, `five moving groups — slew, trolley, cable, hook, lamp; the cab with the slew (${row?.groups})`);
      check(row?.from === "default" && row.settings.playing && row.settings.trigger === "always", "by default playing, always");
      const placed = await app.js<{ lat: number; lon: number; h: number }[]>("(__bh.touch(), __bh.gis.state().models?.placed ?? [])");
      anchor = placed.find((p) => Math.abs(p.lon - lonOf(0)) < 1e-6) ?? null;
      check(!!anchor, `the crane's anchor (${JSON.stringify(anchor)})`);
      await app.js(`(() => { ${PROJ}; return 1; })()`);
      await app.js("(__bh.gis.open(false), true)");
      await app.stepDone(`grue ${row?.groups ?? 0} groupes, ${row?.clips.length ?? 0} clip`, !!row?.drawn);

      // ---------------------------------------------------------------- 3
      await app.step("3 · poses à des instants donnés");
      // (0: at rest; 0.5, 2.5: between the hook's 90° keys — slerped, its turn even; 1.5 and 6: mid-ease; 4: the far end; 7.3: on the
      // way back. The lamp: on at 0, 4, 6, 7.3 — STEP, a key each half second —, off at 0.5, 1.5, 2.5)
      const lamps: { t: number; on: boolean; in: boolean; n: number }[] = [];
      let measured = 0,
        asked = 0;
      for (const t of [0, 0.5, 1.5, 2.5, 4, 6, 7.3]) {
        const r = await poseAt(t, `03-t${t.toFixed(1)}`);
        console.log(
          `  t ${t} s: ${fmt(r.out)}; lamp ${r.lamp.on ? "on" : "off"} ${r.lamp.in ? `${r.lamp.n.toFixed(0)} px²` : "out of the view"}`,
        );
        lamps.push({ t, ...r.lamp });
        for (const k of ["hook", "pointer", "trolley"]) {
          const v = r.out[k];
          asked++;
          // (a part turned behind another — the load cell and the hook block in front of each other in turn, run
          // 20261206-001730 t 6 s: the block 39 % seen — said hidden, not measured; most measured, below)
          if (v && hidden(v)) continue;
          measured++;
          check(
            !!v && !hidden(v) && v.err <= tolOf(v),
            `t ${t} s: the ${k} where the plain evaluation puts it (${v ? `${v.err.toFixed(1)} px, within ${tolOf(v).toFixed(1)}, ${(100 * v.seen).toFixed(0)} % seen` : "not seen"})`,
          );
        }
        const e = (k: string) => {
          const v = r.out[k];
          return v && !hidden(v) ? v.err : Number.NaN;
        };
        errs.push({ t, hook: e("hook"), pointer: e("pointer"), trolley: e("trolley") });
        await app.progress(`t ${t} s`, fmt(r.out));
      }
      check(measured >= 0.85 * asked, `the parts measured at most times (${measured}/${asked}; the rest hidden)`);
      // (STEP: the lamp lit at its on times, out at its off ones — in the view)
      const seenL = lamps.filter((l) => l.in);
      const onMin = Math.min(...seenL.filter((l) => l.on).map((l) => l.n)),
        offMax = Math.max(...seenL.filter((l) => !l.on).map((l) => l.n));
      console.log(`  lamp: ${JSON.stringify(lamps)}`);
      check(
        seenL.some((l) => l.on) && seenL.some((l) => !l.on) && onMin > 3 * offMax + 4,
        `the tip lamp blinking by STEP: on ≥ ${onMin.toFixed(0)} px², off ≤ ${offMax.toFixed(0)} px²`,
      );
      const worst = Math.max(...errs.flatMap((e) => [e.hook, e.pointer, e.trolley]).filter(Number.isFinite));
      await app.stepDone(
        `écart max ${worst.toFixed(1)} px sur ${errs.length} instants`,
        errs.every((e) => e.hook <= 12),
      );

      // ---------------------------------------------------------------- 4
      await app.step("4 · témoins");
      // A/A: the same time twice — the centres still
      const a1 = await poseAt(4, "04-aa-1"),
        a2 = await poseAt(4, "04-aa-2");
      const hookA = await screenOf(crane(4).hook);
      const b1 = hookA ? await blob(a1.file, RED, hookA) : null,
        b2 = hookA ? await blob(a2.file, RED, hookA) : null;
      const aa = b1 && b2 ? Math.hypot(b1.x - b2.x, b1.y - b2.y) : Number.NaN;
      check(aa < 1, `A/A: the hook's centre twice at t 4 s within 1 px (${aa.toFixed(2)} px)`);
      // drawn at rest (debugSkip "gis-anim"): the hook at its rest place, far from where t 4 s puts it
      await app.js(`(__bh.renderer.ship.debugSkip.add("gis-anim"), true)`);
      const w = await poseAt(4, "04-temoin-au-repos");
      await app.js(`(__bh.renderer.ship.debugSkip.delete("gis-anim"), true)`);
      check((w.out.hook?.err ?? 999) > 40, `witness at rest: the hook far from its place at t 4 s (${fmt(w.out)})`);
      // (and where the rest pose puts it: t 0's hook — the trolley at 6 m, the hook 4 m down, no turn)
      await app.js(`(__bh.renderer.ship.debugSkip.add("gis-anim"), true)`);
      const wr = (await poseAt(4, "04-temoin-au-repos-b", 0)).out.hook;
      await app.js(`(__bh.renderer.ship.debugSkip.delete("gis-anim"), true)`);
      const restErr = wr ? wr.err : Number.NaN;
      check(!!wr && restErr <= tolOf(wr), `witness at rest: the hook at its rest place (${restErr.toFixed(1)} px)`);
      await app.stepDone(`A/A ${aa.toFixed(2)} px, au repos ${w.out.hook?.err.toFixed(0) ?? "?"} px de t 4 s`, aa < 1);

      // ---------------------------------------------------------------- 5
      await app.step("5 · lecture");
      // the clip played: its clock runs (the maps made again each frame), then a shot while moving, with and without the parts' motion
      await app.js(`__bh.gis.animate(${JSON.stringify(crane0)}, { playing: true, speed: 1, t: 1 })`);
      await app.js("(__bh.freeze(false), true)");
      await Bun.sleep(1500);
      const r1 = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!;
      await Bun.sleep(1000);
      const r2 = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!;
      console.log(
        `  playing: t ${r1.settings.t.toFixed(2)} → ${r2.settings.t.toFixed(2)}, posed ${r1.posed} → ${r2.posed}, running ${r2.running}`,
      );
      check(
        r2.settings.t > r1.settings.t + 0.6 && r2.running,
        `its clock runs (${r1.settings.t.toFixed(2)} → ${r2.settings.t.toFixed(2)} s in 1 s)`,
      );
      check(r2.posed - r1.posed > 20, `its maps made again each frame (${r2.posed - r1.posed} in 1 s)`);
      // (moving: its red pixels against its still ones — a ghost behind the hook without its own motion; observed, not a threshold)
      const redCount = async (file: string) => {
        const p = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
        let n = 0;
        for (let i = 0; i < p.data.length; i += p.channels) if (RED(p.data[i]!, p.data[i + 1]!, p.data[i + 2]!)) n++;
        return n;
      };
      // (slowly from its start: the hook moving within the frame, not lowered out of it)
      await app.js(`__bh.gis.animate(${JSON.stringify(crane0)}, { playing: true, speed: 0.4, t: 0 })`);
      await Bun.sleep(1200);
      await app.shot(`${OUT}/05-en-mouvement.png`);
      await app.js(`(__bh.renderer.ship.debugSkip.add("gis-anim-motion"), true)`);
      await Bun.sleep(800);
      await app.shot(`${OUT}/05-en-mouvement-sans-son-mouvement.png`);
      await app.js(`(__bh.renderer.ship.debugSkip.delete("gis-anim-motion"), true)`);
      const nMove = await redCount(`${OUT}/05-en-mouvement.png`),
        nNoMot = await redCount(`${OUT}/05-en-mouvement-sans-son-mouvement.png`);
      const nStill = await redCount(`${OUT}/03-t0.5.png`);
      console.log(`  red pixels: still ${nStill}, moving ${nMove}, moving without its motion ${nNoMot}`);
      check(
        nMove > 0.5 * nStill && nMove < 1.6 * nStill,
        `moving, the hook neither lost nor smeared (${nMove} red px against ${nStill} still)`,
      );
      // the game's time stopped (Space): nothing moves
      const paused = (await app.js<string>("__bh.game.pause(true)")) === "Paused";
      if (paused) {
        const p1 = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!.settings.t;
        await Bun.sleep(800);
        const p2 = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!.settings.t;
        check(p1 === p2, `the game paused: its clock stopped (${p1.toFixed(3)} → ${p2.toFixed(3)})`);
        await app.js("__bh.game.pause(false)");
      } else console.log("  (the game's time not stopped: not checked)");
      await app.stepDone(
        `t ${r1.settings.t.toFixed(1)} → ${r2.settings.t.toFixed(1)} s, rouge ${nMove} / ${nStill}`,
        r2.settings.t > r1.settings.t,
      );

      // ---------------------------------------------------------------- 6
      await app.step("6 · déclencheurs");
      // once, near 60 m: from 95 m nothing; from 35 m it runs to its end; back out it returns to its start
      const setT = await app.js<Row | string>(
        `__bh.gis.animate(${JSON.stringify(crane0)}, { clip: 0, mode: "once", trigger: "near", near: 60, speed: 1, playing: true, t: 0 })`,
      );
      check(typeof setT !== "string", `once, near 60 m set (${typeof setT === "string" ? setT : "ok"})`);
      await Bun.sleep(1200);
      const far = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!;
      check(far.settings.t === 0, `from 80 m: not started (t ${far.settings.t})`);
      await lookAt(0, 30, 22, 14);
      let near = far;
      for (let k = 0; k < 24 && near.settings.t < 8; k++) {
        await Bun.sleep(500);
        near = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!;
      }
      check(near.settings.t === 8, `within 60 m: played to its end and held (t ${near.settings.t.toFixed(2)})`);
      await app.shot(`${OUT}/06-proche-fin.png`);
      await lookAt(0, 80, 40, 14);
      let back = near;
      for (let k = 0; k < 24 && back.settings.t > 0; k++) {
        await Bun.sleep(500);
        back = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!;
      }
      check(back.settings.t === 0, `back out of 60 m: played back to its start (t ${back.settings.t.toFixed(2)})`);
      // select: runs while the crane is selected
      await app.js(`__bh.gis.animate(${JSON.stringify(crane0)}, { mode: "loop", trigger: "select", t: 0 })`);
      await Bun.sleep(700);
      const unsel = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!.settings.t;
      await app.js(`(__bh.gis.select(${JSON.stringify(crane0)}), true)`);
      await Bun.sleep(1000);
      const sel = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!.settings.t;
      check(unsel === 0 && sel > 0.5, `select: still while not selected (${unsel}), running once selected (${sel.toFixed(2)})`);
      await app.stepDone(
        `proche → ${near.settings.t.toFixed(1)} s, loin → ${back.settings.t.toFixed(1)} s, sélection ${sel.toFixed(1)} s`,
        back.settings.t === 0,
      );

      // ---------------------------------------------------------------- 7
      await app.step("7 · la carte");
      await app.js("__bh.gis.open()");
      await app.js(`(__bh.gis.select(${JSON.stringify(crane0)}), true)`);
      const card = await app.waitOptional(`!!document.querySelector("[data-testid=gis-card-anim]")`, 5000);
      check(!!card, "the card's animation controls shown");
      await app.shot(`${OUT}/07-carte.png`);
      const before = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!.settings.playing;
      await app.click("[data-testid=gis-anim-play]");
      await Bun.sleep(300);
      const after = (await app.js<Row[]>(`__bh.gis.animations(${JSON.stringify(crane0)})`))[0]!;
      check(after.settings.playing === !before, `⏯ by a real click: playing ${before} → ${after.settings.playing}`);
      check(after.from === "player", `the player's settings now (${after.from})`);
      await app.stepDone(`lecture ${before} → ${after.settings.playing}`, after.settings.playing === !before);

      // ---------------------------------------------------------------- 8
      await app.step("8 · conservé");
      await app.js(
        `__bh.gis.animate(${JSON.stringify(crane0)}, { mode: "pingpong", speed: 0.5, trigger: "always", playing: false, t: 3 })`,
      );
      await app.js("__bh.gis.flush()");
      await app.load(HASH);
      await app.js(SETUP);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "after the reload: open()");
      check((await lookAt(0, 80, 40, 14)) === null, "after the reload: look() at the crane");
      // (the camera put again once the ground is in and the compiles done: before it, the relief's heights coarse — runs
      // 20261206-000535 and -000931 looked at the valley, the ground's rays still compiling)
      const groundAgain = await app.waitProgress(ready, "the ground after the reload", { stallMs: 30_000, maxMs: 60_000 }).then(
        () => true,
        (e) => (console.log(`  (not in: ${String(e).slice(0, 300)})`), false),
      );
      check(groundAgain, "after the reload: the ground in within 60 s");
      await app.settled(60_000);
      check((await lookAt(0, 80, 40, 14)) === null, "after the reload: look() again on the ground loaded");
      await app.js("(__bh.gis.open(false), true)");
      console.log(`  the camera: ${JSON.stringify(await app.js("__bh.gis.camera()?.p0 ?? null"))}`);
      const kept = (await app.waitOptional(
        `(() => { __bh.touch(); const r = __bh.gis.animations(${JSON.stringify(crane0)})[0]; return r && r.drawn ? r : null; })()`,
        30_000,
      )) as Row | null;
      console.log(`  after the reload: ${JSON.stringify(kept?.settings)} (${kept?.from})`);
      check(
        !!kept &&
          kept.from === "player" &&
          kept.settings.mode === "pingpong" &&
          kept.settings.speed === 0.5 &&
          !kept.settings.playing &&
          kept.settings.t === 3,
        "after a reload: the settings and the time put back",
      );
      await app.js(`(() => { ${PROJ}; return 1; })()`);
      const rk = await poseAt(3, "08-apres-rechargement");
      const rh = rk.out.hook;
      check(!!rh && !hidden(rh) && rh.err <= tolOf(rh), `after a reload: the hook at t 3 s where it should be (${fmt(rk.out)})`);
      await app.stepDone(kept ? `${kept.settings.mode} ${kept.settings.speed}× t ${kept.settings.t}` : "non remis", !!kept);

      // ---------------------------------------------------------------- 9
      await app.step("9 · Khronos");
      await app.js("(__bh.freeze(false), true)");
      check((await lookAt(158, 75, 14, 8)) === null, "look() at BoxAnimated and InterpolationTest");
      await Bun.sleep(1500);
      const all = await app.js<Row[]>("(__bh.touch(), __bh.gis.animations())");
      console.log(`  animated: ${JSON.stringify(all.map((r) => ({ id: r.id, clips: r.clips.length, groups: r.groups, drawn: r.drawn })))}`);
      check(all.length >= 3, `three animated objects (${all.length})`);
      for (const k of [0, 1, 2]) {
        await app.shot(`${OUT}/09-khronos-${k}.png`);
        await Bun.sleep(700);
      }
      await app.stepDone(`${all.length} objets animés`, all.length >= 3);

      // ---------------------------------------------------------------- 10
      await app.step("10 · notes");
      const notes = await app.js<string[]>(`__bh.gis.state().sources.find((s) => s.id === ${JSON.stringify(kz.id)})?.notes ?? []`);
      console.log(`  the source's notes: ${JSON.stringify(notes)}`);
      check(!notes.some((n) => /not played|not drawn|moved with their parents/i.test(n)), "nothing noted as not played or not drawn");
      check(app.cdp.errors.length === 0, `no page error (${JSON.stringify(app.cdp.errors).slice(0, 300)})`);
      await app.stepDone(`${problems.length} problème(s)`, !problems.length);
    } finally {
      await Bun.write(`${OUT}/errs.json`, JSON.stringify(errs, null, 1));
      if (kzId) await app.js(`(__bh.gis.remove(${JSON.stringify(kzId)}), true)`).catch(() => {});
      await app.js("(__bh.freeze(false), true)").catch(() => {});
      console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      app.close();
    }
    if (problems.length) console.log(`  ${problems.length} check(s) failed:\n    - ${problems.join("\n    - ")}`);
    expect(problems).toEqual([]);
  },
  600_000,
);

test.skipIf(!E2E)(
  "the shipped OSM tower cranes example opens at Hirtshals and its crane can be paused",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const { elements }: { elements: unknown[] } = await Bun.file(
      new URL("../../assets/gis-samples/osm-tower-cranes.json", import.meta.url),
    ).json();
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps(["Importer les grues OSM", "Vérifier la grue de Hirtshals", "Arrêter l’animation", "Voir les formes documentées"]);
    try {
      await app.step("Importer les grues OSM");
      await app.js(`(() => {
      Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0 });
      __bh.game.setDate("2026-07-10T12:00:00Z");
      __bh.touch();
      return true;
    })()`);
      const defaults = `__bh.gis.sources().filter((s) => s.state === "ready" &&
        ["Tour Eiffel", "Cranes of the World · OpenStreetMap"].includes(s.title))`;
      await app.waitProgress(`${defaults}.length === 2`, "la Tour Eiffel et les Grues du monde actives par défaut", { maxMs: 30_000 });
      expect(await app.js<boolean>(`${defaults}.every((s) => __bh.gis.layers(s.id).some((l) => l.shown))`)).toBe(true);
      expect(await app.js("__bh.gis.open()")).toBeNull();
      expect(
        await app.js<boolean>(`(() => {
      const field = document.querySelector("[data-testid=gis-examples]");
      field.value = "osm-tower-cranes";
      const found = field.value === "osm-tower-cranes";
      field.dispatchEvent(new Event("change", { bubbles: true }));
      return found;
    })()`),
      ).toBe(true);
      const query = '__bh.gis.find("https://www.openstreetmap.org/node/4762276268")[0]?.id';
      await app.waitProgress(`!!(${query})`, "la fiche OSM de Hirtshals", { maxMs: 30_000 });
      expect(await app.js<number>('__bh.gis.find("tower_crane", 10000).length')).toBe(elements.length);
      await app.stepDone(`${elements.length} grues importées`);

      await app.step("Vérifier la grue de Hirtshals");
      const id = JSON.stringify(await app.js<string>(query));
      const row = `__bh.gis.animations(${id})[0]`;
      await app.js(`(__bh.gis.select(${id}), __bh.touch(), true)`);
      await app.waitProgress(`(${row}?.drawn && ${row}?.running && ${row}?.posed > 2) === true`, "grue de Hirtshals affichée et animée", {
        maxMs: 60_000,
      });
      const check = await app.js(`({
      at: __bh.gis.state().models.placed.find((m) => m.id === ${id}),
      masks: __bh.gis.state().models.masks,
      height: __bh.gis.state().selected.props.model_height_m,
      reach: __bh.gis.state().selected.props.model_reach_m,
      shape: __bh.gis.state().selected.props.model_shape,
      source: ${row}.from
    })`);
      expect(check).toMatchObject({
        at: { lat: 57.7167204, lon: 10.5882089 },
        masks: 0,
        height: "41",
        reach: "60",
        shape: "modern",
        source: "attributes",
      });
      await app.stepDone("41 m de hauteur, 60 m de portée");

      await app.step("Arrêter l’animation");
      await app.waitProgress('!!document.querySelector("[data-testid=gis-card-anim]")', "la fiche propose les commandes d’animation", {
        maxMs: 5_000,
      });
      await app.click("[data-testid=gis-anim-play]");
      await app.waitProgress(`${row}?.settings.playing === false && ${row}?.running === false`, "animation arrêtée", { maxMs: 15_000 });
      await app.shot(`${OUT}/osm-hirtshals-card.png`);
      expect(await app.js("__bh.gis.open(false)")).toBeNull();
      await app.js("(__bh.gis.select(null), true)");
      const awaitBackdrop = async (label: string) => {
        await app.dataSettled(label, { maxMs: 45_000 }).catch((e) => {
          // The model's assertions are independent of whether the external scenery finishes its download for the capture.
          console.log(`  (capture avec décor partiel : ${String(e)})`);
        });
      };
      await awaitBackdrop("le décor de Hirtshals");
      for (const t of [0, 24]) {
        await app.js(`(__bh.gis.animate(${id}, { playing: false, t: ${t} }), __bh.touch(), true)`);
        await app.settled(60_000);
        await app.shot(`${OUT}/osm-hirtshals-${t}s.png`);
      }
      expect(
        await app.js(`__bh.gis.look({ lat: 57.71698, lon: 10.58802, agl: 38 }, { lat: 57.7167204, lon: 10.58818, agl: 36 })`),
      ).toBeNull();
      await app.js(`(__bh.gis.animate(${id}, { playing: false, t: 0 }), __bh.touch(), true)`);
      await awaitBackdrop("le décor derrière la cabine");
      await app.settled(60_000);
      await app.shot(`${OUT}/osm-hirtshals-detail.png`);
      await app.stepDone("deux poses et gros plan de cabine");

      await app.step("Voir les formes documentées");
      const sites = [
        {
          name: "WOLFF 8060 · Anvers",
          osm: "way/1018515500",
          shape: "wolff",
          lat: 51.2554528,
          lon: 4.35324,
          distance: 0.00094,
          height: 34,
          aim: 24,
          paused: false,
        },
        {
          name: "Finnieston · Glasgow",
          osm: "relation/7279150",
          shape: "finnieston",
          lat: 55.8582995,
          lon: -4.2845663,
          distance: 0.00096,
          height: 42,
          aim: 28,
          paused: true,
        },
        {
          name: "Hensen · Den Helder",
          osm: "node/12862557788",
          shape: "hensen",
          lat: 52.9591048,
          lon: 4.7697482,
          distance: 0.00059,
          height: 18,
          aim: 15,
          paused: true,
        },
        {
          name: "Hammerhead · Bremerton",
          osm: "way/949893537",
          shape: "bremerton",
          lat: 47.5580808,
          lon: -122.63021,
          distance: 0.00145,
          height: 56,
          aim: 41,
          paused: true,
        },
      ];
      for (const site of sites) {
        await app.scenario(site.name);
        const query = JSON.stringify(`https://www.openstreetmap.org/${site.osm}`);
        const featureId = JSON.stringify(await app.js<string>(`__bh.gis.find(${query})[0].id`));
        expect(
          await app.js(`__bh.gis.look({ lat: ${site.lat - site.distance}, lon: ${site.lon + site.distance * 0.25}, agl: ${site.height} },
          {lat: ${site.lat}, lon: ${site.lon}, agl: ${site.aim}})`),
        ).toBeNull();
        const animation = `__bh.gis.animations(${featureId})[0]`;
        await app.waitProgress(`${animation}?.drawn === true`, `${site.name} affichée`, { maxMs: 60_000 });
        const state = await app.js(`(() => {
          __bh.gis.select(${featureId});
          return {
            shape: __bh.gis.state().selected.props.model_shape,
            playing: ${animation}.settings.playing,
            masks: __bh.gis.state().models.masks,
          };
        })()`);
        expect(state).toEqual({ shape: site.shape, playing: !site.paused, masks: site.shape === "finnieston" ? 1 : 0 });
        await app.js(`(__bh.gis.select(null), __bh.gis.animate(${featureId}, { playing: false, t: 0 }), __bh.touch(), true)`);
        await awaitBackdrop(`le décor de ${site.name}`);
        await app.settled(60_000);
        await app.shot(`${OUT}/osm-${site.shape}.png`);
      }
      await app.stepDone("4 formes documentées affichées");
      expect(app.cdp.errors).toEqual([]);
    } finally {
      app.close();
    }
  },
  480_000,
);
