import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";
import { writePng } from "../lib/png";

// (a measure) The Sun drawn round (27 Dec 2026: a square from an orbit; in the Earth's sky, a bright bar under it and two lines beside).
// The Sun in the middle of the view from the ground, in flight, from an orbit, from other worlds, the game's own subsampling: the view held
// (120 images counted, six kept, the time running), then dragged by hand (six more, taken on the way). In each image, about the Sun's centre and in its radii r,
// known from the field: `ring`, the most a ring from 1.5 to 4 r varies along its turn [levels of 255] — a round halo in a smooth sky: a
// few —; `white`, its white pixels: the radius of a disc of that area is at most 3 px over r (M1, before: 4.8 to 6.5 px over in space; after:
// 2.5 at most); `spill`, the share of the pixels from 1.25 to 1.6 r at white. SD_ONLY=name,name: some views. SD_OUT (remote-results/sun-disc):
// <view>.png the twelve images' Suns, 4 times their size, <view>-full.png the worst image, figures.json. An A/B: AB_CMD with E2E_URL, scripts/ab-commit.ts.
// Duration: ~20 s a view on an M1.
// Done when: every view's Sun is found and round, no page error (SD_MEASURE=1: measured only).
const OUT = process.env.SD_OUT ?? "remote-results/sun-disc";
const ONLY = process.env.SD_ONLY?.split(",");
const earth = { earthClouds: 0, weather: "clear" };
const VIEWS = [
  // (first: after the Moon's views its rays were not ready in time on an M1, before the lot as after)
  { name: "mars-ground", pose: { body: "mars", at: [-4.6, 0], sunEl: 20, look: "sun" }, set: {} },
  { name: "ground-25", pose: { body: "earth", at: [34.9, -117.9], sunEl: 25, look: "sun" }, set: earth },
  { name: "ground-4", pose: { body: "earth", at: [34.9, -117.9], sunEl: 4, look: "sun" }, set: earth },
  { name: "flight-10km", pose: { body: "earth", at: [34.9, 0], altKm: 10, phase: 60, look: "sun" }, set: earth },
  { name: "orbit-420km", pose: { body: "earth", at: [0, 0], altKm: 420, phase: 70, look: "sun" }, set: {} },
  { name: "orbit-420km-edge", pose: { body: "earth", at: [0, 0], altKm: 420, phase: 105, look: "sun" }, set: {} },
  { name: "far-60000km", pose: { body: "earth", at: [0, 0], altKm: 60000, phase: 90, look: "sun" }, set: {} },
  { name: "moon-ground", pose: { body: "moon", at: [2, 23], sunEl: 20, look: "sun" }, set: {} },
  { name: "moon-orbit", pose: { body: "moon", altKm: 110, phase: 60, look: "sun" }, set: {} },
  { name: "jupiter-orbit", pose: { body: "jupiter", altKm: 200000, phase: 100, look: "sun" }, set: {} },
  { name: "neptune-orbit", pose: { body: "neptune", altKm: 70000, phase: 100, look: "sun" }, set: {} },
  { name: "mercury-orbit", pose: { body: "mercury", altKm: 5000, phase: 80, look: "sun" }, set: {} },
].filter((v) => !ONLY || ONLY.includes(v.name));
type Frame = { w: number; h: number; px: Uint8Array };
/** the Sun's centre: its white pixels' own (the largest run of them near the middle) */
function measure(f: Frame & { sun?: [number, number] }, r: number) {
  const lum = (x: number, y: number) => {
    const i = 3 * (Math.min(f.h - 1, Math.max(0, y)) * f.w + Math.min(f.w - 1, Math.max(0, x)));
    return (f.px[i]! + f.px[i + 1]! + f.px[i + 2]!) / 3;
  };
  // (the window of the disc's size with the most light in it: a bar under the disc does not pull it far)
  const n = Math.max(2, Math.round(r));
  let best = -1,
    cx = 0,
    cy = 0;
  const sat = new Float64Array((f.w + 1) * (f.h + 1));
  for (let y = 0; y < f.h; y++)
    for (let x = 0, s = 0; x < f.w; x++) {
      s += lum(x, y) >= 245 ? 1 : 0;
      sat[(y + 1) * (f.w + 1) + x + 1] = sat[y * (f.w + 1) + x + 1]! + s;
    }
  const box = (x0: number, y0: number, x1: number, y1: number) =>
    sat[y1 * (f.w + 1) + x1]! - sat[y0 * (f.w + 1) + x1]! - sat[y1 * (f.w + 1) + x0]! + sat[y0 * (f.w + 1) + x0]!;
  for (let y = n; y < f.h - n; y++)
    for (let x = n; x < f.w - n; x++) {
      const v = box(x - n, y - n, x + n + 1, y + n + 1);
      if (v > best) (best = v), (cx = x), (cy = y);
    }
  // (told by the renderer, when it draws it: a small Sun beside a bright moon)
  if (f.sun) [cx, cy] = [Math.floor(f.sun[0] * f.w), Math.floor(f.sun[1] * f.h)];
  // (then the centre of the white within it)
  let sx = 0,
    sy = 0,
    k = 0;
  for (let y = cy - 2 * n; y <= cy + 2 * n; y++)
    for (let x = cx - 2 * n; x <= cx + 2 * n; x++) if (lum(x, y) >= 245) (sx += x), (sy += y), k++;
  const [X, Y] = k ? [sx / k, sy / k] : [cx, cy];
  let ring = 0,
    lit = 0,
    all = 0;
  for (let q = Math.max(1.5 * r, r + 3); q <= Math.max(4 * r, r + 12); q += 1) {
    const v: number[] = [];
    for (let a = 0; a < 64; a++)
      v.push(lum(Math.round(X + q * Math.cos((a * Math.PI) / 32)), Math.round(Y + q * Math.sin((a * Math.PI) / 32))));
    v.sort((p, s) => p - s);
    ring = Math.max(ring, v[61]! - v[2]!);
  }
  for (let y = -3 * n; y <= 3 * n; y++)
    for (let x = -3 * n; x <= 3 * n; x++) {
      const d = Math.hypot(x, y) / r;
      if (d < 1.25 || d > 1.6) continue;
      all++;
      if (lum(Math.round(X) + x, Math.round(Y) + y) >= 245) lit++;
    }
  return { X, Y, white: k, ring: +ring.toFixed(1), spill: +(lit / Math.max(1, all)).toFixed(3) };
}

