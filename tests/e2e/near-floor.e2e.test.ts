// contract — The sea's bed stays the measured one, and holds the eye (docs/PROBLEMES-A-REGLER.md « le fond mesuré oublié », the film's session, 30 Dec
// 2026): off Porquerolles and Pampelonne, seen from high, then from 40 m, then dived at by `viewAt` and by the film's eye: the depths measured there are
// still held, the near sea's bed is theirs to 0.8 m, and the eye never goes under it. The far relief's tiles took the depths of the shore one was at away:
// 11.7 m of water, a guess, where 2.1 are measured, and no floor to be seen.
// Witness: the depths taken away again, the bed is seen to go wrong.
// What a pass teaches: what one sees under water is the place's own; a failure says where, how deep it is and should be.
// Duration: ~2 min, up to 6 where the relief comes slowly. FLOOR_PLACES=pampelonne: some of the places (none: the witness alone).
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

afterAll(stopServer);
const OUT = "remote-results/near-floor";
const PLACES = [
  ["porquerolles", 43.01206, 6.23107],
  ["pampelonne", 43.23655, 6.6656],
] as const;
interface Floor {
  hc: number;
  bed: number | null;
  measured: number | null;
}

test.skipIf(!E2E)(
  "the near sea's bed is the measured one, however the view goes, and holds the eye",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1280, height: 720, hash: "scene=game:artemis", tiles: true });
    const wrong: string[] = [];
    try {
      await app.js(
        `(Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", tide: "mean" }), __bh.game.setDate("2026-07-10T14:37:03Z"), 1)`,
      );
      for (const [name, lat, lon] of PLACES.filter(([n]) => !process.env.FLOOR_PLACES || process.env.FLOOR_PLACES.split(",").includes(n))) {
        const N = await app.js<number>(`__bh.sys.geoid(${lat}, ${lon})`);
        const look = (h: number, pitch: number) =>
          app.js(`__bh.viewAt(${lat}, ${lon}, { altM: ${h + N}, heading: 150, pitch: ${pitch}, fov: 60 }) ?? null`);
        const read = () =>
          app.js<Floor>(
            `(() => { const R = __bh.renderer, D = Math.PI / 180; return { hc: R.seaSurf?.hc, bed: R.nearSea?.bedAt(${lat} * D, ${lon} * D) ?? null, measured: R.earthTiles.measuredDepth(${lat} * D, ${lon} * D) }; })()`,
          );
        const whole = () =>
          app
            .waitFor(
              "(__bh.touch(), __bh.renderer.nearSea?.state === 'drawn' && __bh.renderer.nearSea.share >= 1 && __bh.renderer.nearSea.settled && __bh.renderer.nearSea.stamp === __bh.renderer.earthTiles.stamp)",
              30_000,
            )
            .catch(() => console.log(`(${name}: still being read)`));
        const judge = (what: string, r: Floor) => {
          console.log(JSON.stringify({ name, what, ...r }));
          if (r.measured === null) wrong.push(`${name}, ${what}: the measured depths are gone`);
          else if (r.bed === null || Math.abs(r.bed + r.measured) > 0.8)
            wrong.push(`${name}, ${what}: the bed at ${r.bed} m, ${-r.measured} measured`);
          if (r.bed !== null && r.hc < r.bed + 0.2) wrong.push(`${name}, ${what}: the eye at ${r.hc} m, under the bed at ${r.bed}`);
        };
        // (from high up: the relief of a whole coast asks for its own depths)
        for (const h of [9000, 2500, 40]) {
          await look(h, -25);
          await app
            .dataSettled(`${name} from ${h} m`, { maxMs: h === 40 ? 40_000 : 15_000 })
            .catch((e) => console.log(`(${String(e).slice(0, 120)})`));
        }
        await whole();
        judge("from 40 m", await read());
        for (const h of [-1, -9]) {
          await look(h, 2);
          await app.js(
            `(async () => { for (let i = 0; i < 90; i++) { __bh.film.eye(${lat}, ${lon}, ${h + N}, 150, 2, 60, 0); __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return 1; })()`,
          );
          await whole();
          judge(`dived at ${h} m`, await read());
          await app.shot(`${OUT}/${name}${h}.png`);
        }
      }
      // (the witness)
      const [, lat, lon] = PLACES[0];
      const [was, now] = await app.js<
        [number, number]
      >(`(async () => { const R = __bh.renderer, T = R.earthTiles, D = Math.PI / 180, N = __bh.sys.geoid(${lat}, ${lon});
        const wait = async (ms) => { for (const t = performance.now(); performance.now() - t < ms; ) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } };
        __bh.viewAt(${lat}, ${lon}, { altM: 10 + N, heading: 150, pitch: -10, fov: 60 }); for (const t = performance.now(); performance.now() - t < 40000 && !(R.nearSea?.bedAt(${lat} * D, ${lon} * D) < 0 && R.nearSea.settled); ) await wait(300); await wait(3000);
        const bed = () => R.nearSea.bedAt(${lat} * D, ${lon} * D), was = bed(); T.measuredDepth = () => null; T.stamp++; for (const t = performance.now(); performance.now() - t < 60000 && Math.abs(bed() - was) < 2; ) await wait(300); const now = bed(); delete T.measuredDepth; T.stamp++; return [was, now]; })()`);
      console.log(JSON.stringify({ witness: { was, now } }));
      if (was === null || !(Math.abs(now - was) > 2)) wrong.push(`the depths taken away: the bed stays (${was}, ${now})`);
      expect(wrong).toEqual([]);
    } finally {
      app.close();
    }
  },
  540_000,
);
