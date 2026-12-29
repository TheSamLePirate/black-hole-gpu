import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { ourGroundPose } from "../../../src/game/place";
import { setGroundRelief } from "../../../src/system/our-surface";
import { App, E2E, stopServer } from "../lib/app";
import { type Peer, simPeer } from "../lib/peer";

// The picture after the cut from our Ranger, 400 km up over the night, to a player's A320 on the ground by day, its sea in view
// (29 Dec 2026, « l'image reste noire »): the sea mirrored the probe's sky at the exposure of before the cut — 2^15 too bright —, the
// light meter shut 6 to 12 stops and opened again over ten seconds. The exposure read at every frame, three cuts; `FG_NOTE` names the run.
// Duration: ~2 min.
const OUT = `remote-results/follow-ground${process.env.FG_NOTE ? `-${process.env.FG_NOTE}` : ""}`;
const FIELD = { lat: 43.4393, lon: 5.2145, h: 70 };
/** a frame this far under the exposure found at last is a dark one [EV] */
const DARK_EV = 2;
interface Row {
  t: number;
  ev: number;
  target: number;
  pend: number;
  coarse: boolean;
}

describe.skipIf(!E2E)("the cut from the orbit to a player on the ground", () => {
  let b: App, ana: Peer;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    b = await App.boot({ width: 1440, height: 810, tiles: true, hash: "scene=game:interstellar" });
    b.steps(["sur place, avant", "coupe 1", "coupe 2", "coupe 3"]);
    await b.waitFor("__bh.camera.piloting", 60_000);
    await b.js(`(() => { Object.assign(__bh.settings, { traffic: false, wind: 0, subtitles: false }); __bh.net.setName("Ben");
      __bh.game.setDate("2026-06-21T09:00:00Z"); __bh.refresh(); return 1; })()`);
    setGroundRelief("earth", () => FIELD.h);
    const g = ourGroundPose("earth", FIELD.lat, FIELD.lon, 0);
    const at = { ...g, landed: g.landed };
    ana = await simPeer({ app: b, name: "Ana", vessel: "a320", at, place: (run) => void (run.s.wind = 0) });
    await b.js(
      `(() => { __bh.net.join("${ana.code}"); __bh.game.orbit("earth", { altKm: 400, inc: 51.6, raan: 40, nu: 180 }); return 1; })()`,
    );
    await b.waitFor(`!!__bh.net.session?.ships.find((x) => x.slot === ${ana.slot})`, 30_000);
  }, 200_000);
  afterAll(() => {
    ana?.close();
    setGroundRelief("earth", null);
    b?.close();
    stopServer();
  });

  test("three cuts: the exposure never far under the one it settles at", async () => {
    await b.step("sur place, avant");
    // (his ground in the caches first: its sea drawn from the cut's first frames, as for a player who comes back)
    await b.js(`__bh.net.follow(${ana.slot})`);
    await b.waitFor("__bh.camera.followsOther && __bh.renderer.departureReady() === true", 40_000);
    await Bun.sleep(12_000);
    const dark: number[] = [];
    for (const n of [1, 2, 3]) {
      await b.step(`coupe ${n}`);
      await b.js("__bh.net.takeBack()");
      await b.waitFor(`!__bh.camera.followsOther && __bh.fleet.active === "ranger"`, 10_000);
      await Bun.sleep(5000);
      // (from behind him, the sea along the horizon: a cold start's wait had left the cockpit's view, the sea hardly in it)
      await b.js(`(() => { const R = __bh.renderer, t0 = performance.now(); window.__cut = []; __bh.settings.shipMount = "chase"; __bh.refresh();
        const f = () => { const t = performance.now() - t0;
          __cut.push({ t: Math.round(t), ev: +R.autoExposureEV.toFixed(2), target: +(R.autoExposureEV + R.exposureGap).toFixed(2),
            pend: R.earthTiles.pending, coarse: R.departureReady() === true });
          if (t < 14_000) requestAnimationFrame(f); };
        __bh.net.follow(${ana.slot}); requestAnimationFrame(f); return 1; })()`);
      for (const ms of [600, 1500, 3000, 6000, 12_000]) {
        await b.waitFor(`(__cut.at(-1)?.t ?? 0) >= ${ms}`, 20_000);
        await b.snap(`${OUT}/${n}-${ms}.png`);
      }
      await b.waitFor("__cut.at(-1).t >= 14_000", 20_000);
      expect(await b.js<string>("__bh.settings.shipMount")).toBe("chase");
      const rows = await b.js<Row[]>("__cut");
      const end = rows.at(-1)!.ev;
      // (from the first reading of the new place on: the night's exposure before it, a frame or two)
      const from = rows.findIndex((r) => r.ev < end + 3);
      const bad = rows.slice(Math.max(from, 0)).filter((r) => r.ev < end - DARK_EV);
      const low = Math.min(...rows.map((r) => r.ev));
      const lowT = Math.min(...rows.map((r) => r.target));
      const ms = bad.length ? bad.at(-1)!.t - bad[0]!.t : 0;
      dark.push(ms);
      const coarse = rows.find((r) => r.coarse && r.t > 100)?.t;
      console.log(
        `  CUT ${n}: end ${end} EV, lowest ${low} (asked ${lowT}), dark ${ms} ms, coarse relief in at ${coarse} ms, ${rows.length} frames`,
      );
      console.log(`  ROWS ${n} ${JSON.stringify(rows.filter((_, i) => i < 40 || i % 12 === 0).map((r) => [r.t, r.ev, r.target, r.pend]))}`);
    }
    expect(Math.max(...dark)).toBeLessThan(300);
  }, 160_000);
});
