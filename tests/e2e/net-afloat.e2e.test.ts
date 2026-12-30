// journey — a craft afloat seen by another player (docs/PLAN-CE-QUI-FLOTTE.md F3), two pages in a room: off the Almanarre Ana's A320 floats, Ben's
// Ranger near it. For 8 s, at each image, where Ben is shown her craft against the wave drawn on his own page; then her hull broken: he sees it go down.
// What a pass teaches: what is sent is the craft on its water, moving with it, near the water he sees, and its sinking. What it does not: that the two pages
// draw the same wave at the same instant — they do not (each has its own clock and origin, docs/PROBLEMES-A-REGLER.md, 30 Dec 2026): the figure is printed.
// A failure: another player's craft well over or under its water, or whole and afloat for him while it sinks for its pilot. Duration: ~2 min. NET_SHOTS: images.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../../src/system/ellipsoid";
import { App, E2E, stopServer } from "./lib/app";

afterAll(stopServer);
const OUT = process.env.NET_SHOTS ?? "remote-results/net-afloat";
const AT = { lat: 43.0669, lon: 6.1253 };
const R = Math.PI / 180;
/** the same sea on both: the room shares the hour, each page has its own forecast */
const SETUP = `Object.assign(__bh.settings, { traffic: false, autosave: false, sound: false, weather: "fair", wind: 0, tide: "mean", dynamicResolution: false, animate: true });
  __bh.renderer.seaOverride = { wind: { hs: 0.4, tp: 3.5, to: 1.2 }, swell: { hs: 1.4, tp: 9, to: 1.2 }, source: "marine" };`;
const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;

