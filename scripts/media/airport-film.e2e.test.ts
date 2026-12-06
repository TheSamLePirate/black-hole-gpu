import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director } from "../../tests/e2e/lib/director";

// The airport mode filmed as a viewer sees it (Sam, 2 Dec 2026: « analyse complètement le airport view […] améliore Airport view, AAA »):
// a busy airport at this hour (AIRPORT_FILM_CODE, else Heathrow), the mode started in Cinema, its real movements filmed by its own
// director for AIRPORT_FILM_S seconds (else 180) — the real-time raster image recorded as the page draws it (tests/e2e/lib/director.ts's
// screencast; the airport's own director chooses every shot, the test's never) —, a timeline kept every second (the shot, the subject,
// its phase and time to its event, the queue, the frame rate), then two frames with the mode's interface. The film and the timeline are
// the before/after record of the airport lots.
//
// Done when: the film is made and at least one movement was filmed; the timeline written. Duration: ~4–5 min (kerr-mini).

const CODE = process.env.AIRPORT_FILM_CODE ?? "EGLL";
const SECONDS = Number(process.env.AIRPORT_FILM_S ?? 180);
/** the weather filmed in (Sam, 2 Dec 2026: « il pleut en météo actuelle, règle le temps en manuel : clair »): a preset — "real" the
 *  airport's own, which the mode sets at its launch */
const WEATHER = process.env.AIRPORT_FILM_WEATHER ?? "fair";
const DIR = process.env.E2E_SHOTS ?? `remote-results/airport-film/${CODE}`;
mkdirSync(DIR, { recursive: true });

interface St {
  code: string;
  mode: string;
  shot: string;
  current: string | null;
  queue: { id: string; cs: string; eta: number; dep: boolean; phase?: string; type?: string }[];
}

describe.skipIf(!E2E)("the airport mode filmed — its director, in real time", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 900, tiles: true, hash: "scene=game:artemis" });
    await app.waitFor("__bh.camera.piloting", 120_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(`${CODE}: ${SECONDS} s of the Cinema director, filmed`, async () => {
    await app.scenario(`Aéroport · ${CODE} filmé par son réalisateur Cinéma, ${SECONDS} s en raster temps réel, temps ${WEATHER}`);
    app.steps(["le mode lancé", "un mouvement en file", "le film", "l'interface du mode"]);

    await app.step("le mode lancé");
    await app.js(`__bh.airport.start(${JSON.stringify(CODE)}, "cinema")`);
    await app.waitFor(`__bh.airport.state()?.code === ${JSON.stringify(CODE)}`, 90_000);
    // (the weather asked once the mode is on — its launch sets the real one —, the wind calm with it)
    if (WEATHER !== "real")
      await app.js(
        `(() => { Object.assign(__bh.settings, { weather: ${JSON.stringify(WEATHER)}, wind: 0 }); __bh.refresh(); return __bh.settings.weather; })()`,
      );
    await app.settled(90_000);
    await app.stepDone(CODE);

    await app.step("un mouvement en file");
    await app.waitFor(`(__bh.airport.state()?.queue.length ?? 0) > 0`, 120_000);
    const S0 = await app.js<St>(`__bh.airport.state()`);
    console.log(`  queue: ${S0.queue.map((q) => `${q.cs}${q.dep ? "↗" : "↘"}${Math.round(q.eta)}`).join(" ")}`);
    await app.stepDone(`${S0.queue.length} en file`);

    await app.step("le film");
    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.record();
    const line: Record<string, unknown>[] = [];
    const filmed = new Set<string>();
    const t0 = performance.now();
    for (let k = 0; (performance.now() - t0) / 1000 < SECONDS; k++) {
      const S = await app.js<St & { fps?: string | null }>(
        `(() => { const s = __bh.airport.state(); return s && { ...s, fps: document.querySelector(".fps, #fps")?.textContent?.trim().slice(0, 24) ?? null }; })()`,
      );
      const q = S?.queue.find((x) => x.id === S.current);
      if (S?.current) filmed.add(S.current);
      line.push({
        t: Math.round((performance.now() - t0) / 100) / 10,
        shot: S?.shot,
        cur: q?.cs ?? S?.current,
        eta: q ? Math.round(q.eta) : null,
        dep: q?.dep,
        n: S?.queue.length,
        fps: S?.fps,
      });
      if (k % 15 === 0)
        console.log(
          `  ${Math.round((performance.now() - t0) / 1000)} s: ${q ? `${q.cs}${q.dep ? "↗" : "↘"} ${Math.round(q.eta)} s` : "—"} · ${S?.shot}`,
        );
      await Bun.sleep(1000);
    }
    const film = await D.stop();
    writeFileSync(`${DIR}/timeline.json`, `${JSON.stringify(line)}\n`);
    console.log(`  film: ${film}; filmed ${filmed.size} subjects; shots ${[...new Set(line.map((l) => l.shot))].join(", ")}`);
    expect(filmed.size).toBeGreaterThan(0);
    await app.stepDone(`${filmed.size} vols filmés`);

    await app.step("l'interface du mode");
    await app.settled(30_000);
    await app.shot(`${DIR}/ui-1.png`);
    await app.shot(`${DIR}/ui-2.png`);
    await app.stepDone("deux captures");
  }, 900_000);
});