describe.skipIf(!E2E)("the Sun's disc", () => {
  let app: App;
  const figures: Record<string, unknown> = {};
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ hash: `scene=${encodeURIComponent("Earth: the Blue Marble")}`, width: 1280, height: 720, tiles: true });
    app.steps(VIEWS.map((v) => v.name));
  }, 900_000);
  afterAll(() => {
    writeFileSync(`${OUT}/figures.json`, `${JSON.stringify(figures, null, 1)}\n`);
    app?.close();
    stopServer();
  });
  const grab = async (): Promise<Frame & { info: string; sun?: [number, number] }> => {
    const o = await app.js<{
      w: number;
      h: number;
      d: string;
      info: string;
      sun?: [number, number];
    }>(`(async () => { const r = __bh.renderer, c0 = r.completedFrames;
      for (let i = 0; i < 60 && r.completedFrames < c0 + 2; i++) { __bh.touch(); await new Promise(requestAnimationFrame); }
      const x = await r.exportRGBA(__bh.settings, true);
      const d = await new Promise((q) => { const f = new FileReader(); f.onload = () => q(f.result); f.readAsDataURL(new Blob([x.data])); });
      return { w: x.width, h: x.height, d: d.slice(d.indexOf(",") + 1), info: "ev " + (+r.autoEVDrawn).toFixed(1) + " t " + new Date(__bh.game.date()).toISOString().slice(5, 19) + " block " + r.lastBlock + ", discs " + r.discsDrawn, sun: ((d) => (d ? [0.5 + 0.5 * d.x, 0.5 - 0.5 * d.y] : undefined))((r.skyDiscs ?? []).find((q) => !q.moon)) }; })()`);
    const s = Buffer.from(o.d, "base64"),
      px = new Uint8Array(3 * o.w * o.h);
    for (let i = 0; i < o.w * o.h; i++) for (let c = 0; c < 3; c++) px[3 * i + c] = s[4 * i + c]!;
    return { w: o.w, h: o.h, px, info: o.info, sun: o.sun };
  };
  test.each(VIEWS.map((v) => [v.name, v] as const))(
    "%s",
    async (name, v) => {
      await app.step(name);
      // (back by the Earth's own scene, the time held: from one of these views to the next, the camera was once left at 0.9999 c — an image
      // all black, no fault of the Sun's)
      await app.js(`(__bh.preset("Earth: the Blue Marble"), __bh.settings.animate = false, __bh.touch(), 1)`);
      await Bun.sleep(500);
      await app.js(`(() => { document.body.classList.add("hide-ui");
        __bh.presets["SD"] = { ...__bh.presets["Earth: the Blue Marble"], animate: true, ship: false, target: "sun", fov: 50, traffic: false,
          dynamicResolution: false, dof: false, lookProfile: "neutral", ...${JSON.stringify(v.set)}, pose: ${JSON.stringify({ ...v.pose, off: [0, 0] })} };
        __bh.preset("SD"); return 1; })()`);
      await app.settled(60_000);
      await Bun.sleep(1500);
      const r =
        await app.js<number>(`(() => { const s = __bh.settings; const d = { earth: 1, moon: 1, mars: 1.524, mercury: 0.387, jupiter: 5.2, neptune: 30.1 }[${JSON.stringify(v.pose.body)}];
        return Math.tan(0.004652 / d) / Math.tan(s.fov * Math.PI / 360) / 2; })()`);
      expect(await app.js<number>("__bh.renderer.paramsF[31]")).toBeLessThan(1.01);
      const seen: (ReturnType<typeof measure> & { move: boolean; info: string })[] = [];
      const crops: { f: Frame; X: number; Y: number }[] = [];
      let worst: { v: number; f: Frame; X: number; Y: number } | undefined;
      const take = async (move: boolean) => {
        const f = await grab();
        const m = measure(f, r * f.h);
        seen.push({ ...m, move, info: f.info });
        crops.push({ f, X: m.X, Y: m.Y });
        if (!worst || m.ring + 100 * m.spill > worst.v) worst = { v: m.ring + 100 * m.spill, f, X: m.X, Y: m.Y };
      };
      // (the view held, 120 images in a row, every other one a new view for the renderer — __bh.touch —: the white pixels round the Sun in
      // each, its flashes — a square of a block round it, one image in five or in two, that the few images above missed)
      const held = await app.js<number[]>(`(async () => { const r = __bh.renderer, w = [];
        for (let i = 0; i < 120; i++) {
          const c0 = r.completedFrames;
          for (let k = 0; k < 60 && r.completedFrames <= c0; k++) { if (i % 2) __bh.touch(); await new Promise(requestAnimationFrame); }
          const x = await r.exportRGBA(__bh.settings, true), d = (r.skyDiscs ?? []).find((q) => !q.moon), s = 40;
          const cx = Math.floor((d ? 0.5 + 0.5 * d.x : 0.5) * x.width), cy = Math.floor((d ? 0.5 - 0.5 * d.y : 0.5) * x.height);
          let n = 0;
          for (let y = Math.max(0, cy - s); y < Math.min(x.height, cy + s); y++) for (let X = Math.max(0, cx - s); X < Math.min(x.width, cx + s); X++) {
            const p = 4 * (y * x.width + X);
            if (x.data[p] + x.data[p + 1] + x.data[p + 2] >= 735) n++;
          }
          w.push(n);
        }
        return w; })()`);
      const mid = [...held].sort((p, q) => p - q)[60]!;
      for (let i = 0; i < 6; i++) await take(false);
      await app.mouse("down", 640, 360);
      for (let i = 1; i <= 6; i++) {
        await app.mouse("move", 640 + 9 * i, 360 + 5 * i);
        await take(true);
      }
      await app.mouse("up", 694, 390);
      const f = worst!.f;
      // (the twelve images' Suns, held above, dragged below)
      const n = 40,
        z = 4,
        W = 6 * n * z,
        out = new Uint8Array(3 * W * 2 * n * z);
      crops.forEach(({ f, X, Y }, c) => {
        for (let y = 0; y < n * z; y++)
          for (let x = 0; x < n * z; x++) {
            const sx = Math.min(f.w - 1, Math.max(0, Math.round(X) - n / 2 + Math.floor(x / z))),
              sy = Math.min(f.h - 1, Math.max(0, Math.round(Y) - n / 2 + Math.floor(y / z)));
            for (let q = 0; q < 3; q++)
              out[3 * ((y + Math.floor(c / 6) * n * z) * W + x + (c % 6) * n * z) + q] = f.px[3 * (sy * f.w + sx) + q]!;
          }
      });
      writeFileSync(`${OUT}/${name}.png`, writePng(W, 2 * n * z, out));
      writeFileSync(`${OUT}/${name}-full.png`, writePng(f.w, f.h, f.px));
      const max = (move: boolean, k: "ring" | "spill") => Math.max(...seen.filter((s) => s.move === move).map((s) => s[k]));
      const sum = {
        r: +(r * f.h).toFixed(1),
        still: { ring: max(false, "ring"), spill: max(false, "spill") },
        moving: { ring: max(true, "ring"), spill: max(true, "spill") },
        white: [Math.min(...seen.map((s) => s.white)), Math.max(...seen.map((s) => s.white))],
        held: { mid, max: Math.max(...held), flashes: held.filter((n) => n > 1.6 * mid + 6).length },
        disc: Math.round(Math.PI * (r * f.h) ** 2),
        info: seen.at(-1)!.info,
      };
      figures[name] = { ...sum, all: held, seen };
      console.log(`  ${name}: ${JSON.stringify(sum)}`);
      expect(app.cdp.errors).toEqual([]);
      if (process.env.SD_MEASURE) return;
      expect(sum.held.flashes).toBe(0);
      expect(Math.sqrt(sum.held.max / Math.PI) - r * worst!.f.h).toBeLessThan(3);
      expect(sum.white[1]).toBeGreaterThan(0);
      expect(Math.sqrt(sum.white[1]! / Math.PI) - r * worst!.f.h).toBeLessThan(3);
      // (a point of light, under two pixels: its halo falls too steeply for the rings to tell)
      if (r * worst!.f.h < 2) return;
      expect(sum.white[0]).toBeGreaterThan(0.5 * sum.disc);
      expect(Math.max(sum.still.ring, sum.moving.ring)).toBeLessThan(70);
    },
    120_000,
  );
  // (the game's own case: the F-35 at 6 km, the view from outside turned towards a low Sun, the game running)
  test.skipIf(!!ONLY && !ONLY.includes("f35"))(
    "in flight",
    async () => {
      await app.js(`(__bh.game.preset("game:artemis"), 1)`);
      await app.waitFor("__bh.camera.piloting", 60_000);
      await app.js(
        `(Object.assign(__bh.settings, { traffic: false, wind: 0, damage: false, hints: false, dynamicResolution: false, weather: "clear", earthClouds: 0, vessel: "f35" }), 1)`,
      );
      await app.waitFor(`__bh.fleet.active === "f35" && !!__bh.renderer.ship.meshes.f35`, 60_000);
      await app.js(`(__bh.game.setDate("2026-06-21T13:45:00Z"), __bh.game.flyAt(34.9, -117.88, 6000, 50, 200), __bh.settings.shipMount = "around", __bh.settings.lookProfile = "neutral",
        __bh.refresh(), Object.assign(__bh.camera.outside, { yaw: 20, pitch: -28, dist: 35 }), 1)`);
      await app.settled(60_000);
      for (let i = 0; i < 4; i++) {
        await app.js(`(Object.assign(__bh.camera.outside, { yaw: ${20 + 1.5 * i} }), 1)`);
        await Bun.sleep(300);
        const f = await grab();
        const s = await app.js<number>("0.004652 / Math.tan(__bh.settings.fov * Math.PI / 360) / 2");
        const m = measure(f, s * f.h);
        figures[`f35-${i}`] = m;
        console.log(`  f35-${i}: ${JSON.stringify(m)} ${f.info}`);
        writeFileSync(`${OUT}/f35-${i}-full.png`, writePng(f.w, f.h, f.px));
      }
    },
    200_000,
  );
  // (the totality keeps its corona, its disk hidden: the light round the Moon, 1.3 to 2 radii out)
  test.skipIf(!!ONLY && !ONLY.includes("eclipse"))(
    "the totality's corona",
    async () => {
      app.close();
      app = await App.boot({
        hash: `scene=${encodeURIComponent("Earth: total eclipse over Burgos, 12 Aug 2026")}`,
        width: 1280,
        height: 720,
        tiles: true,
      });
      await app.settled(60_000);
      await Bun.sleep(3000);
      const f = await grab();
      writeFileSync(`${OUT}/eclipse-full.png`, writePng(f.w, f.h, f.px));
      let lit = 0;
      for (let i = 0; i < f.px.length; i += 3) if (f.px[i]! + f.px[i + 1]! + f.px[i + 2]! > 450) lit++;
      figures.eclipse = { lit };
      console.log(`  eclipse: ${lit} bright pixels ${f.info}`);
      expect(lit).toBeGreaterThan(200);
    },
    120_000,
  );
});
