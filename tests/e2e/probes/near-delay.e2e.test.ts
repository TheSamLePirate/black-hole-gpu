// probe — how long the near sea is awaited, and how it comes in (docs/PLAN-MER-OPTIM.md): an aircraft put on its way to the Almanarre, a helicopter held
// over the water, a walker on the beach, that flight loaded again from another continent. Each: the time from the placement to the water's appearance and
// to its full share, what was awaited meanwhile, the longest images of the ten seconds about it, and a strip of images across the passage.
// What a pass teaches: the delay a player sees, case by case, one code against another; whether the sea jumps when it comes (the strips: read them).
// Duration: ~5 min; NEAR_DELAY=heli,foot: some. NEAR_DELAY_OUT: the strips.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";

afterAll(stopServer);
const OUT = process.env.NEAR_DELAY_OUT ?? "remote-results/near-delay";
const LAT = 43.0669,
  LON = 6.122;
/** page code: put there, then what comes; `far`: elsewhere first, the near sea thrown away */
const FAR = `(() => { __bh.viewAt(48.2, 2.6, { altM: 9000, heading: 0, pitch: -30, fov: 60 }); return 1; })()`;
/** page code: the pilot's hand held to a height and a speed, its wings level */
const HOLD = `(() => { const c = __bh.camera, clamp = (x, a, b) => Math.min(Math.max(x, a), b); c.gearDown = false; c.airFlight.cfg.flaps = 0; c.__own ??= c.pilotInput; let trim = 0, last = performance.now();
  c.pilotInput = function (pad) { const i = c.__own.call(c, pad), G = c.geoNow(), a = c.attitudeNow(), now = performance.now(), dt = Math.min((now - last) / 1000, 0.1); last = now; if (!G) return i;
    const v = Math.max(c.airFlight.last?.speed ?? 110, 30), off = (clamp(0.12 * ((window.__high ?? 120) - G.alt), -5, 5) - G.vs) / v; trim = clamp(trim + off * 0.35 * dt, -0.1, 0.25);
    c.pilot.throttle = clamp(0.4 + 0.05 * (110 - v), 0, 1);
    return { ...i, pitch: clamp(3.5 * (clamp(0.05 + trim + 0.7 * off, -0.12, 0.24) - (a.pitch ?? 0)), -0.7, 0.7), roll: clamp(-2.2 * (a.bank ?? 0), -0.6, 0.6) }; }; return 1; })()`;
const CASES: Record<string, string> = {
  // (an eye held over the surf, to see its foam from the first moment)
  shore: `__bh.viewAt(43.0702, 6.1286, { altM: 9, heading: 335, pitch: -14, fov: 60 });`,
  plane: `__bh.game.flyAt(43.05, 6.09, 120, 62, 110); __bh.settings.shipMount = "chase"; __bh.refresh(); __bh.camera.viewReset?.(); ${HOLD};`,
  heli: `__bh.mode.set("ship"); __bh.heli.air({ lat: ${LAT}, lon: ${LON}, h: __bh.sys.geoid(${LAT}, ${LON}) + 25, hdg: 60, speed: 0 }); __bh.settings.shipMount = "around"; __bh.refresh(); __bh.camera.viewReset(); Object.assign(__bh.camera.outside, { yaw: 180, pitch: 20, dist: 40 }); __bh.heli.ap({ hdg: 60, ias: 0, crht: 25 });`,
  foot: `__bh.viewAt(43.0702, 6.1292, { altM: 3, heading: 240, pitch: -4, fov: 60 }); __bh.mode.set("foot");`,
};
const WATCH = `(async () => { const R = __bh.renderer, t0 = performance.now(), since = {}, waits = [], strip = []; let was = "", last = R.completedFrames, at = t0, drawn = 0, whole = 0, n = 0;
  const c = document.createElement("canvas"); c.width = 800; c.height = 450; const x = c.getContext("2d"), foam = [0, 1, 3, 6], kept = [];
  const keep = () => { x.drawImage(R.canvas ?? document.querySelector("canvas"), 0, 0, 800, 450); return c.toDataURL("image/jpeg", 0.8); };
  while (performance.now() - t0 < 100000 && !(drawn && performance.now() - drawn > 7000)) { __bh.touch(); await new Promise((f) => requestAnimationFrame(f)); const now = performance.now(), N = R.nearSea, s = N?.state ?? "none"; n++;
    if (s !== was) { since[s] ??= +((now - t0) / 1000).toFixed(1); was = s; }
    if (R.completedFrames !== last) { waits.push([now - at, at]); last = R.completedFrames; at = now; if (!drawn && n % 6 === 0) { strip.push(["before", keep()]); if (strip.length > 2) strip.shift(); }
      else if (drawn && strip.length < 12 && (now - drawn < 900 || n % 8 === 0)) strip.push([((now - drawn) / 1000).toFixed(2), keep()]); }
    if (!drawn && s === "drawn") drawn = now; if (whole && foam.length && now - whole >= foam[0] * 1000 && R.completedFrames > last - 1) { kept.push([foam.shift() + "s", keep()]); } if (!whole && (N?.share ?? 0) >= 1) whole = now; }
  const near = waits.filter((w) => Math.abs(w[1] - (drawn || t0)) < 5000).sort((a, b) => b[0] - a[0]).slice(0, 4).map(([ms, from]) => Math.round(ms) + " at " + ((from - drawn) / 1000).toFixed(2));
  const all = waits.map((w) => w[0]).sort((a, b) => a - b);
  return { drawn: drawn ? +((drawn - t0) / 1000).toFixed(1) : null, whole: whole ? +((whole - t0) / 1000).toFixed(1) : null, since, near, usual: Math.round(all[all.length >> 1] ?? 0), strip, kept }; })()`;

