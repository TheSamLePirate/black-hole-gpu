// probe-perf — the near sea's first image (docs/PLAN-MER-OPTIM.md): off the Almanarre, an eye that does not move, the near sea thrown away and made anew
// NEAR_FIRST times (6). Each time: what its first image asks of the page (`first`, the rest its usual), the longest the page is held while it is made and
// shown, the longest wait between two finished images.
// What a pass teaches: how much of the hitch at a coast is the near sea's own, on one code or another. Nothing judged but that it is drawn each time.
// Duration: ~50 s.
import { afterAll, expect, test } from "bun:test";
import { App, E2E, stopServer } from "../lib/app";

afterAll(stopServer);
const times = Number(process.env.NEAR_FIRST ?? 6);
const ONCE = `(async () => { const R = __bh.renderer, N = R.nearSea, own = N.encode, spent = [], held = [], waits = []; let last = R.completedFrames, at = performance.now();
  const seen = new PerformanceObserver((l) => { for (const e of l.getEntries()) held.push([Math.round(e.duration), e.startTime]); }); seen.observe({ type: "longtask" });
  N.encode = function (...a) { const t = performance.now(); own.apply(this, a); spent.push(performance.now() - t); };
  const t0 = performance.now(); N.release(); let since = 0;
  while (performance.now() - t0 < 40000 && !(since && performance.now() - since > 4000)) { __bh.touch(); await new Promise((f) => requestAnimationFrame(f)); if (R.completedFrames !== last) { waits.push([performance.now() - at, at]); last = R.completedFrames; at = performance.now(); } if (spent.length && !since) since = performance.now(); }
  N.encode = own; seen.disconnect(); waits.push([performance.now() - at, at]); const top = (a, n) => a.map((x) => Math.round(x)).sort((x, y) => y - x).slice(0, n), when = (a, n) => a.sort((x, y) => y[0] - x[0]).slice(0, n).map(([ms, from]) => Math.round(ms) + " at " + ((from - since) / 1000).toFixed(2)); const rest = spent.slice(5).sort((x, y) => x - y);
  return { made: since ? Math.round(since - t0) : null, first: top(spent.slice(0, 5), 3), usual: +(rest[rest.length >> 1] ?? 0).toFixed(1), held: when(held, 4), waits: when(waits, 5), wait: Math.round(waits.sort((x, y) => x[0] - y[0])[waits.length >> 1]?.[0] ?? 0), marks: performance.getEntriesByType("measure").filter((e) => e.startTime > t0 && e.duration > 15).map((e) => e.name + " " + Math.round(e.duration) + " at " + ((e.startTime - since) / 1000).toFixed(2)).slice(0, 20), state: N.state }; })()`;
test.skipIf(!E2E)(
  "the near sea's first image",
  async () => {
    const app = await App.boot({ width: 1280, height: 720, hash: "scene=game:artemis", tiles: true });
    try {
      await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", dynamicResolution: false, animate: true, ship: false, nearSea: "medium" }); __bh.renderer.debugSkipShip = true;
        __bh.game.setDate("2026-07-10T15:30:00Z"); document.body.classList.add("hide-ui"); __bh.viewAt(43.0669, 6.122, { altM: 72, heading: 70, pitch: -28, fov: 60 }); return 1; })()`);
      await app.waitFor(
        `(__bh.touch(), __bh.renderer.kernelsSettled && !__bh.renderer.compilesPending && __bh.renderer.nearSea?.state === "drawn" && __bh.renderer.nearSea.settled)`,
        180_000,
      );
      for (let k = 0; k < times; k++) {
        const r = await app.js<{ made: number | null; state: string }>(ONCE);
        console.log("first", k, JSON.stringify(r));
        expect(r.state).toBe("drawn");
      }
      await app.shot("remote-results/near-first/after.png");
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  420_000,
);
