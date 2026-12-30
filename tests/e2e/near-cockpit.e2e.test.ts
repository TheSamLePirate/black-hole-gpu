// contract — The near sea never over the cabin (docs/PROBLEMES-A-REGLER.md « le cockpit devient transparent », seen by Sam in a film, 30 Dec 2026): low
// over the bay of Giens in the EC130, the F-35 and the A320, the pilot's view, the time held; the same image with the near sea and without it, with
// the temporal upsampling and without: every pixel the craft's identity marks as its own is the same. Without the upsampling the cabin told the scene
// it lay at 0, "nothing here", and the sea was drawn through it. Positive witness: that 0 put back in the shader, the test sees the cabin drowned.
// What a pass teaches: whatever the way the image is made, what one sits in hides the sea; a failure says which craft, which way, how much of it.
// Duration: ~5 min. COCKPIT_CRAFT=ec130,...: some of them; COCKPIT_WITNESS=0: without the witness.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

afterAll(stopServer);
const OUT = "remote-results/near-cockpit";
const AT = { lat: 43.0669, lon: 6.1262 };
/** how high over the sea [m], how fast [m/s] */
const CRAFT: Record<string, [number, number]> = { ec130: [45, 0], f35: [100, 130], a320: [80, 80] };
const GRID = [96, 54] as const;

/** page code: at each point of a grid whether the craft's opaque pixels are there (ship.wgsl composeSurface: the object 2²⁰ − 1 − its instance) */
const CABIN = `(async () => { const R = __bh.renderer, tex = R.terrainRaster.surfaceTextures().identity, d = R.device, row = Math.ceil((tex.width * 4) / 256) * 256;
  const b = d.createBuffer({ size: row * tex.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = d.createCommandEncoder();
  e.copyTextureToBuffer({ texture: tex }, { buffer: b, bytesPerRow: row }, [tex.width, tex.height]); d.queue.submit([e.finish()]); await b.mapAsync(GPUMapMode.READ);
  const w = new Uint32Array(b.getMappedRange()), own = (x, y) => (w[(y * row) / 4 + x] & 0xfffff) >= 0xfffff - 63, out = [];
  for (let j = 0; j < ${GRID[1]}; j++) for (let i = 0; i < ${GRID[0]}; i++) { const x = Math.floor(((i + 0.5) / ${GRID[0]}) * tex.width), y = Math.floor(((j + 0.5) / ${GRID[1]}) * tex.height);
    let all = 1; for (let v = -3; v <= 3; v += 3) for (let u = -3; u <= 3; u += 3) if (!own(Math.min(Math.max(x + u, 0), tex.width - 1), Math.min(Math.max(y + v, 0), tex.height - 1))) all = 0;
    out.push(all); }
  b.unmap(); b.destroy(); return out; })()`;
/** the defect put back: the cabin at 0 (the page's shaders, as they are compiled) */
const DEFECT = `(() => { const P = GPUDevice.prototype, make = P.createShaderModule; window.__drowned = 0;
  P.createShaderModule = function (o) { const code = o.code.replace(/(CABIN_AT\\s*(?::\\s*f32)?\\s*=\\s*)1(?:\\.0)?e-30/g, (_, a) => (window.__drowned++, a + "0.0")); return make.call(this, { ...o, code }); }; })()`;

