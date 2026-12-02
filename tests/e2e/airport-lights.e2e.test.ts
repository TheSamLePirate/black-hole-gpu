import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// The airliners' lights seen from every side (Sam, 2 Dec 2026: « la lumière rouge des avions est sur le flanc gauche de la carlingue, pas
// en bout de l'aile gauche… make it perfect pour tous les avions, sur toutes les vues »): a busy airport (AIRPORT_LIGHTS_CODE, else
// Atlanta — well heard by adsb.lol; Dubai gave no movement in two minutes) made night by the game's date (the sky's only: the traffic
// keeps the wall clock — controller/traffic.ts trafficStep), clear weather, the airport view's close shots in turn — wing, chase, drone, head-on, tower,
// main gear —, each held until the subject is drawn, a frame kept with the subject's type and mesh. The lights' places on the meshes are
// proven by tests/traffic-lights-mesh.test.ts; this film shows them as drawn: red at the left wingtip, green at the right, white at the
// tail, the red beacons flashing on the crown and belly.
//
// Done when: each shot gives a frame with its subject drawn. Duration: ~3 min (kerr-mini).

const CODE = process.env.AIRPORT_LIGHTS_CODE ?? "KATL";
/** the sky's date: dusk at the airport (17:50 in Atlanta, 20 min after sunset) — the aircraft still seen, its lights lit; a full night
 *  (04:00 UTC) shows the lights but not the airframe they sit on */
const NIGHT = process.env.AIRPORT_LIGHTS_DATE ?? "2026-12-01T22:50:00Z";
const DIR = process.env.E2E_SHOTS ?? `remote-results/airport-lights/${CODE}`;
mkdirSync(DIR, { recursive: true });
const SHOTS = ["wing", "chase", "drone", "headon", "tower", "wheels", "wing", "drone"] as const;

describe.skipIf(!E2E)("the airliners' lights from every side, at night", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 900, tiles: true, hash: "scene=game:artemis" });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(`${CODE} at night: the close shots in turn`, async () => {
    await app.scenario(`Feux des avions de ligne · ${CODE} de nuit (${NIGHT}) · ${SHOTS.length} plans proches`);
    app.steps(["le mode lancé", "un vol en file", "les plans"]);
    await app.step("le mode lancé");
    await app.js(`(localStorage.removeItem("bh.airport.layers"), true)`);
    await app.js(`__bh.airport.start(${JSON.stringify(CODE)}, "cinema")`);
    await app.waitFor(`__bh.airport.state()?.code === ${JSON.stringify(CODE)}`, 60_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { weather: "fair", wind: 0 }); __bh.game.setDate(${JSON.stringify(NIGHT)}); __bh.refresh(); return true; })()`,
    );
    await app.settled(90_000);
    await app.stepDone(CODE);

    await app.step("un vol en file");
    // (one near its event — on short final, or rolling —, followed from the board: the close shots on a near airframe, not one 19 km out)
    const near = `__bh.airport.state()?.queue.find((x) => Math.abs(x.eta) < 70)?.id ?? null`;
    await app.waitFor(`${near} !== null`, 60_000);
    const id = await app.js<string>(near);
    // (its row on its own tab: a departure's under « Departures »)
    const dep = await app.js<boolean>(`!!__bh.airport.state().queue.find((x) => x.id === ${JSON.stringify(id)})?.dep`);
    await app.click(`[data-testid=airport-ui-tab-${dep ? "dep" : "arr"}]`);
    await app.click(`[data-testid="airport-ui-row-${id}"]`);
    await app.waitFor(`__bh.airport.state()?.current === ${JSON.stringify(id)}`, 5_000);
    await app.stepDone(`${id} suivi`);

    await app.step("les plans");
    const rows: unknown[] = [];
    for (const [i, shot] of SHOTS.entries()) {
      await app.js(`(__bh.airport.mode(${JSON.stringify(shot)}), true)`);
      await app.waitFor(`__bh.airport.state()?.shot === ${JSON.stringify(shot)}`, 5_000);
      await app.settled(20_000);
      await Bun.sleep(1500); // (the shot's ease settled — its aim converges in about a second)
      const s = await app.js<{ cur: string | null; cs: string; type: string; mesh: string | null; sun: number }>(
        `(() => { const s = __bh.airport.state(); const c = __bh.camera.trafficNow().find((x) => x.id === s.current); return { cur: s.current, cs: c?.cs ?? "", type: c?.type ?? "", mesh: c?.mesh ?? null, sun: __bh.sunElevation?.() ?? null }; })()`,
      );
      // (the probe: the lamps sent to the GPU against the mesh instance sent with them — each wingtip of the drawn mesh from its place and
      // axes, the red and green lamps' distances to them [m]; a lamp on its tip reads ~0, one on the other tip reads the span)
      const probe = await app.js<unknown>(`(() => {
        const NAV = { a320t: [16.83, 0.87, -4.14], crj900: [11.25, -0.27, -2.9], b738: [17.03, 1.06, -3.62], b772: [30.35, 1.56, -15.2], b77w: [31.15, 1.6, -15.4], b744: [32, 1.3, -16.7], a320: [16.6504, 2.965012, -1.89364] };
        const r = __bh.renderer;
        const lamps = r.trafficLamps.map((l) => ({ at: l.at, kind: l.colour[0] > 2 * l.colour[1] && l.colour[0] > 2 * l.colour[2] ? (l.size === 1 ? "red" : "beacon") : l.colour[1] > 2 * l.colour[0] ? "green" : "white" }));
        const out = [];
        for (const o of r.combatOthers) {
          const nav = NAV[o.id]; if (!nav) continue;
          const tip = (sx) => [0, 1, 2].map((k) => o.rel[k] + o.axes[0][k] * sx * nav[0] + o.axes[1][k] * nav[1] + o.axes[2][k] * nav[2]);
          const L = tip(1), R = tip(-1);
          const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
          const near = (kind, p) => Math.min(...lamps.filter((l) => l.kind === kind).map((l) => d(l.at, p)));
          if (Math.hypot(...o.rel) > 3000) continue;
          out.push({ mesh: o.id, dist: Math.round(Math.hypot(...o.rel)), redToLeft: +near("red", L).toFixed(2), redToRight: +near("red", R).toFixed(2), greenToRight: +near("green", R).toFixed(2), greenToLeft: +near("green", L).toFixed(2) });
        }
        return { ship: !!__bh.settings.ship, others: out.slice(0, 4) };
      })()`);
      console.log(`  probe ${shot}: ${JSON.stringify(probe)}`);
      const file = `${DIR}/${String(i).padStart(2, "0")}-${shot}.png`;
      await app.shot(file);
      rows.push({ shot, ...s, file, probe });
      console.log(`  ${shot}: ${s.cs || s.cur} ${s.type} (${s.mesh})`);
    }
    writeFileSync(`${DIR}/shots.json`, `${JSON.stringify(rows, null, 1)}\n`);
    expect(rows.length).toBe(SHOTS.length);
    await app.stepDone(`${rows.length} plans`);
  }, 900_000);
});
