// contract — The boats on the near sea (docs/PLAN-MER-PROCHE-AAA.md MP15 and MP16, Sam, 30 Dec 2026: « leur reflections ne paraissent pas naturel (elles ne
// suivent pas l'eau). De plus il ne font pas d'ombre sur la mer »): two sails and a ship off Porquerolles, from 3 m and from 26 m over the water, on a small
// sea and on a swell. Their flat image under the sea at rest is drawn for none of them where the near sea lies — its own water mirrors them —; their
// shadow is there, away from the Sun, and the water under it is darker, not the rest. Witness: both put off again, the flat images are counted and
// the same places are as bright as the rest.
// What a pass teaches: what floats is lit and mirrored by the water it lies on; a failure says which view, and which of the two.
// Images: remote-results/near-boats (before, after). Duration: ~2 min. BOATS_VIEWS=calm-low,...: some of them.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

afterAll(stopServer);
const OUT = "remote-results/near-boats";
/** page code: the ships of the traffic at their places, still */
const SHIPS = (list: { type: number; len: number; beam: number; lat: number; lon: number; hdg: number; speed: number }[]) => `(() => {
  __bh.camera.traffic = { planes: new Map(), ships: new Map(), status: "live", credit: {}, attribution: [], focus: null, asks: { air: 0, sea: 0, trace: 0 } };
  const T0 = (window.__T ??= 1_900_000_000), D = Math.PI / 180;
  for (const [i, b] of ${JSON.stringify(list)}.entries()) { const s = { mmsi: 228800001 + i, name: "", type: b.type, len: b.len, beam: b.beam, dest: "", sog: b.speed, cog: b.hdg, hdg: b.hdg }, n = Math.cos(b.hdg * D) * b.speed, e = Math.sin(b.hdg * D) * b.speed;
    const hist = []; for (let k = -40; k <= 40; k++) hist.push({ ...s, lat: b.lat + (n * 5 * k) / 111132, lon: b.lon + (e * 5 * k) / (111320 * Math.cos(b.lat * D)), t: T0 + 5 * k }); __bh.camera.traffic.ships.set(s.mmsi, { s: hist.at(-1), hist }); }
  __bh.camera.trafficClock = () => window.__T; return __bh.camera.traffic.ships.size; })()`;
const GRID = [120, 68] as const;
/** page code: how many flat images are drawn; at each point of a grid of the image the share of a craft's shadow on the sea; the Sun's side of the view (over 0: right) */
const TOLD = `(async () => { const R = __bh.renderer, S = R.ship, d = R.device, v = R.nearSeaView(R.live, __bh.settings), tex = R.nearShadows ? S.seaCast?.tex : null, out = [];
  if (tex) { const W = ${GRID[0]}, H = ${GRID[1]}, b = d.createBuffer({ size: W * H * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }), back = d.createBuffer({ size: W * H * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const pipe = d.createComputePipeline({ layout: "auto", compute: { module: d.createShaderModule({ code: "@group(0) @binding(0) var t: texture_2d<f32>; @group(0) @binding(1) var<storage, read_write> o: array<f32>; @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) g: vec3u) { let s = vec2f(textureDimensions(t)); var a = 0.0; for (var k = 0u; k < 9u; k++) { let p = (vec2f(g.xy) + (vec2f(f32(k % 3u), f32(k / 3u)) + 0.5) / 3.0) / vec2f(" + W + ".0, " + H + ".0); a += textureLoad(t, vec2i(p * s), 0).r / 9.0; } o[g.y * " + W + "u + g.x] = a; }" }) } });
    const e = d.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline(pipe); p.setBindGroup(0, d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: tex.createView() }, { binding: 1, resource: { buffer: b } }] })); p.dispatchWorkgroups(W, H); p.end(); e.copyBufferToBuffer(b, 0, back, 0, W * H * 4); d.queue.submit([e.finish()]);
    await back.mapAsync(1); out.push(...new Float32Array(back.getMappedRange())); }
  const id = R.terrainRaster.surfaceTextures().identity, row = Math.ceil((id.width * 4) / 256) * 256, q = d.createBuffer({ size: row * id.height, usage: 9 }), c = d.createCommandEncoder();
  c.copyTextureToBuffer({ texture: id }, { buffer: q, bytesPerRow: row }, [id.width, id.height]); d.queue.submit([c.finish()]); await q.mapAsync(1);
  const w = new Uint32Array(q.getMappedRange()), craft = [];
  for (let j = 0; j < ${GRID[1]}; j++) for (let i = 0; i < ${GRID[0]}; i++) { let any = 0; for (let k = 0; k < 9; k++) { const x = Math.floor(((i + ((k % 3) + 0.5) / 3) / ${GRID[0]}) * id.width), y = Math.floor(((j + (Math.floor(k / 3) + 0.5) / 3) / ${GRID[1]}) * id.height); if ((w[(y * row) / 4 + x] & 0xfffff) >= 0xfffff - 63) any = 1; } craft.push(any); }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return { flat: S.draws.filter((x) => x.mirror && x.sea < 700).length, craft, shade: out.map((x) => +x.toFixed(2)), side: dot(v.sun, v.camera.right) }; })()`;
