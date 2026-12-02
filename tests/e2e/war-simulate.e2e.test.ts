import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// The mission simulated (docs/PLAN-GUERRE-AAA.md W11c — Sam: « les missions peuvent, en option, être suivies en spectateur, chaque avion étant
// en "pilote automatique war" ; dans l'éditeur de mission, on doit pouvoir "simuler la mission" »). Two small missions opened in the editor
// and simulated by its « Simuler » button (a real click): the war autopilot flies the F-35 on its own model toward each objective, its
// weapons used as a pilot uses them, the director cutting between the action and the craft; at ×4.
//   1. A strike: a tank 18 km ahead — a JDAM run at 3 000 m over the ground, the bomb at its fall's reach — then a zone to reach.
//   2. An interception: a drone 30 km ahead — pursuit, an AIM-120 in its zone (an AIM-9X closer).
//
// Done when: each mission won by the autopilot alone (no input), its shots counted, the spectator's cuts seen. Duration: about 4 min (kerr-mini).

describe.skipIf(!E2E)("missions simulated from the editor: the war autopilot, the spectator", () => {
  let app: App;
  const shots = process.env.E2E_SHOTS ?? "remote-results/shots/war-simulate";
  const shot = async (name: string) => {
    await Bun.$`mkdir -p ${shots}`;
    await app.snap(`${shots}/${name}.png`);
  };
  const E = `__bh.flight.missions.editor`;
  const START = { lat: 43.45, lon: 6.2, alt: 3500, hdg: 0, speed: 230 };
  const spec = (id: string, units: unknown[], objectives: unknown[], loadout: string) => ({
    v: 1,
    id,
    title: id,
    brief: "",
    start: { ...START, variant: "B", loadout },
    time: { localHour: 11 },
    weather: { preset: "fair", wind: 1 },
    units,
    objectives,
    triggers: [],
    limit: 900,
  });

  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 1000, lang: "fr", hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 120_000);
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", traffic: false, sound: false, f35EnemyMissiles: false }); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
  }, 240_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  /** a mission opened in the editor, « Simuler » clicked; won, its tally */
  const simulate = async (s: ReturnType<typeof spec>, name: string, cap: number) => {
    await app.js(`(() => { ${E}.open(); ${E}.load(${JSON.stringify(s)}); return 1; })()`);
    await app.waitFor(`!!document.querySelector('[data-testid="me-simulate"]')`, 5000);
    await app.click(`[data-testid="me-simulate"]`);
    await app.waitFor(`__bh.camera.warAuto?.on === true && __bh.camera.warAuto.spectate === true`, 40_000);
    await app.settled(60_000);
    let cuts = 0;
    let wasSpect = false;
    const t0 = performance.now();
    let shotTaken = false;
    let fired = 0;
    // (followed: its task said, the cuts counted; a shot of the action once a weapon is away)
    for (;;) {
      const st = await app.js<{ status: string; task: string; shots: number; spect: boolean; target: string }>(`(() => {
        const M = __bh.camera.mission, A = __bh.camera.warAuto;
        return { status: M ? M.run.status : (__bh.flight.missions.last()?.status ?? "none"), task: A?.task ?? "", shots: A?.shots ?? 0,
          spect: !!__bh.camera.spectating, target: String(__bh.settings.target) }; })()`);
      if (st.spect !== wasSpect) cuts++;
      wasSpect = st.spect;
      fired = Math.max(fired, st.shots);
      await app.progress(
        `${name}: ${st.status} · ${st.task}`,
        `tirs ${fired} · coupes ${cuts} · ${Math.round((performance.now() - t0) / 1000)} s`,
      );
      if (st.shots > 0 && !shotTaken) {
        shotTaken = true;
        await Bun.sleep(2500);
        await shot(`${name}-action`);
      }
      if (st.status !== "flying") break;
      if (performance.now() - t0 > cap) throw new Error(`${name}: not over in ${cap / 1000} s — ${st.task}, ${st.shots} shot(s)`);
      await Bun.sleep(1000);
    }
    const last = await app.js<{ status: string; why: string } | null>(
      `(() => { const L = __bh.flight.missions.last(); return L ? { status: L.status, why: L.why ?? "" } : null; })()`,
    );
    await shot(`${name}-debrief`);
    return { last, cuts, fired };
  };

  test("a strike: the tank destroyed by a JDAM run, then the zone reached", async () => {
    await app.scenario("Simulation · pilote automatique de guerre · frappe JDAM puis zone");
    app.steps(["l'éditeur : simuler", "la frappe", "le bilan"]);
    await app.step("l'éditeur : simuler");
    const s = spec(
      "sim-strike",
      [{ id: "tank", kind: "tank", name: "T-72", at: { lat: 43.61, lon: 6.2 } }],
      [
        { id: "kill", kind: "destroy", units: ["tank"], text: "Détruire le char" },
        { id: "out", kind: "reach", at: { lat: 43.75, lon: 6.35, radius: 4000 }, after: "kill", text: "Rejoindre la zone" },
      ],
      "ag",
    );
    const r = await simulate(s, "frappe", 240_000);
    console.log(`  strike: ${JSON.stringify(r)}`);
    expect(r.last?.status).toBe("won");
    expect(r.fired).toBeGreaterThan(0);
    expect(r.cuts).toBeGreaterThan(0);
    await app.stepDone(`gagnée — ${r.cuts} coupes`);
  }, 420_000);

  test("an interception: the drone shot down by missile", async () => {
    await app.step("la frappe");
    const s = spec(
      "sim-air",
      [{ id: "drone", kind: "drone", name: "DRONE", at: { lat: 43.72, lon: 6.22, alt: 4000 }, hdg: 180, speed: 60 }],
      [{ id: "kill", kind: "destroy", units: ["drone"], text: "Abattre le drone" }],
      "aa",
    );
    const r = await simulate(s, "interception", 180_000);
    console.log(`  interception: ${JSON.stringify(r)}`);
    expect(r.last?.status).toBe("won");
    await app.step("le bilan");
    await app.stepDone(`interception gagnée`);
  }, 300_000);
});
