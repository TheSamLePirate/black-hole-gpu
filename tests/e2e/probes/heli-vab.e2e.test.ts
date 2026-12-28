import { test } from "bun:test";
import { App, E2E, stopServer } from "../lib/app";
// probe — what the H145's autopilot sees on its way to the VAB's roof: its phase, its speed, what it asks, the tops ahead of it, a line a second.
// Duration: at most 10 min — a budget, never timed.
test.skipIf(!E2E)(
  "vab",
  async () => {
    const app = await App.boot({ width: 960, height: 540, hash: "scene=game:interstellar", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.js(`(Object.assign(__bh.settings, { traffic: false, wind: 0, damage: false }), 1)`);
    await app.js("__bh.heli.fly()");
    await app.waitFor("__bh.heli.state()?.onGround", 60_000);
    await app.js(`(__bh.heli.air({ lat: 28.58226, lon: -80.65413, h: 190, hdg: 30, speed: 0 }), 1)`);
    await app.settled(120_000);
    console.log(await app.js(`__bh.heli.go({ lat: 28.58626, lon: -80.65113, name: "VAB", land: true })`));
    for (let k = 0; k < 60; k++) {
      await Bun.sleep(1000);
      const s = await app.js<string>(`(() => { const R = __bh.camera.heliRun, F = R.flight, S = __bh.heli.state(), L = R.about.list;
      const n = (x) => Math.round(x * 10) / 10;
      return JSON.stringify({ go: S.go && [S.go.phase, n(S.go.dist)], h: n(S.h), agl: n(S.agl), v: n(S.ahead), c: n(S.climb), g: F.afcs.guide && [n(F.afcs.guide.east), n(F.afcs.guide.north), n(F.afcs.guide.climb)], v0: R.go && n(R.go.at.v), solids: L.length, tall: L.map((c) => n(c.box[5] + F.anchor.h)).sort((a, b) => b - a).slice(0, 4), lost: S.lost, on: S.on }); })()`);
      console.log(s);
      if (JSON.parse(s).on) break;
    }
    await app.js(`(__bh.settings.shipMount = "around", __bh.refresh(), 1)`);
    await Bun.sleep(1500);
    await app.js(`(Object.assign(__bh.camera.outside, { yaw: 40, pitch: 14, dist: 45 }), 1)`);
    await Bun.sleep(1500);
    await app.shot("remote-results/heli-vab.png");
    console.log(
      "cost",
      await app.js(`(() => { const F = __bh.camera.heliRun.flight, W = F.world.solids, p = F.state.p, a = F.anchor; const t = (n, f) => { const t0 = performance.now(); let k = 0; for (let i = 0; i < n; i++) k = f().length; return [(performance.now() - t0) / n, k]; };
      return JSON.stringify({ own: t(200, () => W(a, p, 9)), near: t(40, () => W(a, p, 150)), far: t(20, () => W(a, p, 720, p[2] - 50)) }); })()`),
    );
    app.close();
    stopServer();
  },
  400_000,
);
