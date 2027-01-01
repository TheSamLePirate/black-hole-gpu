// The ground's zoom grid (src/system/terrain-zoom.ts, docs/ETUDE-ZOOM-2027-01-01.md lot Z1) in the real page: nothing of it under the
// game's fields; under a narrow one, a far summit's outline of finer segments; the ground touched, and what is asked of the network, the
// same with it, without it, and the view elsewhere. Yosemite from Tunnel View, by day: no IGN data.
import { afterAll, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { type Pixels, readPng } from "./lib/png";

afterAll(stopServer);

/** renderer.terrainZoomStats, what is read of it */
type Zoom = { drawn: boolean; share: number; aim: { far: number } | null; bakes: number; bytes: number };

const SCENE = "Earth: Yosemite Valley from Tunnel View";

test.skipIf(!E2E)(
  "a zoom refines the far relief, and changes neither the ground touched nor what is loaded",
  async () => {
    const app = await App.boot({
      width: 1280,
      height: 720,
      hash: `scene=${encodeURIComponent(SCENE)}`,
      tiles: true,
      telemetry: false,
      earthRefuse: ["data.geopf.fr"],
    });
    try {
      await app.settled();
      const zoom = () => app.js<Zoom | null>(`__bh.renderer.terrainZoomStats`);
      // the ground under sixty places about the summit looked at and about the camera, as the crafts touch it [m]
      const contact = () =>
        app.js<number[]>(`(() => { const out = [];
          for (const [la, lo] of [[37.7459, -119.5332], [37.7156, -119.6773]]) for (let i = 0; i < 30; i++) {
            const a = i * 2.4, r = 0.0009 * i; out.push(__bh.sys.groundAt(la + r * Math.cos(a), lo + r * Math.sin(a))); }
          return out; })()`);
      const asked = () => (app.earth ? app.earth.counts.hits + app.earth.counts.misses : 0);
      const until = async (what: string, ok: () => Promise<boolean>, ms = 20_000) => {
        for (const t0 = Date.now(); Date.now() - t0 < ms; await Bun.sleep(200)) if (await ok()) return;
        throw new Error(`not within ${ms / 1000} s: ${what}; ${JSON.stringify(await zoom())}`);
      };
      // (what the loader wants: a window of tiles a level, from the camera and where it looks. Every file it asks is one of theirs or of the
      // rings it loads ahead about them, quietly, for minutes: files counted in a still view were those, not the grid's — a probe of
      // 1 Jan 2027, the grid off: 58 in 12 s, none asked twice)
      const wanted = () => app.js<string>(`JSON.stringify(__bh.renderer.earthTiles.levels.map((l) => [l.z, l.want]))`);
      // (the windows full, by the loader's own account, for two seconds; never so within the time: said, and red)
      const calm = async (ms: number) => {
        const t0 = Date.now();
        for (let same = 0; same < 8; await Bun.sleep(250)) {
          same = (await app.js<number>(`__bh.renderer.earthTiles.pending`)) ? 0 : same + 1;
          if (Date.now() - t0 > ms)
            throw new Error(`still loading after ${ms / 1000} s: ${await app.js(`__bh.renderer.earthTiles.pendingWhy(6).join("; ")`)}`);
        }
        console.log(`  the tiles in after ${((Date.now() - t0) / 1000).toFixed(0)} s, ${asked()} files`);
      };
      const look = (fov: number) => app.js(`(__bh.settings.fov = ${fov}, document.body.classList.add("hide-ui"), __bh.touch(), 1)`);

      // the game's fields: none of it
      await look(40);
      await Bun.sleep(1500);
      expect(await zoom()).toBeNull();

      // the narrow one, the grid held off: the witness
      await app.js(`(__bh.renderer.terrainZoomOn = false, 1)`);
      await look(10);
      await calm(90_000);
      const [ground, before, windows] = [await contact(), asked(), await wanted()];
      expect(windows.length).toBeGreaterThan(100);
      // (a relief, read in metres: not one figure sixty times)
      expect(new Set(ground.map((g) => JSON.stringify(g))).size).toBeGreaterThan(50);
      // (how far the ground is from that reading [m]: read again without the grid, the same to a few billionths — the place's own arithmetic)
      const moved = async () => Math.max(...(await contact()).map((h, k) => Math.abs(h - ground[k]!)));
      const same = await moved();
      console.log(`  the ground read twice without the grid: ${same.toExponential(1)} m apart at most`);
      expect(same).toBeLessThan(1e-6);
      expect(await zoom()).toBeNull();
      // (nothing else moves from one picture to the next: the near bushes sway in the wind, their shadows with them — up to 2 % of the squares
      // below, as much as the grid's own; the clock held too. And the scenery in: the trees and their shadows come after the tiles)
      await app.js(`(__bh.renderer.treeWindOn = false, __bh.settings.animate = false, 1)`);
      await until("the scenery in", async () => (await app.js<string>(`__bh.renderer.earthScenery.stats().status`)) === "ready", 40_000);
      await Bun.sleep(4000);
      await app.snap("remote-results/terrain-zoom-off.png");

      const grid = async () => {
        await app.js(`(__bh.renderer.terrainZoomOn = true, 1)`);
        await until("the grid drawn, settled", async () => {
          const z = await zoom();
          return !!z?.drawn && z.share === 0;
        });
        await Bun.sleep(1500);
      };
      await grid();
      await app.snap("remote-results/terrain-zoom-on.png");
      // (without it again, after: whatever else drifted meanwhile is in the witness)
      await app.js(`(__bh.renderer.terrainZoomOn = false, 1)`);
      await until("the grid put away", async () => !(await zoom())?.drawn);
      await Bun.sleep(1500);
      await app.snap("remote-results/terrain-zoom-off-again.png");
      await grid();
      const z = (await zoom())!;
      console.log(`  the grid: aim ${Math.round(z.aim!.far)} m off, ${z.bakes} bakes, ${(z.bytes / 1e6).toFixed(1)} MB`);
      expect(z.aim!.far).toBeGreaterThan(4000);
      expect(await moved()).toBeLessThan(1e-6);
      // (not a tile more wanted for it)
      expect(await wanted()).toBe(windows);
      console.log(`  the loader wants the same tiles; ${asked() - before} files loaded ahead meanwhile`);

      // (drawn elsewhere than it was: the images differ where the relief is, as two without it do not)
      const [off, again, on] = (await Promise.all(
        ["off", "off-again", "on"].map((n) => Bun.file(`remote-results/terrain-zoom-${n}.png`).bytes().then(readPng)),
      )) as [Pixels, Pixels, Pixels];
      // (squares of 8 pixels, each one's mean: pixel by pixel, the near leaves' edges shimmer as much from one image to the next as a quarter
      // of what the grid changes — six runs of 1 Jan 2027, the same code: red four times. A ridge moved fills its squares, a shimmer does not)
      const B = 8;
      const means = (p: Pixels) => {
        const [w, h] = [Math.floor(p.width / B), Math.floor(p.height / B)];
        const out = new Float64Array(w * h * 2);
        for (let y = 0; y < h * B; y++)
          for (let x = 0; x < w * B; x++) {
            const [i, k] = [(y * p.width + x) * p.channels, (Math.floor(y / B) * w + Math.floor(x / B)) * 2];
            out[k]! += p.data[i]! / (B * B);
            out[k + 1]! += p.data[i + 1]! / (B * B);
          }
        return out;
      };
      const apart = (a: Pixels, b: Pixels) => {
        const [p, q] = [means(a), means(b)];
        let n = 0;
        for (let k = 0; k < p.length; k += 2) if (Math.abs(p[k]! - q[k]!) + Math.abs(p[k + 1]! - q[k + 1]!) > 24) n++;
        return n / (p.length / 2);
      };
      console.log(
        `  squares of ${B} pixels apart: with the grid ${(100 * apart(off, on)).toFixed(2)} %, without it twice ${(100 * apart(off, again)).toFixed(2)} %`,
      );
      expect(Math.min(apart(off, on), apart(again, on))).toBeGreaterThan(4 * apart(off, again) + 0.002);

      // the view turned elsewhere, the zoom kept: the ground there is the same; then the zoom left: it goes
      await app.hold("ArrowRight", 600);
      await Bun.sleep(3000);
      // (the witness: the windows do follow where the view looks)
      expect(await wanted()).not.toBe(windows);
      expect(await moved()).toBeLessThan(1e-6);
      await look(40);
      await until("the grid gone", async () => !(await zoom())?.drawn);
      expect(await moved()).toBeLessThan(1e-6);
      expect(await app.js<number>(`__bh.renderer.gpuErrors`)).toBe(0);
    } finally {
      app.close();
    }
  },
  170_000,
);