/** the share of the cabin's points the near sea changes, for each craft and way */
async function drowned(craft: string[], defect: boolean) {
  const app = await App.boot({
    width: 1280,
    height: 720,
    hash: "scene=game:artemis",
    tiles: true,
    ...(defect ? { initScript: DEFECT } : {}),
  });
  const out: { name: string; taau: boolean; cabin: number; changed: number; sea: number }[] = [];
  try {
    await app.js(`(() => { Object.assign(__bh.settings, { sound: false, traffic: false, autosave: false, weather: "fair", tide: "mean" });
      __bh.game.setDate("2026-07-10T15:30:00Z"); __bh.renderer.seaOverride = { wind: { hs: 0.4, tp: 3.5, to: 1.2 }, swell: { hs: 1.2, tp: 10, to: 1.2 }, source: "marine" }; return 1; })()`);
    for (const name of craft) {
      const [h, speed] = CRAFT[name]!;
      await app.js(`(__bh.settings.animate = true, __bh.settings.vessel = "${name}", 1)`);
      await app.waitFor(`__bh.fleet.active === "${name}"`, 60_000);
      if (name === "ec130") {
        const why = await app.js(`__bh.heli.air({ lat: ${AT.lat}, lon: ${AT.lon}, h: ${h + 48}, hdg: 300, speed: ${speed} }) ?? null`);
        if (why) throw new Error(`${name}: ${why}`);
      } else await app.js(`(__bh.game.flyAt(${AT.lat}, ${AT.lon}, ${h}, 300, ${speed}), (__bh.camera.pilot.throttle = 0.7), 1)`);
      // (the time held within ten images: placed, seen from inside, then nothing flies on)
      await app.js(
        `(async () => { __bh.settings.shipMount = "cockpit"; __bh.refresh?.(); __bh.camera.viewReset?.(); for (let k = 0; k < 10; k++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } __bh.settings.animate = false; return 1; })()`,
      );
      await app
        .dataSettled(`near-cockpit ${name}`, { maxMs: 60_000 })
        .catch((e) => console.log(`(not settled: ${String(e).slice(0, 120)})`));
      await app.waitFor(
        "(__bh.touch(), __bh.renderer.nearSea?.state === 'drawn' && __bh.renderer.nearSea.share >= 1 && !!__bh.renderer.ship.ready)",
        90_000,
      );
      for (const taau of [true, false]) {
        const shots: ReturnType<typeof readPng>[] = [];
        let cabin: number[] = [];
        for (const on of [false, true]) {
          await app.js(
            `(async () => { const R = __bh.renderer; R.taauOn = ${taau}; R.nearSea.on = ${on}; for (const t = performance.now(); performance.now() - t < 3500; ) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`,
          );
          if (on) await app.waitFor("(__bh.touch(), __bh.renderer.nearSea.state === 'drawn' && __bh.renderer.nearSea.share >= 1)", 30_000);
          else cabin = await app.js<number[]>(CABIN);
          const file = `${OUT}/${name}-${taau ? "taau" : "plain"}-${on ? "sea" : "without"}${defect ? "-defect" : ""}.png`;
          await app.shot(file);
          shots.push(readPng(await Bun.file(file).bytes()));
        }
        const count = [0, 0, 0, 0];
        for (let j = 0; j < GRID[1]; j++)
          for (let i = 0; i < GRID[0]; i++) {
            const [a, b] = shots.map((p) => {
              const at =
                (Math.floor(((j + 0.5) / GRID[1]) * p.height) * p.width + Math.floor(((i + 0.5) / GRID[0]) * p.width)) * p.channels;
              return [p.data[at]!, p.data[at + 1]!, p.data[at + 2]!];
            }) as [number[], number[]];
            const other = Math.max(...a.map((x, k) => Math.abs(x - b[k]!))) > 20 ? 1 : 0;
            const own = cabin[j * GRID[0] + i]!;
            count[own ? 0 : 2]!++;
            count[own ? 1 : 3]! += other;
          }
        const r = {
          name,
          taau,
          cabin: count[0]!,
          changed: +(count[1]! / Math.max(count[0]!, 1)).toFixed(3),
          sea: +(count[3]! / Math.max(count[2]!, 1)).toFixed(3),
        };
        console.log(JSON.stringify({ ...r, defect }));
        out.push(r);
      }
      await app.js("(__bh.renderer.taauOn = true, __bh.renderer.nearSea.on = true, 1)");
    }
    if (defect) expect(await app.js<number>("window.__drowned")).toBeGreaterThan(0);
    expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
  } finally {
    app.close();
  }
  return out;
}

test.skipIf(!E2E)(
  "the near sea is never drawn over the cabin, with the temporal upsampling or without",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const wrong: string[] = [];
    for (const r of await drowned(process.env.COCKPIT_CRAFT?.split(",") ?? Object.keys(CRAFT), false)) {
      const what = `${r.name}, ${r.taau ? "with" : "without"} the upsampling`;
      if (r.cabin < 300) wrong.push(`${what}: no cabin in view (${r.cabin} points)`);
      // (0 to 3 % measured, the instruments' own life in it; the defect: 43 %)
      if (r.changed > 0.08) wrong.push(`${what}: ${Math.round(100 * r.changed)} % of the cabin is not the same with the sea`);
    }
    expect(wrong).toEqual([]);
  },
  600_000,
);
test.skipIf(!E2E || process.env.COCKPIT_WITNESS === "0")(
  "witness: the cabin told at 0 again, the test sees it drowned",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const [taau, plain] = await drowned(["ec130"], true);
    expect(plain!.changed).toBeGreaterThan(0.2);
    expect(taau!.changed).toBeLessThan(0.08);
  },
  400_000,
);
