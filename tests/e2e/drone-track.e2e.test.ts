import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { DRONE_MANIFEST } from "../../src/gis/drone-package";
import { unzip } from "../../src/gis/zip";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// contract — The drone's track at its height in the GIS (docs/PLAN-DRONE-AAA.md D1): the workshop's synthetic package
// (tests/fixtures/drone/concorde.kmz: an orbit of 60 m at 40 m over Place de la Concorde, Paris) imported as any KMZ, its gx:Track
// drawn by the « gis lines » pass where it flew, its shadow laid on the ground by the drape. Seen from 260 m south, 120 m up:
//   - the orbit's points at 40 m: the track's amber within 4 px of each (the line at its height, not on the ground);
//   - its shadow: the ground under the orbit changed against the same view with the layer hidden;
//   - an extruded block (a KML Polygon, 87 m) set between the camera and the orbit's south point: that point hidden, the north
//     point (its ray passing over the block) and the east and west ones (beside it) still seen — the depth test, with step 3 as
//     its positive witness;
//   - the layer hidden: the pass not drawn at all (no segment, `lines.shown` false — the « GIS closed = zero » rule);
//   - its GPU time on this Mac.
// Steps: 1 boot · 2 the package · 3 the track and its shadow · 4 hidden behind a block · 5 hidden layer, cost.
// Shots in remote-results/drone-track/. Each failed check is collected (the test goes on) and said at the end.
// Duration: ~3–5 min on this Mac (Paris tiles from the e2e cache; the cost: 9 × 120 frames).
// Done when: the five steps' checks said.
afterAll(stopServer);

const OUT = "remote-results/drone-track";
const HASH = "scene=game:artemis";
const FIX = `${import.meta.dir}/../fixtures/drone/concorde.kmz`;
const OB = { lat: 48.865556, lon: 2.321236 };
const R = 60;
const mLat = 111_132.954 - 559.822 * Math.cos((2 * OB.lat * Math.PI) / 180);
const mLon = 111_319.49 * Math.cos((OB.lat * Math.PI) / 180);
const at = (e: number, n: number) => ({ lat: OB.lat + n / mLat, lon: OB.lon + e / mLon });
const CAM = { ...at(0, -260), agl: 120 };

/** the block between the camera and the orbit's south point: 20 m across, 10 m deep, 87 m over the ground, 160 m south */
const BLOCK_KML = () => {
  const c = [at(-10, -165), at(10, -165), at(10, -155), at(-10, -155), at(-10, -165)].map((p) => `${p.lon},${p.lat},87`).join(" ");
  return `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>block</name>
<Placemark><name>block</name><Style><PolyStyle><color>ff606060</color></PolyStyle></Style><Polygon><extrude>1</extrude>
<altitudeMode>relativeToGround</altitudeMode><outerBoundaryIs><LinearRing><coordinates>${c}</coordinates></LinearRing></outerBoundaryIs>
</Polygon></Placemark></Document></kml>`;
};

type Pt = { x: number; y: number; fx: number; fy: number; dist: number } | null;
const amber = (r: number, g: number, b: number) => {
  const M = Math.max(r, g, b),
    m = Math.min(r, g, b);
  if (M < 140 || (M - m) / M < 0.45) return false;
  const h = M === r ? (((g - b) / (M - m)) % 6) * 60 : M === g ? ((b - r) / (M - m) + 2) * 60 : ((r - g) / (M - m) + 4) * 60;
  const hue = (h + 360) % 360;
  return hue >= 25 && hue <= 55;
};

