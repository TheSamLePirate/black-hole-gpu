import { afterAll, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// contract — The sea heard (src/audio/sea-voice.ts, docs/AUDIO.md « Les sources »; Sam's near sea, 29 Dec 2026), in the real page and its real audio graph: at the
// Almanarre's edge under a 1.6 m swell, each wave that is drawn breaking is a voice at its place, what comes out rises with them; the time held, nothing;
// from ninety metres above, less; under the water dull; its own recording kept for one's ears (remote-results/near-sound/*.webm).
// What a pass teaches: the chain from the wave drawn to the output holds; a failure says which link: no wave told, no voice, no level.
// Duration: ~4 min, 8 on a loaded Mac. SOUND_VIEWS=above,edge,breakers,under: some of them.
afterAll(stopServer);
const OUT = "remote-results/near-sound";
/** metres off the shore, height over the sea [m] */
const VIEWS: Record<string, [number, number]> = { above: [-4, 90], edge: [-4, 1.8], breakers: [30, 1.6], under: [110, -1.8] };
const SEA = 268;

/** page code: twelve seconds heard: recorded, and image by image the time, the loudest breaker's voice at the ear, the world's level measured */
const LISTEN = `(async () => { const R = __bh.renderer, A = __sound, f = () => new Promise((q) => requestAnimationFrame(q));
  const D = A.ctx.createMediaStreamDestination(); A.busses.master.connect(D);
  const rec = new MediaRecorder(D.stream, { mimeType: "audio/webm;codecs=opus" }), parts = []; rec.ondataavailable = (e) => parts.push(e.data); rec.start();
  const log = []; let cpu = 0; const t0 = performance.now();
  while (performance.now() - t0 < 12000) { __bh.touch(); await f(); const a = performance.now(); const h = R.seaHeard(); cpu += performance.now() - a;
    const V = A.seaV; let loud = 0; for (const b of V?.breakers ?? []) loud += b.roar.gain.value * 12 / Math.max(12, Math.hypot(b.panner.positionX.value, b.panner.positionY.value, b.panner.positionZ.value));
    log.push([(performance.now() - t0) / 1000, loud, 10 ** ((A.busLevels().world ?? -200) / 20), h?.breakers.length ?? 0, V?.edge.gain.value ?? 0]); }
  await new Promise((q) => { rec.onstop = q; rec.stop(); }); A.busses.master.disconnect(D);
  const u = new Uint8Array(await new Blob(parts).arrayBuffer()); let b = ""; for (let i = 0; i < u.length; i += 8192) b += String.fromCharCode(...u.subarray(i, i + 8192));
  return { log, cpuUs: Math.round((1000 * cpu) / log.length), awake: A.awake().includes("sea"), through: A.seaV?.through.frequency.value ?? 0, webm: btoa(b) }; })()`;

test.skipIf(!E2E)(
  "the sea heard: its breakers where they fall, fainter from above, dull under the water, silent when the time is held",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const app = await App.boot({ width: 1280, height: 720, hash: "scene=game:artemis", tiles: true });
    const wrong: string[] = [];
    try {
      await app.js(`(() => { Object.assign(__bh.settings, { sound: true, soundVolume: 0.9, soundWorld: 1, music: false, traffic: false, autosave: false, weather: "fair", tide: "mean" });
        __bh.game.setDate("2026-07-10T15:30:00Z"); __bh.renderer.seaOverride = { wind: { hs: 0.4, tp: 3.5, to: 1.2 }, swell: { hs: 1.6, tp: 10, to: 1.2 }, source: "marine" }; return 1; })()`);
      // (a key: the page may sound)
      await app.press("KeyT");
      await app.press("KeyT");
      await app.waitFor('__sound.ctx?.state === "running"', 10_000);
      let geoid = 48;
      const put = async (lat: number, lon: number, h: number) => {
        for (let k = 0; k < 3; k++) {
          const hc =
            await app.js<number>(`(async () => { __bh.viewAt(${lat}, ${lon}, { altM: ${h + geoid}, heading: ${SEA}, pitch: -4, fov: 55 });
            for (let i = 0; i < 8; i++) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r)); } return __bh.renderer.seaSurf?.hc ?? NaN; })()`);
          if (!Number.isFinite(hc) || Math.abs(hc - h) < 0.3) break;
          geoid += h - hc;
        }
      };
      const drawn =
        "(() => { const n = __bh.renderer.nearSea; __bh.touch(); return n?.state === 'drawn' && n.share >= 1 && n.settled && n.stamp === __bh.renderer.earthTiles.stamp; })()";
      await put(43.0669, 6.1235, 160);
      await app.dataSettled("the Almanarre", { maxMs: 90_000 }).catch((e) => console.log(`(not settled: ${String(e).slice(0, 160)})`));
      await app.waitOptional(drawn, 60_000);
      const level: Record<string, number> = {};
      const shoreAt = (off: number) =>
        app.js<
          [number, number] | null
        >(`(() => { const c = __bh.renderer.nearSea?.coast; if (!c) return null; const A = c.anchor, R = Math.PI / 180, a = ${SEA} * R;
          const x0 = (6.1296 * R - A.lon) * A.east, z0 = -(43.0669 * R - A.lat) * A.north; let from = 900;
          while (from > -200 && c.toShore(x0 + Math.sin(a) * from, z0 - Math.cos(a) * from) > 0) from--;
          for (let s = 0; s < 500; s += 0.25) { const m = from + (${off} < 0 ? -s : s), x = x0 + Math.sin(a) * m, z = z0 - Math.cos(a) * m;
            if (${off} < 0 ? c.toShore(x, z) <= ${off} : c.toShore(x, z) >= ${off}) return [(A.lat - z / A.north) / R, (A.lon + x / A.east) / R]; } return null; })()`);
      for (const name of process.env.SOUND_VIEWS?.split(",") ?? Object.keys(VIEWS)) {
        const [off, h] = VIEWS[name]!;
        // (the shore moves as the relief comes in finer: found again until it stays)
        let was: [number, number] | null = null;
        for (let k = 0; k < 4; k++) {
          const p: [number, number] | null = await shoreAt(off);
          if (!p) throw new Error("no shore found");
          if (was && Math.hypot(p[0] - was[0], p[1] - was[1]) * 111_100 < 2) break;
          was = p;
          await put(p[0], p[1], h);
          await app.waitOptional(drawn, 40_000);
        }
        // (the waves bent on the shore as it is now: ten seconds of a processor, minutes on a Mac that others load)
        if (
          !(await app.waitOptional(
            "(__bh.touch(), __bh.renderer.nearSea?.sea?.water?.water?.swell?.crests()?.chart?.old === false)",
            120_000,
          ))
        )
          console.log(`(${name}: still the waves of an older shore)`);
        // (then which of them break is worked out anew, beside the page: a first one told, or none is and the view says so)
        await app.waitOptional("(__bh.touch(), (__bh.renderer.seaHeard()?.breakers.length ?? 0) > 0)", 60_000);
        const r = await app.js<{ log: number[][]; cpuUs: number; awake: boolean; through: number; webm: string }>(LISTEN);
        writeFileSync(`${OUT}/${name}.webm`, Buffer.from(r.webm, "base64"));
        writeFileSync(`${OUT}/${name}.json`, JSON.stringify(r.log.map((l) => l.map((x) => +x.toFixed(4)))));
        await app.shot(`${OUT}/${name}.png`);
        // (what is measured against what the breakers were told to give, by quarters of a second)
        const bins = new Map<number, [number, number, number]>();
        for (const [t, loud, rms] of r.log) {
          const b = bins.get(Math.floor(t! * 4)) ?? [0, 0, 0];
          bins.set(Math.floor(t! * 4), [b[0] + loud!, b[1] + rms! ** 2, b[2] + 1]);
        }
        const xy = [...bins.values()].map(([a, b, n]) => [a / n, Math.sqrt(b / n)] as const);
        const mean = (k: 0 | 1) => xy.reduce((s, v) => s + v[k], 0) / xy.length;
        const [mx, my] = [mean(0), mean(1)];
        const cov = xy.reduce((s, v) => s + (v[0] - mx) * (v[1] - my), 0),
          sd = (k: 0 | 1, m: number) => Math.sqrt(xy.reduce((s, v) => s + (v[k] - m) ** 2, 0));
        const follows = cov / Math.max(sd(0, mx) * sd(1, my), 1e-12);
        level[name] = my;
        const waves = Math.max(...r.log.map((l) => l[3]!));
        console.log(
          JSON.stringify({
            name,
            level: +my.toFixed(4),
            follows: +follows.toFixed(2),
            waves,
            sheet: +Math.max(...r.log.map((l) => l[4]!)).toFixed(4),
            images: r.log.length,
            cpuUs: r.cpuUs,
            through: Math.round(r.through),
            sea: await app.js(
              "(() => { const n = __bh.renderer.nearSea, h = __bh.renderer.seaHeard(); return { state: n?.state, share: n?.share, shore: h?.shore, up: h?.up, hs: h?.hs, edge: h?.edge }; })()",
            ),
          }),
        );
        const sheet = Math.max(...r.log.map((l) => l[4]!));
        if (name === "edge" && !(sheet > 0.01)) wrong.push(`the water's edge is silent (${sheet})`);
        if (!r.awake || !(my > 0.002)) wrong.push(`${name}: silent (${my})`);
        if (!waves) wrong.push(`${name}: no breaker told`);
        if ((name === "edge" || name === "breakers") && !(follows > 0.35))
          wrong.push(`${name}: what is heard does not follow the waves (${follows.toFixed(2)})`);
        if (name === "under" ? r.through > 600 : r.through < 10_000) wrong.push(`${name}: heard up to ${r.through} Hz`);
      }
      if (level.edge && level.above && !(level.edge > 1.15 * level.above))
        wrong.push(`no louder at the water's edge than ninety metres above (${level.edge}, ${level.above})`);
      // (the time held: the sea falls silent)
      await app.js("(__bh.settings.animate = false, 1)");
      await Bun.sleep(3500);
      const held = await app.js<number>(
        "(__bh.touch(), Math.max(...__sound.seaV.breakers.map((b) => b.roar.gain.value), __sound.seaV.surf.gain.value))",
      );
      if (held > 0.004) wrong.push(`the time held, still heard: ${held}`);
      console.log(JSON.stringify({ held }));
      expect(wrong).toEqual([]);
    } finally {
      app.close();
    }
  },
  600_000,
);
