// The tide (docs/PLAN-MER-PROCHE-AAA.md MP10; Sam, 29 Dec 2026: « en plus des marées »): the same places at low, mean and high water, seen
// from the same point. Learned when it passes: the sea's level is one for the ground stood on, the image and the near sea — the flats bared
// at low water, under the sea at high, the dry land behind them where it was —; when it fails, which of them stayed behind.
// Duration: ~5 min (one place: ~2). TIDE_SPOTS=montsaintmichel,saintmalo: some of them; TIDE_JS: page code run at each view.
import { afterAll, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";
afterAll(stopServer);
const OUT = process.env.TIDE_OUT ?? "remote-results/near-tide";
/** the share of a capture's lower half that is black */
async function black(file: string): Promise<number> {
  const p = readPng(await Bun.file(file).bytes());
  let dark = 0,
    all = 0;
  for (let y = p.height >> 1; y < p.height * 0.9; y += 3)
    for (let x = 0; x < p.width; x += 3) {
      const c = (y * p.width + x) * p.channels;
      all++;
      if (p.data[c]! < 3 && p.data[c + 1]! < 3 && p.data[c + 2]! < 3) dark++;
    }
  return dark / all;
}
interface Spot {
  /** the camera [°, m over the mean sea], its heading and pitch [°] */
  at: [number, number, number, number, number];
  /** a flat the tide bares and floods, a land it never reaches, the open water [°] */
  flat: [number, number];
  dry: [number, number];
  tides: { low: number; high: number };
}
const SPOTS: Record<string, Spot> = {
  montsaintmichel: {
    // (from the causeway, out to the open bay)
    at: [48.6305, -1.509, 110, 335, -9],
    flat: [48.66, -1.54],
    dry: [48.6125, -1.5075],
    tides: { low: -5, high: 6 },
  },
  saintmalo: { at: [48.6605, -2.0135, 70, 200, -14], flat: [48.6568, -2.0085], dry: [48.6525, -2.0075], tides: { low: -5, high: 5.5 } },
};
test.skipIf(!E2E)(
  "the tide bares and floods the flats, for all who read the sea",
  async () => {
    const app = await App.boot({ width: 1600, height: 900, hash: "scene=game:artemis", tiles: true });
    const wrong: string[] = [];
    try {
      await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, weather: "fair", earthClouds: 0.25, tide: "mean" });
        __bh.game.setDate("2026-07-10T10:30:00Z"); document.body.classList.add("hide-ui");
        __bh.renderer.seaOverride = { wind: { hs: 0.3, tp: 3, to: 2.8 }, swell: { hs: 0.6, tp: 8, to: 2.8 }, source: "marine" }; return 1; })()`);
      for (const name of process.env.TIDE_SPOTS?.split(",") ?? Object.keys(SPOTS)) {
        const S = SPOTS[name]!;
        let geoid = 0;
        for (const [water, level] of [
          ["mean", 0],
          ["low", S.tides.low],
          ["high", S.tides.high],
        ] as const) {
          await app.js(`(__bh.renderer.tideOverride = ${level}, 1)`);
          const look = () =>
            app.js<number>(`(async () => { __bh.viewAt(${S.at[0]}, ${S.at[1]}, { altM: ${S.at[2]} + ${geoid}, heading: ${S.at[3]}, pitch: ${S.at[4]}, fov: 60 });
              for (let i = 0; i < 8; i++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return (__bh.renderer.seaSurf?.hc ?? NaN) + __bh.renderer.tide; })()`);
          // (while the water of the other tide is made, the game's own sea: it was black for seconds — Sam, 29 Dec 2026)
          if (geoid) {
            const seen: number[] = [];
            for (const since = Date.now(); Date.now() - since < 9000; ) {
              await app.snap(`${OUT}/${name}-${water}-turn.png`);
              seen.push(await black(`${OUT}/${name}-${water}-turn.png`));
              await Bun.sleep(300);
            }
            const most = Math.max(...seen);
            console.log(JSON.stringify({ name, water, turning: seen.length, black: +most.toFixed(3) }));
            if (most > 0.02) wrong.push(`${name} ${water}: ${(most * 100).toFixed(0)} % black while the tide turned`);
          }
          const hc = await look();
          if (Math.abs(hc - S.at[2]) > 1) {
            geoid += S.at[2] - hc;
            await look();
          }
          await app
            .dataSettled(`${name} ${water}`, { maxMs: 60_000 })
            .catch((e) => console.log(`(not settled: ${String(e).slice(0, 160)})`));
          const ready =
            "(() => { const n = __bh.renderer.nearSea; __bh.touch(); return n && (n.state === 'no sea near' || (n.state === 'drawn' && n.share >= 1)) && n.settled !== false && n.stamp === __bh.renderer.earthTiles.stamp && !n.making && !n.coming; })()";
          for (const since = Date.now(); Date.now() - since < 40_000 && !(await app.js<boolean>(ready)); ) await Bun.sleep(300);
          await Bun.sleep(3000);
          await app.shot(`${OUT}/${name}-${water}.png`);
          if (process.env.TIDE_JS) console.log(JSON.stringify(await app.js(await Bun.file(process.env.TIDE_JS).text())));
          const r = await app.js<{
            tide: number;
            state: string;
            level: number;
            flat: number;
            dry: number;
          }>(`(() => { const R = __bh.renderer, D = Math.PI / 180;
            const h = (la, lo) => { const c = Math.cos(la * D); return +(R.earthGroundOf([c * Math.cos(lo * D), c * Math.sin(lo * D), Math.sin(la * D)], 2) - ${geoid}).toFixed(2); };
            return { tide: R.tide, state: R.nearSea.state, level: R.nearSea.coast?.level, flat: h(${S.flat}), dry: h(${S.dry}) }; })()`);
          console.log(JSON.stringify({ name, water, ...r }));
          if (Math.abs(r.tide - level) > 0.06) wrong.push(`${name} ${water}: the tide is ${r.tide}, not ${level}`);
          if (water === "high" && Math.abs(r.flat - level) > 1) wrong.push(`${name}: the flat stands at ${r.flat} at high water`);
          if (water === "low" && r.flat < level + 1) wrong.push(`${name}: the flat is under the low water (${r.flat})`);
        }
      }
      expect(wrong).toEqual([]);
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  600_000,
);
