import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// PLAN-RENDU-VIDEO-AAA RV12 follow-up (5 Dec 2026, Sam: « fais un vrai coucher de soleil (vers le soleil) du pont de SF, raster qualité
// max, tracer temps réel qualité max, météo nuages puis fair (couverture nuageuse 0) et vérifions cette histoire de soleil et de rayons
// crépusculaires » — then: « pour la Terre, on ne doit pas utiliser le tracer, uniquement le raster, mais pour les nuages, on doit mettre
// le subsampling à ×1 »). A diagnostic: the Golden Gate seen from 3.2 km east of its mid-span, looking straight at the setting Sun
// between its towers (10 Jul 2026), at two moments — the Sun ~3° up, then ~0.5° —, in three set-ups of the raster pipeline at its best
// (scale 1, every pixel shaded, the scenery high and far, `quality: "ultra"`, the clouds' subsampling ×1 — `realtimeSubsampling` 1):
// under « cloudy », « cloudy » with the shafts of light cut (`TUNE_GSKIP` 8192: the clouds'
// shadows in the air — trace.wgsl N3 — off, the negative witness), and « fair » with no cloud at all (`earthClouds` 0). Time frozen for
// each state, every pipeline compiled before it is taken (`frameCompleteness`: 30 frames in a row with nothing compiling, no stand-in —
// a kernel variant such as the shafts' cut compiles first; captured during it, the image is a stand-in). For each: the live view as this
// Mac's screen gets it (`renderer.hdr` said), the interface hidden, the SDR image the Studio films
// (`exportRGBA(s, true)`), and the linear radiance (`renderer.sceneColor`: pre-exposed, before bloom and the tone curve) — the brightest
// pixel and where, the Sun's predicted pixel, a 160 × 90 grid of the luminance; the cloudy states twice (A/A: the noise) to judge the
// shafts' share. Out: remote-results/sunset-sun-rays/ (PNGs, rays.json), boards docs/progress/rendu-video/sunset-sun-<moment>.jpg.
// Duration: ~8 min on this Mac.
// Done when: every state shot and measured; the Sun's disc found (or not) in the linear image of each, the shafts' share against A/A.

afterAll(stopServer);
const OUT = "remote-results/sunset-sun-rays";
const BOARD = "docs/progress/rendu-video";
mkdirSync(OUT, { recursive: true });
const W = 1600;
const H = 900;
/** the bridge's mid-span, over its deck (over the sea [m]) */
const GG = { lat: 37.8199, lon: -122.4783 };
/** the eye: its distance from the mid-span, away from the Sun [m]; its height over the sea [m]; the field [°, vertical] */
const EYE = { dist: 3200, h: 60, fov: 40, pitch: 3 };
const DAY = "2026-07-10";
/** the Sun's two heights sought [°, geometric] */
const MOMENTS = [
  { key: "3deg", el: 3 },
  { key: "05deg", el: 0.5 },
];
const BASE = {
  ship: false,
  traffic: false,
  wind: 1,
  detailReach: "veryFar",
  earthScenery: "high",
  earthSceneryShadows: true,
  earthOrtho: true,
  earthOverture: true,
  earthDetail: true,
  volumetricClouds: true,
  refraction: true,
  quality: "ultra",
};
const PIPES = {
  raster: { earthPipeline: "raster", earthRasterScale: 1, earthRasterShading: "every", realtimeSubsampling: 1 },
} as const;
const SKIES = {
  cloudy: { weather: "cloudy", earthClouds: 1 },
  "cloudy-noshafts": { weather: "cloudy", earthClouds: 1 },
  fair: { weather: "fair", earthClouds: 0 },
} as const;
type Sky = keyof typeof SKIES;
type Pipe = keyof typeof PIPES;

type Meas = {
  w: number;
  h: number;
  exposure: number;
  max: { v: number; x: number; y: number };
  sun: { x: number; y: number; v: number };
  ring: number;
  grid: number[];
};