const AT = { lat: 43.01206, lon: 6.23107 };
const off = (north: number, east: number) => ({ lat: AT.lat + north / 111_132, lon: AT.lon + east / 81_400 });

test.skipIf(!E2E)(
  "the boats on the near sea: mirrored by its waves, their shadow on it",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1600, height: 900, hash: "scene=game:artemis", tiles: true });
    try {
      await app.js(
        `(() => { Object.assign(__bh.settings, { traffic: true, trafficDelay: 0, autosave: false, sound: false, weather: "fair", tide: "mean", earthClouds: 0.2 }); __bh.game.setDate("${process.env.BOATS_AT ?? "2026-07-10T15:30:00Z"}"); document.body.classList.add("hide-ui"); return 1; })()`,
      );
      await app.js(
        SHIPS([
          { type: 36, len: 14, beam: 4.4, ...off(60, 0), hdg: 335, speed: 2 },
          { type: 36, len: 12, beam: 3.9, ...off(140, 45), hdg: 100, speed: 2 },
          { type: 60, len: 60, beam: 12, ...off(260, -60), hdg: 80, speed: 4 },
        ]),
      );
      const N = await app.js<number>(`__bh.sys.geoid(${AT.lat}, ${AT.lon})`);
      let first = true;
      const wrong: string[] = [];
      for (const [sea, hs, tp] of [
        ["calm", 0.05, 4],
        ["swell", 1.6, 9],
      ] as const) {
        await app.js(
          `(__bh.renderer.seaOverride = { wind: { hs: ${Math.min(hs, 0.5)}, tp: 3, to: 2.8 }, swell: { hs: ${hs}, tp: ${tp}, to: 2.8 }, source: "marine" }, __bh.renderer.nearSea?.release?.(), 1)`,
        );
        for (const [view, h, pitch, north, east, heading] of [
          ["low", 3, 1, 0, 0, 5],
          ["high", 26, -14, 0, 0, 5],
          // (ten metres from the first sail, under the water, its shadow on the bed ahead)
          ["below", -1.5, -12, 50, 8, 0],
        ] as const) {
          if (process.env.BOATS_VIEWS && !process.env.BOATS_VIEWS.split(",").includes(`${sea}-${view}`)) continue;
          const look = () =>
            app.js(
              `__bh.viewAt(${off(north, east).lat}, ${off(north, east).lon}, { altM: ${h + N}, heading: ${heading}, pitch: ${pitch}, fov: 45 }) ?? null`,
            );
          await look();
          if (first) await app.dataSettled("near-boats", { maxMs: 50_000 }).catch((e) => console.log(`(${String(e).slice(0, 120)})`));
          first = false;
          await app.waitFor("(__bh.touch(), __bh.renderer.nearSea?.state === 'drawn' && __bh.renderer.nearSea.share >= 1)", 60_000);
          // (under the water only once its bed is there to be over)
          if (h < 0) await look();
          const seen: Record<string, { flat: number; craft: number[]; shade: number[]; side: number; light: number[] }> = {};
          for (const [name, js] of [
            ["before", "__bh.renderer.nearImages = __bh.renderer.nearShadows = false"],
            ["after", "__bh.renderer.nearImages = __bh.renderer.nearShadows = true"],
          ] as const) {
            await app.js(
              `(async () => { ${js}; for (const t = performance.now(); performance.now() - t < 2500; ) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`,
            );
            const told = await app.js<{ flat: number; craft: number[]; shade: number[]; side: number }>(TOLD);
            const file = `${OUT}/${sea}-${view}-${name}.png`;
            await app.shot(file);
            const p = readPng(await Bun.file(file).bytes()),
              light: number[] = [];
            for (let j = 0; j < GRID[1]; j++)
              for (let i = 0; i < GRID[0]; i++) {
                let sum = 0;
                for (let k = 0; k < 9; k++) {
                  const x = Math.floor(((i + ((k % 3) + 0.5) / 3) / GRID[0]) * p.width),
                    y = Math.floor(((j + (Math.floor(k / 3) + 0.5) / 3) / GRID[1]) * p.height),
                    c = (y * p.width + x) * p.channels;
                  sum += p.data[c]! + p.data[c + 1]! + p.data[c + 2]!;
                }
                light.push(sum / 9);
              }
            seen[name] = { ...told, light };
          }
          const { before, after } = seen as { before: (typeof seen)[string]; after: (typeof seen)[string] };
          const what = `${sea}-${view}`;
          // (under the shadow, and level with it beside it: how much darker than without)
          const cells = after.shade.map((x, c) => [x, c] as const).filter(([x, c]) => x > 0.8 && !after.craft[c]);
          const rows = new Set(cells.map(([, c]) => Math.floor(c / GRID[0])));
          const beside = after.shade
            .map((x, c) => [x, c] as const)
            .filter(([x, c]) => x === 0 && !after.craft[c] && rows.has(Math.floor(c / GRID[0])));
          const ratio = (list: readonly (readonly [number, number])[]) => {
            const r = list.map(([, c]) => after.light[c]! / Math.max(before.light[c]!, 1)).sort((a, b) => a - b);
            return +(r[r.length >> 1] ?? 1).toFixed(3);
          };
          const told = {
            what,
            flatBefore: before.flat,
            flatAfter: after.flat,
            cells: cells.length,
            under: ratio(cells),
            beside: ratio(beside),
          };
          console.log(JSON.stringify(told));
          if (view !== "below" && told.flatBefore < 2) wrong.push(`${what}: the witness has no flat image (${told.flatBefore})`);
          if (told.flatAfter !== 0) wrong.push(`${what}: ${told.flatAfter} flat images on the near sea`);
          if (view === "below") {
            // (the bed's shadow: the darkest of its squares of a sixteenth by a twelfth, against the same without)
            const square = (light: number[], i: number, j: number) => {
              let sum = 0;
              for (let y = Math.floor((j * GRID[1]) / 12); y < Math.floor(((j + 1) * GRID[1]) / 12); y++)
                for (let x = Math.floor((i * GRID[0]) / 16); x < Math.floor(((i + 1) * GRID[0]) / 16); x++) sum += light[y * GRID[0] + x]!;
              return sum;
            };
            let least = 9;
            for (let j = 6; j < 11; j++)
              for (let i = 1; i < 15; i++) least = Math.min(least, square(after.light, i, j) / square(before.light, i, j));
            console.log(JSON.stringify({ what, bed: +least.toFixed(3) }));
            if (!(least < 0.85)) wrong.push(`${what}: no shadow on the bed (${least.toFixed(2)})`);
          }
          if (view === "high") {
            if (cells.length < 5) wrong.push(`${what}: no shadow on the sea (${cells.length} points)`);
            else if (!(told.under < 0.92)) wrong.push(`${what}: the water under the shadow is ${told.under} of what it was`);
            if (Math.abs(told.beside - 1) > 0.06) wrong.push(`${what}: beside it too (${told.beside})`);
          }
        }
      }
      expect(wrong).toEqual([]);
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  300_000,
);