test.skipIf(!E2E)(
  "another player's craft rides the wave I see, then sinks",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const a = await App.boot({ width: 1280, height: 720, hash: "scene=game:artemis", tiles: true });
    let b: App | undefined;
    try {
      await a.waitFor("__bh.camera.piloting", 120_000);
      await a.js(
        `(() => { ${SETUP} __bh.game.setDate("2026-07-10T15:30:00Z"); __bh.net.setName("Ana"); __bh.settings.vessel = "a320"; return 1; })()`,
      );
      await a.waitFor(`__bh.fleet.active === "a320"`, 60_000);
      await a.js(`__bh.net.create("Afloat")`);
      await a.waitFor(`!!__bh.net.net?.room`, 20_000);
      const code = await a.js<string>(`__bh.net.net.room.code`),
        sa = await a.js<number>(`__bh.net.net.room.slot`);
      b = await App.boot({ width: 1280, height: 720, hash: `scene=game:artemis&join=${code}`, tiles: true });
      await b.waitFor(`__bh.net?.net?.room?.code === "${code}" && __bh.camera.piloting`, 120_000);
      await b.js(`(() => { ${SETUP} __bh.net.setName("Ben"); __bh.settings.vessel = "ranger"; return 1; })()`);
      await b.waitFor(`__bh.fleet.active === "ranger"`, 60_000);
      await b.waitFor(`__bh.net.net.clock.synced && !__bh.net.session.teleport(-1).includes("clock")`, 30_000);
      await a.js(`(__bh.game.land("earth", ${AT.lat}, ${AT.lon}), __bh.settings.shipMount = "chase", __bh.refresh(), 1)`);
      await b.js(`(__bh.game.land("earth", ${AT.lat - 60 / 111_132}, ${AT.lon}), __bh.settings.shipMount = "chase", __bh.refresh(), 1)`);
      for (const p of [a, b]) {
        await p.dataSettled("net-afloat", { maxMs: 25_000 }).catch((e) => console.log(`(not settled: ${String(e).slice(0, 120)})`));
        await p.waitFor(`(__bh.touch(), !!__bh.camera.ourLanded?.sea)`, 30_000);
      }
      // (two pages share the GPU: his sea drawn is enough, its bed may still sharpen)
      const his = () =>
        b!.js<string>(
          `(__bh.touch(), [__bh.renderer.nearSea?.state, __bh.renderer.nearSea?.settled, "compiles " + __bh.renderer.compilesPending, __bh.renderer.fps?.toFixed?.(0), __bh.camera.geoNow()?.lat.toFixed(4)].join(" · "))`,
        );
      let state = "";
      for (const from = Date.now(); !state.startsWith("drawn") && Date.now() - from < 120_000; await Bun.sleep(1000)) {
        const s = await his();
        if (s !== state) console.log(`  Ben's sea: ${s}`);
        state = s;
      }
      expect(state).toStartWith("drawn");
      const where = async () => {
        const p = await b!.js<number[]>(`__bh.net.net.remotes.shown(${sa}, __bh.net.session.d.sceneTime())?.p ?? null`);
        const { lat, lon, h } = cartToGeodetic(WGS84_A, WGS84_F, p as [number, number, number]);
        return { lat, lon, h: h - (await b!.js<number>(`__bh.sys.geoid(${lat / R}, ${lon / R})`)) };
      };
      const at = await where();
      console.log(`  Ana for Ben: ${(at.lat / R).toFixed(5)} ${(at.lon / R).toFixed(5)}, ${at.h.toFixed(2)} m over the mean sea`);
      expect(Math.abs(at.lat / R - AT.lat)).toBeLessThan(0.001);
      // (each image: her place as shown, his own wave under it; the height read here, on the ellipsoid)
      const N = await b.js<number>(`__bh.sys.geoid(${at.lat / R}, ${at.lon / R})`);
      const seen = await b.js<[number[], number][]>(`(async () => { const out = [];
        for (const t = performance.now(); performance.now() - t < 8000; ) { __bh.touch(); await new Promise((r) => requestAnimationFrame(r));
          const s = __bh.net.net.remotes.shown(${sa}, __bh.net.session.d.sceneTime()), w = __bh.renderer.nearSea.waveAt(${at.lat}, ${at.lon}); if (s && w !== null) out.push([[...s.p], w]); }
        return out; })()`);
      const pairs = seen.map(([p, w]) => [cartToGeodetic(WGS84_A, WGS84_F, p as [number, number, number]).h - N, w] as const);
      const over = pairs.map(([h, w]) => h - w),
        mid = median(over),
        off = median(over.map((x) => Math.abs(x - mid))),
        span = (i: 0 | 1) => Math.max(...pairs.map((q) => q[i])) - Math.min(...pairs.map((q) => q[i]));
      // (the witness: the same heights against the wave of another moment, two seconds later)
      const k = Math.round((pairs.length * 2) / 8),
        late = pairs.slice(0, -k).map(([h], i) => h - pairs[i + k]![1]),
        offLate = median(late.map((x) => Math.abs(x - median(late))));
      console.log(
        `  ${pairs.length} images: wave ${span(1).toFixed(2)} m, her craft ${span(0).toFixed(2)} m, off by ${off.toFixed(3)} m (two seconds late: ${offLate.toFixed(3)} m)`,
      );
      // (from 70 m south of her, looking at her)
      const why = await b.js(
        `__bh.viewAt(${at.lat / R - 70 / 111_132}, ${at.lon / R}, { altM: ${N + 9}, heading: 0, pitch: -5, fov: 50 }) ?? null`,
      );
      if (why) throw new Error(`viewAt: ${why}`);
      await b.waitFor(`(__bh.touch(), __bh.renderer.nearSea?.state === "drawn")`, 60_000);
      await Bun.sleep(2000);
      await b.shot(`${OUT}/ben-sees.png`);
      await a.shot(`${OUT}/ana.png`);
      expect(pairs.length).toBeGreaterThan(40);
      expect(span(1)).toBeGreaterThan(0.1);
      expect(span(0)).toBeGreaterThan(0.1);
      expect(off).toBeLessThan(0.4);
      // her hull broken (injected): it goes down, for him too
      await a.js(`(() => { const S = __bh.camera.ourLanded.sea; S.put = false; S.broken = true; return 1; })()`);
      let low = await where();
      for (const from = Date.now(); low.h > at.h - 4 && Date.now() - from < 60_000; low = await where()) await Bun.sleep(500);
      const hers = await a.js<{ down: number; lost: string | null }>(
        `(() => { const c = __bh.camera; return { down: c.ourLanded?.sea?.A.down ?? -1, lost: c.airFlight.failure ?? null }; })()`,
      );
      console.log(`  gone down ${(at.h - low.h).toFixed(1)} m for Ben; for Ana ${JSON.stringify(hers)}`);
      await b.shot(`${OUT}/ben-sinks.png`);
      expect(at.h - low.h).toBeGreaterThan(2.5);
      expect([...a.cdp.errors, ...b.cdp.errors]).toEqual([]);
    } finally {
      b?.close();
      a.close();
    }
  },
  600_000,
);