describe.skipIf(!E2E)("sunset at the Golden Gate: the Sun's disc and the shafts of light, raster at its best", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: W, height: H, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => app?.close());

  const ff = Bun.which("ffmpeg") ?? "/opt/homebrew/bin/ffmpeg";
  const rad = Math.PI / 180;

  /** the Sun's azimuth and height [°] seen from (lat, lon) at the scene's date now (the subsolar point; geometric) */
  const sunAt = async (lat: number, lon: number) => {
    const [d, l] = (await app.js<[number, number]>(`__bh.sys.subsolar("earth")`)).map((x) => x * rad) as [number, number];
    const p = lat * rad;
    const dl = l - lon * rad;
    const el = Math.asin(Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(dl)) / rad;
    const az =
      (Math.atan2(Math.sin(dl) * Math.cos(d), Math.cos(p) * Math.sin(d) - Math.sin(p) * Math.cos(d) * Math.cos(dl)) / rad + 360) % 360;
    return { az, el };
  };
  const setDate = (iso: string) => app.js(`(() => { __bh.game.setDate(${JSON.stringify(iso)}); __bh.refresh(); return 1; })()`);
  /** the minute (UTC) the Sun is `el` high over the bridge, between 02:40 and 04:00 */
  const minuteFor = async (el: number) => {
    let best = { iso: "", d: 99, az: 0, el: 0 };
    for (let m = 160; m <= 240; m += 1) {
      const iso = `${DAY}T${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00Z`;
      await setDate(iso);
      const s = await sunAt(GG.lat, GG.lon);
      if (Math.abs(s.el - el) < best.d) best = { iso, d: Math.abs(s.el - el), az: s.az, el: s.el };
    }
    return best;
  };

  /** the linear image's measures (in the page: only numbers come back) */
  const measure = (sunPx: { x: number; y: number }) =>
    app.js<Meas>(`(async () => {
      const c = await __bh.renderer.sceneColor(__bh.settings);
      const W = c.width, H = c.height, d = c.data, e = c.exposure;
      const L = (i) => (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) * e;
      let mv = -1, mx = 0, my = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = L(4 * (y * W + x)); if (v > mv) { mv = v; mx = x; my = y; } }
      const sx = Math.round(${sunPx.x} * W), sy = Math.round(${sunPx.y} * H);
      const at = (cx, cy, r) => { let s = 0, n = 0; for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++)
        if (x >= 0 && y >= 0 && x < W && y < H) { s += L(4 * (y * W + x)); n++; } return n ? s / n : 0; };
      // (the Sun's 5 × 5 about its predicted pixel; the glow: a ring 3–4 % of the height off it)
      const sv = at(sx, sy, 2);
      let rs = 0, rn = 0; const r0 = 0.03 * H, r1 = 0.04 * H;
      for (let y = Math.max(0, sy - r1); y < Math.min(H, sy + r1); y++) for (let x = Math.max(0, sx - r1); x < Math.min(W, sx + r1); x++) {
        const q = Math.hypot(x - sx, y - sy); if (q >= r0 && q < r1) { rs += L(4 * (Math.floor(y) * W + Math.floor(x))); rn++; } }
      const grid = [];
      for (let gy = 0; gy < 90; gy++) for (let gx = 0; gx < 160; gx++) {
        let s = 0, n = 0;
        for (let y = Math.floor(gy * H / 90); y < Math.floor((gy + 1) * H / 90); y += 2) for (let x = Math.floor(gx * W / 160); x < Math.floor((gx + 1) * W / 160); x += 2) { s += L(4 * (y * W + x)); n++; }
        grid.push(+(s / Math.max(n, 1)).toPrecision(4));
      }
      return { w: W, h: H, exposure: e, max: { v: mv, x: mx / W, y: my / H }, sun: { x: sx / W, y: sy / H, v: sv }, ring: rn ? rs / rn : 0, grid };
    })()`);
  /** the SDR image the Studio films (exportRGBA as shown), saved as a PNG */
  const sdr = async (file: string) => {
    const b64 = await app.js<string>(`(async () => {
      const r = await __bh.renderer.exportRGBA(__bh.settings, true);
      const cv = new OffscreenCanvas(r.width, r.height);
      cv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(r.data.buffer, r.data.byteOffset, r.data.byteLength), r.width, r.height), 0, 0);
      const b = new Uint8Array(await (await cv.convertToBlob({ type: "image/png" })).arrayBuffer());
      let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
      return btoa(s); })()`);
    await Bun.write(
      file,
      Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)),
    );
  };
  /** every pipeline compiled: 30 frames in a row with nothing compiling and no stand-in drawn; past `capS`, failed saying what */
  const compiled = async (label: string, capS = 180) => {
    const t0 = performance.now();
    let last = "";
    for (;;) {
      const c = await app.js<{ ok: boolean; why: string }>(`(async () => { const f = () => new Promise((q) => requestAnimationFrame(q));
        for (let i = 0, run = 0; i < 90; i++) { __bh.touch(); await f(); const r = __bh.renderer.frameCompleteness();
          if (r.compiling.length || r.standIns.length) { run = 0; var why = [...r.compiling, ...r.standIns].join(", "); } else if (++run >= 30) return { ok: true, why: "" }; }
        return { ok: false, why: why ?? "settling" }; })()`);
      const s = (performance.now() - t0) / 1000;
      if (c.ok) {
        if (s > 2) console.log(`  (${label}: compiled in ${s.toFixed(1)} s)`);
        return;
      }
      last = c.why;
      await app.progress(`${label} : compilation ${s.toFixed(0)} / ${capS} s`, last);
      if (s > capS) throw new Error(`${label}: still compiling after ${capS} s — ${last}`);
    }
  };
  const frames = (n: number) =>
    app.js(
      `(async () => { const f = () => new Promise((q) => requestAnimationFrame(q)); for (let i = 0; i < ${n}; i++) { __bh.touch(); await f(); } return 1; })()`,
    );

  test("the Sun and the shafts, three set-ups at two moments", async () => {
    await app.scenario("Coucher de soleil vers le Soleil au Golden Gate : le disque et les rayons, raster et traceur au maximum");
    const states: { pipe: Pipe; sky: Sky }[] = [];
    for (const pipe of Object.keys(PIPES) as Pipe[]) for (const sky of Object.keys(SKIES) as Sky[]) states.push({ pipe, sky });
    app.steps(["l'heure des deux hauteurs du Soleil, l'œil", ...states.map((s) => `${s.pipe} · ${s.sky}`)]);
    await app.step("l'heure des deux hauteurs du Soleil, l'œil");
    await app.js(
      `(() => { Object.assign(__bh.settings, ${JSON.stringify(BASE)}); document.body.classList.add("hide-ui"); __bh.freeze(false); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor("!__bh.camera.piloting", 20_000);
    const when = [];
    for (const m of MOMENTS) when.push({ ...m, ...(await minuteFor(m.el)) });
    // (the eye: from the mid-span, 3.2 km away from the Sun at the first moment; its height over the sea, the geoid's N added)
    const N = await app.js<number>(`__bh.sys.geoid(${GG.lat}, ${GG.lon})`);
    const back = (when[0]!.az + 180) * rad;
    const eye = {
      lat: GG.lat + (EYE.dist * Math.cos(back)) / 6_371_000 / rad,
      lon: GG.lon + (EYE.dist * Math.sin(back)) / (6_371_000 * Math.cos(GG.lat * rad)) / rad,
    };
    // (the heading straight at the Sun; the look 3° up — the horizon a little under the middle)
    const look = (az: number) => ({ heading: az, pitch: EYE.pitch });
    console.log(`  moments: ${JSON.stringify(when)} · eye ${eye.lat.toFixed(5)}, ${eye.lon.toFixed(5)} (N ${N.toFixed(1)} m)`);
    await app.stepDone(when.map((w) => `${w.iso.slice(11, 16)} UTC : Soleil ${w.el.toFixed(2)}°, az ${w.az.toFixed(1)}°`).join(" · "));

    const out: Record<string, unknown>[] = [];
    for (const st of states) {
      await app.step(`${st.pipe} · ${st.sky}`);
      await app.js(`(() => { __bh.freeze(false); Object.assign(__bh.settings, ${JSON.stringify({ ...PIPES[st.pipe], ...SKIES[st.sky] })});
        __bh.renderer.tune = ${st.sky === "cloudy-noshafts" ? "{ TUNE_GSKIP: 8192 }" : "{}"}; __bh.refresh(); return 1; })()`);
      for (const w of when) {
        await setDate(w.iso);
        const sun = await sunAt(eye.lat, eye.lon);
        const l = look(sun.az);
        const place = `__bh.film.eye(${eye.lat}, ${eye.lon}, ${EYE.h + N}, ${l.heading}, ${l.pitch}, ${EYE.fov})`;
        expect(await app.js<boolean | undefined>(place)).not.toBe(false);
        await app
          .dataSettled(`sunset ${st.pipe}`, { maxMs: 90_000 })
          .catch((e) => console.log(`  (not settled: ${String(e).slice(0, 160)})`));
        await app.settled(180_000);
        // (time held for the state: the clouds still between the shots — the A/A and the shafts' A/B the same sky)
        await app.js(`(() => { __bh.freeze(true); ${place}; return 1; })()`);
        await compiled(`${st.pipe} · ${st.sky} · ${w.key}`);
        await frames(90);
        const tag = `${st.pipe}-${st.sky}-${w.key}`;
        // (the Sun's predicted pixel — geometric: the air lifts it a little —, straight ahead, (el − pitch) up)
        const sunPx = { x: 0.5, y: 0.5 - Math.tan((sun.el - l.pitch) * rad) / Math.tan((EYE.fov / 2) * rad) / 2 };
        await app.shot(`${OUT}/${tag}-live.png`);
        await sdr(`${OUT}/${tag}-sdr.png`);
        const a = await measure(sunPx);
        let aa: Meas | null = null;
        if (st.sky !== "fair") {
          await frames(30);
          aa = await measure(sunPx);
        }
        const info = await app.js<Record<string, unknown>>(
          `({ hdr: __bh.renderer.hdr, setHdr: __bh.settings.hdr, tonemap: __bh.settings.tonemap, bloom: __bh.settings.bloom, lensFlare: __bh.settings.lensFlare,
             pipeline: __bh.settings.earthPipeline, raster: !!__bh.renderer.rasterPrimaryNow, tune: __bh.renderer.tune, size: [__bh.renderer.size.width, __bh.renderer.size.height] })`,
        );
        const sdrY = (() => {
          const r = Bun.spawnSync([
            ff,
            "-v",
            "info",
            "-i",
            `${OUT}/${tag}-sdr.png`,
            "-vf",
            "signalstats,metadata=print:key=lavfi.signalstats.YAVG",
            "-f",
            "null",
            "-",
          ]);
          return Number(/YAVG=([\d.]+)/.exec(r.stderr.toString())?.[1] ?? Number.NaN);
        })();
        const row = { tag, pipe: st.pipe, sky: st.sky, moment: w.key, iso: w.iso, sun, sunPx, info, sdrY, lin: a, aa };
        out.push(row);
        console.log(
          `  ${tag}: Sun ${sun.el.toFixed(2)}° · linear max ${a.max.v.toFixed(2)} at (${a.max.x.toFixed(3)}, ${a.max.y.toFixed(3)}) · at the Sun ${a.sun.v.toFixed(2)} · ring ${a.ring.toFixed(3)} · exposure ${a.exposure.toFixed(3)} · SDR Y ${sdrY} · ${JSON.stringify(info)}`,
        );
        await app.js(`(() => { __bh.freeze(false); return 1; })()`);
      }
      await app.stepDone(
        out
          .filter((r) => r.pipe === st.pipe && r.sky === st.sky)
          .map((r) => `${r.moment} : max ${(r.lin as Meas).max.v.toFixed(1)}, Soleil ${(r.lin as Meas).sun.v.toFixed(1)}`)
          .join(" · "),
      );
    }
    await app.js(`(() => { __bh.renderer.tune = {}; return 1; })()`);
    // (the shafts' share: the cloudy against the no-shafts state, over the grid, beside the A/A — mean |ΔL| / mean L)
    const share = (a: number[], b: number[]) => {
      let d = 0,
        s = 0;
      for (let i = 0; i < a.length; i++) {
        d += Math.abs(a[i]! - b[i]!);
        s += (a[i]! + b[i]!) / 2;
      }
      return +(d / Math.max(s, 1e-9)).toFixed(4);
    };
    const shafts: Record<string, unknown>[] = [];
    for (const pipe of Object.keys(PIPES) as Pipe[])
      for (const w of when) {
        const c = out.find((r) => r.pipe === pipe && r.sky === "cloudy" && r.moment === w.key);
        const n = out.find((r) => r.pipe === pipe && r.sky === "cloudy-noshafts" && r.moment === w.key);
        if (!c || !n) continue;
        const cl = c.lin as Meas;
        const nl = n.lin as Meas;
        shafts.push({
          pipe,
          moment: w.key,
          ab: share(cl.grid, nl.grid),
          aa: share(cl.grid, (c.aa as Meas).grid),
          aaNo: share(nl.grid, (n.aa as Meas).grid),
        });
      }
    console.log(`  shafts (relative |ΔL|, A/B vs A/A): ${JSON.stringify(shafts)}`);
    await Bun.write(`${OUT}/rays.json`, `${JSON.stringify({ when, eye, N, out, shafts }, null, 1)}\n`);
    // (the boards: one a moment — a row a set-up, the live view | the SDR film image)
    for (const w of when) {
      const tags = states.map((s) => `${s.pipe}-${s.sky}-${w.key}`);
      const sc = "scale=800:450";
      const inputs = tags.flatMap((t) => ["-i", `${OUT}/${t}-live.png`, "-i", `${OUT}/${t}-sdr.png`]);
      const n = tags.length * 2;
      const f = [...Array(n).keys()].map((i) => `[${i}:v]${sc}[v${i}]`).join(";");
      const rows = tags.map((_, r) => `[v${2 * r}][v${2 * r + 1}]hstack=2[r${r}]`).join(";");
      const all = `${tags.map((_, r) => `[r${r}]`).join("")}vstack=${tags.length}`;
      Bun.spawnSync([
        ff,
        "-v",
        "error",
        "-y",
        ...inputs,
        "-filter_complex",
        `${f};${rows};${all}`,
        "-frames:v",
        "1",
        "-q:v",
        "3",
        `${BOARD}/sunset-sun-${w.key}.jpg`,
      ]);
    }
    for (const r of out) expect(Number.isFinite((r.lin as Meas).max.v)).toBe(true);
    expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
  }, 2_400_000);
});
