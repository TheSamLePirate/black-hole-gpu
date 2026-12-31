import { afterAll, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { costTold, type NearCost } from "./lib/near-cost";
// The near sea (docs/PLAN-MER-PROCHE-AAA.md, src/sea/near-sea.ts) in the game: off the Almanarre (Hyères), a 1.6 m swell of 10 s
// imposed; the free camera at the water's edge, in the breakers, over the bar and under water. Each view: the water drawn (its state),
// no GPU error, a shot, the frame's GPU time with it and without. What a pass teaches: the module loads, runs on the game's device and
// stands in its image; a failure: the state says which step it stopped at.
// Duration: ~2 min. NEAR_VIEWS=edge,under: some of them; NEAR_COST=0: no timings; NEAR_JS: a file of page code run at each view,
// its answer printed and the view taken again after it.
afterAll(stopServer);
const OUT = process.env.NEAR_OUT ?? `remote-results/near-sea${process.env.NEAR_SPOT ? `-${process.env.NEAR_SPOT}` : ""}`;
/** metres off the shore, height over the sea [m], the heading's turn from the open sea [°], pitch [°] */
const VIEWS: Record<string, [number, number, number, number]> = {
  edge: [-3, 2.8, 22, -9],
  along: [6, 2.2, 78, -7],
  breakers: [34, 1.6, 60, -1],
  drone: [-25, 40, 15, -26],
  under: [120, -1.9, 25, 3],
  // (on foot, there: the walker wades)
  foot: [7, 0, 60, 0],
  // (a helicopter in the hover, seen from outside: its rotor's wash on the water)
  hover: [60, 9, 90, 0],
};
// Among rocks (the calanques of Marseille, Sam, 29 Dec 2026): from the water, facing the cliff's foot (a turn near 180: to the land).
const ROCKS: typeof VIEWS = {
  foot: [28, 3.2, 150, -4],
  along: [10, 2.6, 82, -8],
  swell: [70, 9, 168, -9],
  above: [75, 48, 170, -30],
  under: [16, -2.6, 140, 2],
  wide: [190, 62, 178, -15],
};
/** The shores: a place on the land, the open sea's heading there [°], where the swell goes [rad], the views. NEAR_SPOT, the Almanarre's beach by default. */
const SPOTS: Record<string, { lat: number; lon: number; sea: number; to: number; views: typeof VIEWS }> = {
  almanarre: { lat: 43.0669, lon: 6.1296, sea: 268, to: 1.2, views: VIEWS },
  sugiton: { lat: 43.2112, lon: 5.4578, sea: 175, to: 0.15, views: ROCKS },
  cavaliere: { lat: 43.1525, lon: 6.4291, sea: 165, to: 0, views: VIEWS },
  // (the other one, Six-Fours: Sam's photograph, 29 Dec 2026 — the shelf, the meadows, the drop)
  sixfours: { lat: 43.10051, lon: 5.80464, sea: 250, to: 1.2, views: ROCKS },
  // (the cape itself, Le Lavandou: the IGN's place for its name)
  capnegre: { lat: 43.14226, lon: 6.43898, sea: 180, to: 0.1, views: ROCKS },
  envau: { lat: 43.2042, lon: 5.4982, sea: 190, to: 0.15, views: ROCKS },
  morgiou: { lat: 43.2035, lon: 5.4545, sea: 200, to: 0.25, views: ROCKS },
};
const SPOT = process.env.NEAR_SPOT ?? "almanarre";
const BEACH = SPOTS[SPOT]!;
/** page code: how high the water within 150 m stands over the mean sea [m], but for one pixel in a thousand (its spray); null: none seen */
/** the water's own bed against the coast's, over its wider tiles: the cells compared, the share off by more than 5 m */
const BED = `(() => { const n = __bh.renderer.nearSea, w = n.sea.water.water, c = n.coast, W = c.window; let cells = 0, off = 0, most = 0;
  for (const t of w.pager.tiles.values()) { const r = t.water?.region; if (!r || t.t < 1) continue;
    for (let j = 7; j < r.height; j += 16) for (let i = 7; i < r.width; i += 16) {
      const x = r.origin[0] + (i + 0.5) * r.cell, z = r.origin[1] + (j + 0.5) * r.cell, u = x / 4 - W.i, v = z / 4 - W.j;
      if (Math.min(u, v, 511 - u, 511 - v) < 8) continue;
      const has = r.bed[j * r.width + i] / 1000, is = c.height(x, z, r.cell <= 2); if (Math.min(has, is) > 0.5) continue;
      const d = Math.abs(has - is); cells++; most = Math.max(most, d); if (d > 5) off++; } }
  return { cells, off: +(off / Math.max(cells, 1)).toFixed(4), most: +most.toFixed(1) }; })()`;
const HIGHEST = `(async () => {
  const R = __bh.renderer, n = R.nearSea, D = R.device;
  const read = async (t) => {
    const w = t.width, h = t.height, row = Math.ceil((w * 16) / 256) * 256, b = D.createBuffer({ size: row * h, usage: 9 }), e = D.createCommandEncoder();
    e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [w, h]); D.queue.submit([e.finish()]);
    await b.mapAsync(1); const a = new Float32Array(b.getMappedRange().slice(0)); b.destroy(); return { a, w, h, s: row / 4 };
  };
  const [o, s] = await Promise.all([read(n.water.output), read(n.target.small ?? n.target.scene)]);
  const v = R.nearSeaView(R.live, __bh.settings), c = v.camera, ty = Math.tan(c.fov / 2), tx = (ty * o.w) / o.h, ys = [];
  for (let j = 0; j < o.h; j += 2) for (let i = 0; i < o.w; i += 2) {
    const d = o.a[j * o.s + i * 4 + 3], g = s.a[j * s.s + i * 4 + 3];
    if (!(d > 0.5 && d < 150) || (g > 0 && d > g * 0.98)) continue;
    const x = ((i / o.w) * 2 - 1) * tx, y = (1 - (j / o.h) * 2) * ty;
    ys.push(v.h + (d * (c.ahead[1] + c.right[1] * x + c.up[1] * y)) / Math.hypot(1, x, y));
  }
  ys.sort((a, b) => a - b); return ys.length ? +ys[Math.floor(ys.length * 0.999)].toFixed(1) : null; })()`;
interface Stats {
  state: string;
  share: number;
  sea: number;
  under: number | null;
}
test.skipIf(!E2E)(
  "the near sea off the Almanarre: the edge, the breakers, under water",
  async () => {
    const app = await App.boot({ width: 1600, height: 900, hash: "scene=game:artemis", tiles: true });
    try {
      await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, weather: "fair", earthClouds: 0.25 });
        __bh.game.setDate("2026-07-10T15:30:00Z");
        __bh.renderer.seaOverride = { wind: { hs: 0.4, tp: 3.5, to: 0.785 }, swell: { hs: 1.6, tp: 10, to: ${BEACH.to} }, source: "marine" };
        document.body.classList.add("hide-ui"); return 1; })()`);
      const at = async (lat: number, lon: number, altM: number, heading: number, pitch: number) => {
        const why = await app.js(`__bh.viewAt(${lat}, ${lon}, { altM: ${altM}, heading: ${heading}, pitch: ${pitch}, fov: 55 }) ?? null`);
        if (why) throw new Error(`viewAt: ${why}`);
      };
      /** the place so far off the shore, on the line from the beach to the open sea */
      const offShore = async (off: number) => {
        // (the layer is made at the first image by the sea, its coast read once the relief is in: asked before that, there was no shore — kerr-mini,
        // 30 Dec 2026)
        await app.waitFor("__bh.touch(), __bh.renderer.nearSea?.coast?.ready && !__bh.renderer.earthTiles.pending", 60_000);
        const p = await app.js<[number, number] | null>(`(() => {
          const c = __bh.renderer.nearSea.coast, A = c.anchor, R = Math.PI / 180, a = ${BEACH.sea} * R;
          const x0 = (${BEACH.lon} * R - A.lon) * A.east, z0 = -(${BEACH.lat} * R - A.lat) * A.north;
          let from = 900;
          while (from > -200 && c.toShore(x0 + Math.sin(a) * from, z0 - Math.cos(a) * from) > 0) from -= 1;
          // (the first place so far off, walking away from that edge: the nearest value of all was that of a hollow behind the beach, forty metres
          // inland — the Almanarre, 29 Dec 2026)
          for (let s = 0; s < 600; s += 0.25) { const m = from + (${off} < 0 ? -s : s), x = x0 + Math.sin(a) * m, z = z0 - Math.cos(a) * m;
            if (${off} < 0 ? c.toShore(x, z) <= ${off} : c.toShore(x, z) >= ${off}) return [(A.lat - z / A.north) / R, (A.lon + x / A.east) / R]; }
          return null; })()`);
        if (!p) throw new Error("no shore found");
        return p;
      };
      let put: [number, number] = [0, 0];
      const place = async ([off, h, turn, pitch]: [number, number, number, number]) => {
        const p = await offShore(off);
        put = p;
        // (read back, put right once: among cliffs the first reading, held over the ground, was fifteen metres off)
        for (let k = 0; k < 2; k++) {
          await at(p[0], p[1], h + geoid, BEACH.sea + turn, pitch);
          const hc = await app.js<number>(
            "(async () => { for (let i = 0; i < 8; i++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return __bh.renderer.seaSurf?.hc ?? NaN; })()",
          );
          if (!Number.isFinite(hc) || Math.abs(hc - h) < 0.3) break;
          geoid += h - hc;
        }
      };
      /** the walker put on the dry sand, then walked to so far off the shore */
      const walk = async (off: number, turn: number) => {
        const from = await offShore(-6),
          to = await offShore(off);
        // (the near sea just switched on again by the timings: its coast is what he may stand on)
        await app.waitFor("__bh.touch(), __bh.renderer.nearSea.near", 20_000);
        const why = await app.js(`__bh.camera.character.start("earth", ${from[0]}, ${from[1]}) ?? null`);
        if (why) throw new Error(`walk: ${why}`);
        const r = await app.js<{ off: number; bed: number; state: string; at: number; stopped: string | null }>(`(async () => {
          const c = __bh.camera.character, R = __bh.renderer, n = R.nearSea, D = Math.PI / 180, f = () => new Promise((q) => requestAnimationFrame(q));
          const t0 = performance.now(); while (performance.now() - t0 < 20000 && !(n.drawn && n.share >= 1 && performance.now() - t0 > 2500)) { __bh.touch(); await f(); }
          // (east and north there, body-fixed: the way to the mark; then he turns along the shore)
          const la = ${from[0]} * D, lo = ${from[1]} * D, a = Math.atan2((${to[1]} - ${from[1]}) * Math.cos(la), ${to[0]} - ${from[0]});
          const way = (a) => { const e = [-Math.sin(lo), Math.cos(lo), 0], m = [-Math.sin(la) * Math.cos(lo), -Math.sin(la) * Math.sin(lo), Math.cos(la)]; return e.map((x, k) => x * Math.sin(a) + m[k] * Math.cos(a)); };
          const geo = () => { const [x, y, z] = c.q, p = Math.hypot(x, y); return [Math.atan2(z, p * (1 - 0.00669438)), Math.atan2(y, x)]; };
          const off = () => { const [la, lo] = geo(), A = n.coast.anchor; return n.coast.toShore((lo - A.lon) * A.east, -(la - A.lat) * A.north); };
          c.heading = way(a); c.yaw = 0; let stopped = null; const t1 = performance.now();
          while (performance.now() - t1 < 25000 && off() < ${off}) { stopped = c.move(1, 0, 0.3) ?? stopped; __bh.touch(); await f(); }
          c.heading = way(a + ${turn} * D); c.move(0.6, 0, 1.2); const t2 = performance.now(); while (performance.now() - t2 < 1000) { __bh.touch(); await f(); }
          const [la2, lo2] = geo(); return { off: +off().toFixed(2), bed: +(n.groundAt(la2, lo2) ?? NaN).toFixed(2), state: n.state, at: Math.round(t2 - t1), stopped }; })()`);
        console.log(JSON.stringify({ walk: r }));
        // (he wades: past the water's edge, on the bed under the sea's level)
        expect(r.off).toBeGreaterThan(off - 1.5);
        expect(r.bed).toBeLessThan(0);
      };
      /** a helicopter held there, seen from outside */
      const hover = async ([off, h, turn]: [number, number, number, number]) => {
        const p = await offShore(off);
        await app.js(
          `(() => { __bh.camera.character.active && __bh.camera.character.stop(); __bh.camera.spectator = null; __bh.settings.vessel = "h145"; return 1; })()`,
        );
        await app.waitFor(`__bh.fleet.active === "h145"`, 60_000);
        const hdg = (BEACH.sea + turn) % 360;
        // (heli.air's height is over the ellipsoid: the sea lies `geoid` over it — 48 m here, and it was put under the water; higher
        // first, then its autopilot brings it down to the hover)
        const why = await app.js(`__bh.heli.air({ lat: ${p[0]}, lon: ${p[1]}, h: ${h + 20 + geoid}, hdg: ${hdg}, speed: 0 }) ?? null`);
        if (why) throw new Error(`hover: ${why}`);
        await app.js(`(__bh.heli.go({ lat: ${p[0]}, lon: ${p[1]}, name: "SEA", hover: ${h} }), __bh.settings.shipMount = "quarter", 1)`);
        const read = () =>
          app.js<{ alt: number; gs: number; lost: string | null; wash: number[] }>(`(() => { __bh.touch(); const g = __bh.camera.geoNow();
            return { alt: +g.alt.toFixed(1), gs: +g.gs.toFixed(1), lost: __bh.camera.heliNow().lost ?? null, wash: __bh.renderer.seaWakes.filter((w) => w.len < 0).map((w) => +w.len.toFixed(2)) }; })()`);
        let now = await read();
        for (const t0 = Date.now(); Date.now() - t0 < 40_000 && !now.lost && !(now.alt < h + 6 && now.gs < 1.5); now = await read())
          await Bun.sleep(500);
        console.log(JSON.stringify({ hover: now }));
        // (whole, over the water and pressing on it: a craft lost or under the sea shows nothing of its wash)
        expect(now.lost).toBeNull();
        expect(now.alt).toBeGreaterThan(2);
        expect(now.alt).toBeLessThan(h + 8);
        expect(now.wash.length).toBe(1);
        await Bun.sleep(4000);
      };
      const stats = () => app.js<Stats | null>(`(() => { __bh.touch(); return __bh.renderer.nearSea?.stats() ?? null; })()`);
      const wanted = process.env.NEAR_VIEWS?.split(",");
      let first = true,
        geoid = 0;
      for (const [name, v] of Object.entries(BEACH.views)) {
        if (wanted && !wanted.includes(name)) continue;
        // (viewAt's height is over the ellipsoid: the sea's own there is asked of the game once the camera is there)
        if (first) {
          // (from some 500 m out at sea: over a cliff the camera is held above the ground)
          const way = (BEACH.sea * Math.PI) / 180;
          const offshore = () =>
            at(BEACH.lat + (500 * Math.cos(way)) / 111_100, BEACH.lon + (500 * Math.sin(way)) / 81_000, 160, BEACH.sea + 180, -10);
          await offshore();
          await app
            .dataSettled(`near sea ${name}`, { maxMs: 90_000 })
            .catch((e) => console.log(`(not settled: ${String(e).slice(0, 200)})`));
          // (put there again: the first relief, coarse, may have held the camera above a cliff smeared out to sea)
          await offshore();
          const hc = await app.js<number>(
            "(async () => { for (let i = 0; i < 6; i++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return __bh.renderer.seaSurf?.hc ?? NaN; })()",
          );
          expect(Number.isFinite(hc)).toBe(true);
          geoid = 160 - hc;
          first = false;
        }
        if (SPOT === "almanarre" && name === "foot") await walk(v[0], v[2]);
        else if (name === "hover") await hover(v);
        else {
          // (the near sea just switched on again by the timings: its bed is the camera's floor)
          if (!first && v[1] < 0) await app.waitFor("__bh.touch(), __bh.renderer.nearSea.drawn", 20_000);
          await place(v);
        }
        const t0 = Date.now();
        let st = await stats();
        while (Date.now() - t0 < 45_000 && !(st?.state === "drawn" && st.share >= 1)) {
          await Bun.sleep(400);
          st = await stats();
        }
        // (the whole relief about the view in — Sam, 29 Dec 2026 —, then the coast and the bed read on it; what is still missing is said)
        await app
          .dataSettled(`near sea ${name}: the relief`, { maxMs: 60_000 })
          .catch((e) => console.log(`(not settled: ${String(e).slice(0, 200)})`));
        const read = () =>
          app.js<boolean>(
            "(() => { const n = __bh.renderer.nearSea; __bh.touch(); return n.stamp === __bh.renderer.earthTiles.stamp && n.settled; })()",
          );
        const since = Date.now();
        while (Date.now() - since < 30_000 && !(await read())) await Bun.sleep(300);
        // (put there again if the shore has moved since: placed on the coarse relief, the camera ended forty metres inland — 29 Dec 2026)
        if (!["foot", "hover"].includes(name) || (name === "foot" && SPOT !== "almanarre")) {
          const [was, now] = [put, await offShore(v[0])];
          const moved = Math.hypot((now[0] - was[0]) * 111_100, (now[1] - was[1]) * 111_100 * Math.cos((now[0] * Math.PI) / 180));
          if (moved > 2) {
            console.log(JSON.stringify({ name, shoreMoved: +moved.toFixed(1) }));
            await place(v);
            const again = Date.now();
            while (Date.now() - again < 30_000 && !(await read())) await Bun.sleep(300);
          }
        }
        if (!(await read())) console.log("(the coast or the bed still being read)");
        await Bun.sleep(3000);
        st = await stats();
        console.log(
          JSON.stringify({
            name,
            ms: Date.now() - t0,
            state: st?.state,
            share: st?.share,
            sea: st?.sea,
            under: st?.under,
            hc: await app.js("__bh.renderer.seaSurf?.hc"),
          }),
        );
        await app.shot(`${OUT}/${name}.png`);
        if (process.env.NEAR_SCALES) {
          // (the same instant of the water at each share of the image's side; NEAR_FILM: then four seconds of it, moving, kept as a film)
          await app.js(`(() => { const N = __bh.renderer.nearSea, e = N.encode.bind(N); globalThis.__held = N.sea.clock;
            N.encode = (...a) => { if (globalThis.__held !== null) { N.sea.clock = globalThis.__held; N.lastTime = a[3].time; } if (globalThis.__centred) a[3].camera.jitter = [0, 0]; e(...a); }; return 1; })()`);
          for (const share of process.env.NEAR_SCALES.split(",")) {
            // ("old": at the pixels' centres, as it was taken for another place)
            await app.js(
              `(async () => { globalThis.__centred = ${share === "old"}; __bh.renderer.nearSea.scale = ${share === "old" ? 1 : share.split("@")[0]}; __bh.renderer.nearSea.crisp = ${share.split("@")[1] ?? 1}; for (const t = performance.now(); performance.now() - t < 2500; ) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`,
            );
            await app.shot(`${OUT}/${name}-at-${share}.png`);
          }
          if (process.env.NEAR_FILM)
            for (const share of process.env.NEAR_SCALES.split(",").filter((x) => x !== "old")) {
              const film =
                await app.js<string>(`(async () => { const N = __bh.renderer.nearSea; N.scale = ${share.split("@")[0]}; N.crisp = ${share.split("@")[1] ?? 1}; globalThis.__centred = false; globalThis.__held = null;
                const c = __bh.renderer.context.canvas, rec = new MediaRecorder(c.captureStream(30), { mimeType: "video/webm;codecs=vp9", videoBitsPerSecond: 4e7 }), parts = [];
                for (const t = performance.now(); performance.now() - t < 1500; ) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); }
                rec.ondataavailable = (e) => parts.push(e.data); rec.start(); for (const t = performance.now(); performance.now() - t < 4000; ) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); }
                await new Promise((r) => { rec.onstop = r; rec.stop(); }); const u = new Uint8Array(await new Blob(parts).arrayBuffer()); let b = ""; for (let i = 0; i < u.length; i += 8192) b += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(b); })()`);
              await Bun.write(`${OUT}/${name}-film-${share}.webm`, Buffer.from(film, "base64"));
            }
          await app.js("(delete __bh.renderer.nearSea.encode, (__bh.renderer.nearSea.scale = null), 1)");
        }
        if (process.env.NEAR_AB) {
          // (near-ab.js's comparisons, timed by near-cost.js: millions of GPU cycles an image, and an image of the first state of each)
          await app.js(await Bun.file("tests/e2e/lib/near-ab.js").text());
          const code = await Bun.file("tests/e2e/lib/near-cost.js").text();
          for (const ab of process.env.NEAR_AB.split(",")) {
            await app.js(`globalThis.__near = globalThis.__nears.${ab}, 1`);
            await app.js("(async () => { await globalThis.__near.before?.(); return 1; })()");
            await Bun.sleep(3000);
            const said = JSON.parse(await app.js<string>(code)) as NearCost;
            // (the clock's last snapshot is written five seconds late)
            for (let k = 0; k < 6; k++) await Bun.sleep(1000);
            console.log(JSON.stringify({ name, ab, cost: costTold(said) }));
            await app.shot(`${OUT}/${name}-${ab}.png`);
            await app.js("(globalThis.__near.end?.(), __bh.renderer.nearSea.scale = null)");
          }
        }
        if (process.env.NEAR_JS) {
          console.log(JSON.stringify(await app.js(await Bun.file(process.env.NEAR_JS).text())));
          await app.shot(`${OUT}/${name}-js.png`);
        }
        expect(st?.state).toBe("drawn");
        // (under water in truth: put there before the bed was known, the camera was held a metre over the sea, and a cost "under water" was
        // read above it — 29 Dec 2026)
        if (v[1] < 0) expect(st?.under ?? -1).toBeGreaterThan(0.3);
        // (no water stands higher than a swell of 1.6 m can throw it: its columns stood to 17 m, for good, once the ground under them had
        // been laid anew — Six-Fours, 29 Dec 2026)
        const highest = await app.js<number | null>(HIGHEST);
        console.log(JSON.stringify({ name, highest }));
        if (highest !== null) expect(highest).toBeLessThan(8);
        // (the bed its tiles hold is the coast's: never told that the relief had changed, they kept 70 m of land in the bay of Cavalière,
        // drawn as a sand bank — cap Nègre, 29 Dec 2026)
        const bed = await app.js<{ cells: number; off: number; most: number }>(BED);
        console.log(JSON.stringify({ name, bed }));
        expect(bed.cells).toBeGreaterThan(200);
        if (!process.env.NEAR_JS) expect(bed.off).toBeLessThan(0.03);
        if (process.env.NEAR_COST !== "0")
          for (const on of [true, false]) {
            const r = await app.js<{ gpu: number[]; passes: [string, number][] }>(`(async () => {
              const R = __bh.renderer, f = () => new Promise((q) => requestAnimationFrame(q)); R.nearSea.on = ${on};
              const t1 = performance.now(); while (performance.now() - t1 < 1500) { __bh.touch(); await f(); }
              const gpu = []; let last = R.completedFrames; const t0 = performance.now();
              while (performance.now() - t0 < 3500) { __bh.touch(); await f(); if (R.completedFrames !== last) { last = R.completedFrames; gpu.push(+R.lastGpuMs.toFixed(2)); } }
              const passes = (R.prof?.table?.() ?? []).filter((p) => p.ms > 0.15).sort((a, b) => b.ms - a.ms).slice(0, 40).map((p) => [p.label, +p.ms.toFixed(2)]);
              return { gpu, passes }; })()`);
            const s = [...r.gpu].sort((a, b) => a - b);
            console.log(
              JSON.stringify({
                name,
                near: on,
                images: s.length,
                p50: s[s.length >> 1],
                p95: s[Math.floor(s.length * 0.95)],
                passes: r.passes,
              }),
            );
            if (!on) await app.shot(`${OUT}/${name}-before.png`);
            await app.js("__bh.renderer.nearSea.on = true");
          }
      }
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  600_000,
);
