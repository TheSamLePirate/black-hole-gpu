// journey — down to the water by hand, in the page (docs/PLAN-CE-QUI-FLOTTE.md F3): off the Almanarre the A320, the F-35 and the Ranger flown from 200 m by
// the stick and the throttle alone (the recipes of docs/VOL-AVIONS.md §5.3 bis and docs/VOL-VAISSEAUX.md §2.7), then a minute on the water.
// What a pass teaches: the drawn sea and the flight agree at speed: each touches gently, stays whole, slows, floats. The unit test flies the same on a
// made-up sea. Duration: ~4 min. DITCH=a320: one craft; DITCH_OUT: where the images go.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

afterAll(stopServer);
const OUT = process.env.DITCH_OUT ?? "remote-results/ditching";
/** 3 km off the beach, open to the west (the Ranger, faster, needs 4.5 km of water: from further out, towards Carqueiranne) */
const AT = { lat: 43.045, lon: 6.09, hdg: 20 };
const FAR = { lat: 43.01, lon: 6.06, hdg: 5 };
const CRAFT: Record<string, { from: number; at: number; flaps: number; flare: boolean; power: [number, number] }> = {
  a320: { from: 80, at: 68, flaps: 0.5, flare: true, power: [0.35, 0.03] },
  f35: { from: 80, at: 68, flaps: 1, flare: false, power: [0.5, 0.06] },
  ranger: { from: 120, at: 105, flaps: 1, flare: false, power: [0.5, 0.06] },
};
const wanted = (process.env.DITCH ?? Object.keys(CRAFT).join(",")).split(",");

/** page code: the pilot's hand, read each frame (tests/craft-afloat.test.ts approach, the same) */
const HAND = (
  o: (typeof CRAFT)[string],
) => `(() => { const c = __bh.camera, o = ${JSON.stringify(o)}; c.gearDown = false; c.airFlight.cfg.flaps = o.flaps;
  c.pilot.throttle = 0.5; c.__own ??= c.pilotInput; let trim = 0, last = performance.now(); const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
  c.pilotInput = function (pad) { const i = c.__own.call(c, pad), G = c.geoNow(), a = c.attitudeNow(), now = performance.now(), dt = Math.min((now - last) / 1000, 0.1); last = now;
    if ((__bh.renderer.nearSea?.sea?.water.under ?? -1) > 0) window.__dived = (window.__dived ?? 0) + 1;
    if (!G || c.ourLanded) { c.pilot.throttle = 0; return i; }
    const v = Math.max(c.airFlight.last?.speed ?? o.from, 30), off = ((G.alt > 45 ? -5 : G.alt > 15 ? -3 : -1.2) - G.vs) / v; trim = clamp(trim + off * 0.35 * dt, -0.1, 0.25);
    const low = o.flare && G.alt < 9, nose = low ? 0.13 : clamp(0.05 + trim + 0.7 * off, -0.12, 0.24);
    c.pilot.throttle = low ? 0 : clamp(o.power[0] + o.power[1] * (o.at - v), 0, 1);
    return { ...i, pitch: clamp(3.5 * (nose - (a.pitch ?? 0)), -0.7, 0.7), roll: clamp(-2.2 * (a.bank ?? 0), -0.6, 0.6) }; }; return 1; })()`;
interface State {
  alt: number;
  vs: number;
  at: string;
  v: number;
  nose: number;
  sea: { broken: boolean; way: number; h: number } | null;
  touch: { sink: number; along: number; gear: string } | null;
  lost: string | null;
}
const STATE = `(() => { const c = __bh.camera, G = c.geoNow(), S = c.ourLanded?.sea; return { alt: G?.alt ?? NaN, vs: G?.vs ?? NaN, at: G ? G.lat.toFixed(4) + " " + G.lon.toFixed(4) : "", v: c.airFlight.last?.speed ?? 0, nose: ((c.attitudeNow().pitch ?? 0) * 180) / Math.PI, sea: S ? { broken: S.broken, way: Math.hypot(...S.way), h: S.A.heave } : null, touch: c.lastTouch, lost: c.airFlight.failure ?? null }; })()`;

test.skipIf(!E2E)(
  "flown down to the water by hand",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1280, height: 720, hash: "scene=game:artemis", tiles: true });
    try {
      await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", wind: 0, tide: "mean", dynamicResolution: false, animate: true, flightMode: "plane", f35AutoProtect: false });
        __bh.game.setDate("2026-07-10T15:30:00Z"); __bh.renderer.seaOverride = { wind: { hs: 0.3, tp: 3, to: 1.2 }, swell: { hs: 0.7, tp: 8, to: 1.2 }, source: "marine" }; return 1; })()`);
      for (const name of wanted) {
        const o = CRAFT[name]!,
          P = name === "ranger" ? FAR : AT;
        await app.js(`(__bh.settings.vessel = "${name}", __bh.settings.animate = true, 1)`);
        await app.waitFor(`__bh.fleet.active === "${name}"`, 60_000);
        const place = `(__bh.game.flyAt(${P.lat}, ${P.lon}, 200, ${P.hdg}, ${o.from}), __bh.camera.pilot.throttle = 0.5, __bh.settings.animate = false, __bh.settings.flightMode = "plane", 1)`;
        // (once to bring the place in, the time held; then flown from there)
        await app.js(`(${place}, __bh.settings.shipMount = "chase", __bh.refresh(), __bh.camera.viewReset?.(), 1)`);
        await app.dataSettled(`ditching ${name}`, { maxMs: 40_000 }).catch((e) => console.log(String(e).slice(0, 100)));
        await app.waitFor(`(__bh.touch(), __bh.renderer.kernelsSettled && !__bh.renderer.compilesPending)`, 90_000);
        await app.js(`(${place}, ${HAND(o)}, __bh.settings.animate = true, 1)`);
        const from = Date.now();
        let s = await app.js<State>(STATE),
          shown = false;
        while (!s.sea && !s.lost && Date.now() - from < 100_000) {
          await Bun.sleep(250);
          s = await app.js<State>(STATE);
          if (Math.round((Date.now() - from) / 250) % 20 === 0)
            console.log(
              `  ${name} ${s.alt.toFixed(0)} m, ${s.vs.toFixed(1)} m/s, ${s.v.toFixed(0)} m/s, nose ${s.nose.toFixed(1)}°, ${s.at}`,
            );
          if (!shown && s.alt < 14) {
            shown = true;
            await app.shot(`${OUT}/${name}-final.png`);
          }
        }
        await app.shot(`${OUT}/${name}-touch.png`);
        console.log(name, JSON.stringify(s));
        expect([name, s.lost, s.sea?.broken]).toEqual([name, null, false]);
        expect(s.touch!.sink).toBeLessThan(3);
        await app.waitFor(`(__bh.touch(), Math.hypot(...(__bh.camera.ourLanded?.sea?.way ?? [99, 0])) < 6)`, 60_000);
        await Bun.sleep(3000);
        const after = await app.js<State>(STATE);
        console.log(name, "slowed", JSON.stringify(after));
        await app.shot(`${OUT}/${name}-afloat.png`);
        expect(after.lost).toBeNull();
        expect(after.sea!.way).toBeLessThan(12);
        // (the view behind it stays out of the water: nose high at the touch, its tail's side went under)
        expect(await app.js<number>("window.__dived ?? 0"), `${name}: images from under the water`).toBe(0);
        await app.js("(__bh.camera.pilotInput = __bh.camera.__own, 1)");
      }
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  600_000,
);