test.skipIf(!E2E)(
  "the drone's track at its height (PLAN-DRONE-AAA D1): line, shadow, hidden behind a block, nothing when hidden",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const kmz = new Uint8Array(await Bun.file(FIX).arrayBuffer());
    const man = JSON.parse(new TextDecoder().decode((await unzip(kmz)).get(DRONE_MANIFEST)!));
    const g0: number = man.flights[0].takeoff.h;
    const app = await App.boot({ width: 1440, height: 900, hash: HASH, tiles: true });
    app.steps(["1 · démarrage", "2 · le paquet", "3 · la trace et son ombre", "4 · cachée derrière un bloc", "5 · calque caché, coût"]);
    const projector = `(() => { window.__gisToScreen = (lat, lon, h) => {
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
      const fx = 0.5 + x / z / (tan * aspect) / 2, fy = 0.5 - y / z / tan / 2;
      return { x: r.left + fx * r.width, y: r.top + fy * r.height, fx, fy, dist: Math.hypot(...d) };
    }; return 1; })()`;
    const toScreen = (lat: number, lon: number, h: number) => app.js<Pt>(`window.__gisToScreen(${lat}, ${lon}, ${h})`);
    /** amber pixels within `r` px of a point of the view (CSS px) in a shot */
    const amberNear = async (file: string, p: Pt, r = 4) => {
      if (!p) return -1;
      const img = readPng(new Uint8Array(await Bun.file(file).arrayBuffer()));
      const s = img.width / (await app.js<number>("innerWidth"));
      let n = 0;
      for (let y = Math.round((p.y - r) * s); y <= Math.round((p.y + r) * s); y++)
        for (let x = Math.round((p.x - r) * s); x <= Math.round((p.x + r) * s); x++) {
          if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue;
          const i = (y * img.width + x) * img.channels;
          if (amber(img.data[i]!, img.data[i + 1]!, img.data[i + 2]!)) n++;
        }
      return n;
    };
    /** pixels changed by more than 60 (sum of channels) within `r` px of a point between two shots */
    const changedNear = async (a: string, b: string, p: Pt, r = 4) => {
      if (!p) return -1;
      const A = readPng(new Uint8Array(await Bun.file(a).arrayBuffer())),
        B = readPng(new Uint8Array(await Bun.file(b).arrayBuffer()));
      const s = A.width / (await app.js<number>("innerWidth"));
      let n = 0;
      for (let y = Math.round((p.y - r) * s); y <= Math.round((p.y + r) * s); y++)
        for (let x = Math.round((p.x - r) * s); x <= Math.round((p.x + r) * s); x++) {
          if (x < 0 || y < 0 || x >= A.width || y >= A.height) continue;
          const i = (y * A.width + x) * A.channels;
          const d =
            Math.abs(A.data[i]! - B.data[i]!) + Math.abs(A.data[i + 1]! - B.data[i + 1]!) + Math.abs(A.data[i + 2]! - B.data[i + 2]!);
          if (d > 60) n++;
        }
      return n;
    };
    const ready = `(() => { const r = __bh.renderer, sc = r.earthScenery.stats(); __bh.touch();
      return r.earthMaps.tier === "high" && r.earthTiles.pending === 0 && r.earthTiles.orthoPending === 0 && !r.earthSurface.pending
        && (sc.status === "ready" || sc.status === "altitude") && !sc.pending; })()`;
    const groundIn = async (what: string) => {
      // (Paris's relief at its finest can come late — 164 tiles still out at 65 s, run 3 of 10 Dec —: 30 s without progress fails)
      const ok = await app.waitProgress(ready, what, { stallMs: 30_000, maxMs: 120_000 }).then(
        () => true,
        (e) => (console.log(`  (not in: ${String(e).slice(0, 300)})`), false),
      );
      check(ok, `${what} in within 120 s`);
      await app.settled(60_000);
    };
    type State = {
      tracks: {
        id: string;
        name: string;
        track: { n: number; seconds: number; gaps: number[][]; quality: { heights: string } } | null;
        private: boolean | null;
      }[];
      lines: { shown: boolean; drawn: number; segs: number; veil: number } | null;
      sources: { id: string; state: string; error?: string | null }[];
    };
    const state = () => app.js<State>("(__bh.touch(), __bh.gis.state())");
    const orbit = (deg: number) => {
      const a = (deg * Math.PI) / 180;
      return { ...at(R * Math.sin(a), R * Math.cos(a)), h: g0 + 40 };
    };
    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { ship: false, earthPipeline: "raster", dof: false, motionBlur: 0 });
        __bh.game.setDate("2026-06-21T12:00:00Z"); __bh.touch(); return 1; })()`);
      await app.js(projector);
      check((await app.js<string | null>("__bh.gis.open()")) === null, "open() in the free camera without a craft");
      await app.stepDone("prêt", true);

      // ---------------------------------------------------------------- 2
      await app.step("2 · le paquet");
      const src = await app.js<{ id: string; state: string; error: string | null }>(
        `__bh.gis.addFile("concorde.kmz", new Uint8Array(${JSON.stringify([...kmz])}))`,
      );
      check(src.state === "ready", `the package ready (${src.state}${src.error ? `: ${src.error}` : ""})`);
      const s2 = await state();
      const T = s2.tracks[0];
      console.log(`  tracks: ${JSON.stringify(s2.tracks)}`);
      check(s2.tracks.length === 1 && T?.name === "Concorde (synthetic)", "one track, its name");
      check(T?.track?.n === 1202 && Math.abs((T?.track?.seconds ?? 0) - 125) < 1e-6, "its 1202 samples over 125 s");
      check(JSON.stringify(T?.track?.gaps) === "[[75,80]]", "its gap 75–80 s");
      check(T?.track?.quality.heights === "exact" && T?.private === false, "exact heights, not private");
      await app.stepDone("paquet lu", problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · la trace et son ombre");
      check(
        (await app.js<string | null>(`__bh.gis.look(${JSON.stringify(CAM)}, ${JSON.stringify({ ...OB, agl: 40 })})`)) === null,
        "look() at the orbit from 260 m south, 120 m up",
      );
      await groundIn("Paris's ground and buildings");
      check(
        (await app.waitOptional("(__bh.touch(), __bh.gis.state().lines?.shown === true)", 20_000)) !== null,
        "the lines pass shown within 20 s",
      );
      const s3 = await state();
      console.log(`  lines: ${JSON.stringify(s3.lines)}`);
      check(!!s3.lines?.shown && (s3.lines?.segs ?? 0) > 50 && (s3.lines?.veil ?? 0) > 300, "the pass drawn: its segments and its curtain");
      const shotA = `${OUT}/3-track.png`;
      await app.shot(shotA);
      const pts = [0, 45, 90, 135, 180, 225, 270, 315].map((d) => ({ d, ...orbit(d) }));
      const seen: number[] = [];
      for (const p of pts) seen.push(await amberNear(shotA, await toScreen(p.lat, p.lon, p.h)));
      console.log(`  amber near the orbit's points (0°…315°): ${seen.join(", ")}`);
      check(seen.filter((n) => n > 2).length >= 7, "the track's amber at ≥ 7 of the orbit's 8 points at 40 m");
      // (its ground: the same view with the track's layer hidden)
      const layer = await app.js<string>(`__bh.gis.layers(${JSON.stringify(src.id)})[0].id`);
      await app.js(`__bh.gis.show(${JSON.stringify(layer)}, false)`);
      await app.settled(20_000);
      const shotB = `${OUT}/3-hidden.png`;
      await app.shot(shotB);
      const shadow: number[] = [];
      for (const p of pts) shadow.push(await changedNear(shotA, shotB, await toScreen(p.lat, p.lon, g0 + 0.2), 3));
      console.log(`  changed under the orbit (its shadow on the ground): ${shadow.join(", ")}`);
      check(shadow.filter((n) => n > 2).length >= 6, "its shadow on the ground under ≥ 6 of the 8 points");
      const s3b = await state();
      check(s3b.lines?.shown === false, "the layer hidden: the lines' pass not drawn (`lines.shown` false)");
      await app.stepDone("trace à sa hauteur, ombre au sol", problems.length === 0);

      // ---------------------------------------------------------------- 4
      await app.step("4 · cachée derrière un bloc");
      await app.js(`__bh.gis.show(${JSON.stringify(layer)}, true)`);
      const blk = await app.js<{ id: string; state: string }>(`__bh.gis.addFile("block.kml", ${JSON.stringify(BLOCK_KML())})`);
      check(blk.state === "ready", "the block's KML ready");
      check(
        (await app.waitOptional("(__bh.touch(), (__bh.gis.state().models?.drawn ?? 0) >= 1)", 20_000)) !== null,
        "the block drawn within 20 s",
      );
      await app.settled(20_000);
      const shotC = `${OUT}/4-block.png`;
      await app.shot(shotC);
      const south = await amberNear(shotC, await toScreen(orbit(180).lat, orbit(180).lon, orbit(180).h));
      const north = await amberNear(shotC, await toScreen(orbit(0).lat, orbit(0).lon, orbit(0).h));
      const east = await amberNear(shotC, await toScreen(orbit(90).lat, orbit(90).lon, orbit(90).h));
      const west = await amberNear(shotC, await toScreen(orbit(270).lat, orbit(270).lon, orbit(270).h));
      console.log(`  amber: south ${south} (behind the block), north ${north}, east ${east}, west ${west}`);
      check(south === 0, "the south point hidden behind the block");
      check(north > 2 && east > 2 && west > 2, "the north (over the block), east and west points still seen");
      await app.js(`__bh.gis.remove(${JSON.stringify(blk.id)})`);
      await app.stepDone("profondeur respectée", problems.length === 0);

      // ---------------------------------------------------------------- 5
      await app.step("5 · calque caché, coût");
      await app.js(`__bh.gis.show(${JSON.stringify(layer)}, true)`);
      await app.settled(10_000);
      // (the profiler OFF — its timestamps on every pass cost ~10 ms a frame on Apple, memory gpu-perf-measurement —: the GPU time
      // between completions, the median of 60 frames after 20 to settle)
      await app.js("(()=>{__bh.renderer.prof.enabled=false;return 1;})()");
      const measure = async (veil: boolean, segs: boolean) => {
        await app.js(`(()=>{const p=__bh.renderer.gisLines();p.levers.veil=${veil};p.levers.segs=${segs};__bh.touch();return true;})()`);
        const f0 = await app.js<number>("__bh.renderer.completedFrames");
        await app.waitFor(`(__bh.touch(), __bh.renderer.completedFrames >= ${f0 + 80})`, 60_000);
        const d = await app.js<number[]>("__bh.renderer.frameTelemetry.durationsMs.slice(-60)");
        const s = [...d].sort((x, y) => x - y);
        return { gpuFrameMs: s[s.length >> 1]!, gpu: [] as { pass: string; ms: number }[] };
      };
      // (the cost: the whole frame's GPU time — on Apple the passes' timestamps overlap: they added up to twice the frame and an empty
      // pass read 3.5 ms, runs 2–4 of 10 Dec. Three states alternated five times on the frozen view: the track drawn; its pass empty
      // — curtains and lines off by the levers —; its layer hidden — no pass, and no shadow drawn by the drape either. The lines'
      // own cost: drawn − empty, pair by pair; drape + an empty pass: empty − hidden)
      const runs: Record<"shown" | "empty" | "hidden", number[]> = { shown: [], empty: [], hidden: [] };
      for (let k = 0; k < 5; k++) {
        await app.js(`__bh.gis.show(${JSON.stringify(layer)}, true)`);
        runs.shown.push((await measure(true, true)).gpuFrameMs);
        runs.empty.push((await measure(false, false)).gpuFrameMs);
        await app.js(`__bh.gis.show(${JSON.stringify(layer)}, false)`);
        runs.hidden.push((await measure(true, true)).gpuFrameMs);
      }
      await app.js(`(()=>{const p=__bh.renderer.gisLines();p.levers.veil=true;p.levers.segs=true;return 1;})()`);
      const med = (v: number[]) => [...v].sort((x, y) => x - y)[v.length >> 1]!;
      const dLines = med(runs.shown.map((x, i) => x - runs.empty[i]!)),
        dRest = med(runs.empty.map((x, i) => x - runs.hidden[i]!));
      console.log(
        `  frame GPU, prof off (median of 60 frames, 5 alternations, this Mac): drawn ${med(runs.shown).toFixed(2)} ms, pass empty ` +
          `${med(runs.empty).toFixed(2)} ms, layer hidden ${med(runs.hidden).toFixed(2)} ms → the lines and curtains ${dLines.toFixed(2)} ms, ` +
          `the drape's shadow + an empty pass ${dRest.toFixed(2)} ms (pairs' medians; runs ${JSON.stringify(runs)})`,
      );
      check(dLines < 1, `the lines and curtains under 1 ms on the frame (${dLines.toFixed(2)} ms)`);
      await app.js(`__bh.gis.show(${JSON.stringify(layer)}, true)`);
      await app.settled(10_000);
      const d0 = (await state()).lines?.drawn ?? 0;
      await app.js(`__bh.gis.show(${JSON.stringify(layer)}, false)`);
      await app.settled(10_000);
      const d1 = (await state()).lines?.drawn ?? 0;
      const f1 = await app.js<number>("__bh.renderer.completedFrames");
      await app.waitFor(`(__bh.touch(), __bh.renderer.completedFrames >= ${f1 + 30})`, 30_000);
      const d2 = (await state()).lines?.drawn ?? 0;
      check(d2 === d1, `hidden: no frame drawn by the pass over 30 frames (${d0} → ${d1} → ${d2})`);
      await app.stepDone("zéro caché", problems.length === 0);
    } finally {
      await app.quit();
    }
    expect(problems).toEqual([]);
  },
  600_000,
);