test.skipIf(!E2E)(
  "how long the near sea is awaited",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const wanted = process.env.NEAR_DELAY?.split(",") ?? ["plane", "heli", "foot", "load"];
    const app = await App.boot({ width: 1280, height: 720, hash: "scene=game:artemis", tiles: true });
    try {
      await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", wind: 0, tide: "mean", dynamicResolution: false, animate: true, f35AutoProtect: false, nearSea: "medium" });
        __bh.game.setDate("2026-07-10T15:30:00Z"); document.body.classList.add("hide-ui"); __bh.renderer.seaOverride = { wind: { hs: 0.3, tp: 3, to: 1.2 }, swell: { hs: 0.7, tp: 8, to: 1.2 }, source: "marine" }; window.__told = []; const own = console.error; console.error = (...a) => { window.__told.push(a.map((x) => x?.stack ?? String(x)).join(" ").slice(0, 700)); own(...a); }; return 1; })()`);
      let saved: string | null = null;
      for (const name of wanted) {
        const craft = name === "plane" ? "f35" : "h145";
        if (name === "load" && !saved) continue;
        await app.js(`(__bh.settings.vessel = "${craft}", 1)`);
        await app.waitFor(`__bh.fleet.active === "${craft}"`, 60_000);
        await app.js(FAR);
        await Bun.sleep(4000);
        await app.js(`(__bh.renderer.nearSea?.release(), window.__seen = null, 1)`);
        const go = name === "load" ? `__bh.game.importSave(${JSON.stringify(saved)}, false);` : CASES[name]!;
        await app.js(`(() => { ${go} void ${WATCH}.then((s) => (window.__seen = s)); return 1; })()`);
        await app.waitFor("window.__seen !== null", 115_000);
        const seen = await app.js<{ drawn: number | null; strip: [string, string][]; kept: [string, string][] }>("window.__seen");
        const { strip, kept, ...said } = seen;
        // (from its full share on: 0, 1, 3 and 6 s)
        for (const [when, url] of kept) await Bun.write(`${OUT}/${name}-foam-${when}.jpg`, Buffer.from(url.split(",")[1]!, "base64"));
        console.log(`delay ${name}: ${JSON.stringify(said)}`);
        for (const e of await app.js<string[]>("window.__told.splice(0)")) console.log(`  told: ${e}`);
        for (const [k, [when, url]] of strip.entries())
          await Bun.write(`${OUT}/${name}-${String(k).padStart(2, "0")}-${when}.jpg`, Buffer.from(url.split(",")[1]!, "base64"));
        // (and once everything is in)
        if (process.env.NEAR_DELAY_LATE) {
          await app.waitFor("(__bh.touch(), __bh.renderer.nearSea.settled)", 90_000).catch(() => console.log(`  ${name}: not settled`));
          await app.shot(`${OUT}/${name}-late.png`);
        }
        if (name === "heli") saved = await app.js<string>(`JSON.stringify(__bh.game.snapshot())`);
        expect(said.drawn, `${name}: the near sea`).not.toBeNull();
      }
      expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
    } finally {
      app.close();
    }
  },
  700_000,
);
