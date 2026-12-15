import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// contract — the environment classifier in the real page (PLAN-REGLAGES-MACHINES D1 = RM1, 15 Dec 2026): a descent from orbit to a
// city — the Earth from orbit, 11 km over Toulon, 500 m over Toulon — and the desert of Edwards, each place held until the classifier
// has had its dwell (1.5 s) and its signals (the far buildings resident, the sea drawn): `__bh.env()` reads E-ORB, E-HAUT, E-VILLE,
// then E-RELIEF. A shot at each place.
// What it learns: passing, the game tells where it is from its own signals, steady (one change a place); failing, which place was
// misread and from what signals (logged), or the city's threshold against a real count of buildings.
// Duration: ~1–2 min here, headless (the tiles from the lab's disk; Toulon's buildings are the IGN's — one IGN e2e at a time).

const OUT = "remote-results/environment";

interface Env {
  id: string | null;
  since: number;
  next: string | null;
  changes: number;
  signals: Record<string, unknown> | null;
}

const PLACES: { id: string; set: string; want: string }[] = [
  { id: "orbit", set: `__bh.preset("Earth: the Himalaya from orbit");`, want: "E-ORB" },
  { id: "high", set: `__bh.game.hoverOver("earth", 43.1, 5.93, 11);`, want: "E-HAUT" },
  { id: "city", set: `__bh.game.hoverOver("earth", 43.125, 5.93, 0.5);`, want: "E-VILLE" },
  { id: "desert", set: `__bh.game.hoverOver("earth", 34.905, -117.884, 0.6);`, want: "E-RELIEF" },
];

describe.skipIf(!E2E)("D1: the environment the game reads itself in, from orbit to a city", () => {
  let app: App;
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis" });
    await app.waitFor("__bh.camera.piloting", 60_000);
    // (noon at Toulon: no night — the city's own class, not E-NUIT)
    await app.js(`(__bh.game.setDate("2026-06-21T10:00:00Z"), true)`);
  }, 120_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test("orbit → high → city → desert: one environment each, read steady", async () => {
    const seen: { place: string; env: Env }[] = [];
    for (const p of PLACES) {
      await app.js(`(() => { ${p.set} return 1; })()`);
      // (the place's signals in — the buildings stream round the eye — and the dwell; read until it holds the one wanted, 45 s at most)
      const got = await app.waitOptional(`__bh.env().id === ${JSON.stringify(p.want)} && __bh.env().next === __bh.env().id`, 45_000);
      await Bun.sleep(500);
      const env = await app.js<Env>("__bh.env()");
      await app.shot(`${OUT}/${p.id}.png`);
      seen.push({ place: p.id, env });
      console.log(
        `  ${p.id}: ${env.id} (wanted ${p.want}${got === null ? ", NOT reached at 45 s" : ""}) · changes ${env.changes} · signals ${JSON.stringify(env.signals)}`,
      );
    }
    writeFileSync(`${OUT}/environment.json`, JSON.stringify(seen, null, 1));
    expect(seen.map((s) => s.env.id)).toEqual(PLACES.map((p) => p.want));
    expect(app.cdp.errors).toEqual([]);
  }, 300_000);
});
