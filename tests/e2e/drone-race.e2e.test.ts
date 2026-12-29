import { afterAll, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";

// journey — A drone race in the real page (PLAN-DRONE-SIM-AAA DS10), the plan's §10 « trois tours de course avec fantôme »:
//   - the Challenges panel's « Drone races » (__bh.flight.challenges, the menu's « Défis et courses »): the Le Bourget strip's card,
//     its « Demonstration » clicked by a real mouse — the drone taken from the F-35's seat, set down behind the start gate;
//   - the demonstration flies the course through the drone's radio (the sticks, the Angle and arm switches — drone/racepilot.ts):
//     the clock starts at the start gate's line, the six gates in order, three laps timed to the hundredth; the gates drawn (the next
//     one lit), shot in the FPV view; the OSD's timing (« LAP 2/3  12.34 ») read;
//   - from the second lap, the ghost (the first lap's tape) flown with it: its place sampled against the drone's all the lap — the
//     same pilot on the same line —, shot in the chase view;
//   - started again (⇧X), the demonstration let go by ⌫; the race left by the panel's button;
//   - the Champ-de-Mars course: one lap of the demonstration on the real Paris ground and scenery — no gate missed, nothing struck.
// Steps: 1 boot · 2 the panel · 3 the first lap · 4 laps 2 and 3, the ghost · 5 ⇧X, ⌫, left · 6 the Champ-de-Mars.
// Shots and the laps in remote-results/drone-race/. Duration: ~6 min on this Mac (Le Bourget and Paris from the e2e cache). Done
// when: the steps' checks said and none failed.
afterAll(stopServer);

const OUT = "remote-results/drone-race";

interface Race {
  course: string;
  status: "wait" | "run" | "done";
  lap: number;
  laps: number;
  clock: number;
  best: number | null;
  gate: number;
  gates: number;
  demo: boolean;
  ready: boolean;
  ghost: [number, number, number] | null;
  lapTimes: number[];
}
interface St {
  armed: boolean;
  onGround: boolean;
  agl: number | null;
  lat: number;
  lon: number;
  h: number;
  hits: { count: number };
  race: Race | null;
}

test.skipIf(!E2E)(
  "a drone race: the panel, the demonstration's three laps timed to the hundredth with the ghost, ⇧X and ⌫, the Champ-de-Mars",
  async () => {
    mkdirSync(OUT, { recursive: true });
    const problems: string[] = [];
    const check = (ok: boolean, what: string) => {
      console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`);
      if (!ok) problems.push(what);
      return ok;
    };
    const app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    app.steps([
      "1 · démarrage",
      "2 · l'écran des courses",
      "3 · premier tour",
      "4 · tours 2 et 3, le fantôme",
      "5 · ⇧X, ⌫, quitter",
      "6 · le Champ-de-Mars",
    ]);
    const state = () => app.js<St>("(__bh.touch(), __bh.drone.state())");
    const seconds = (s: number) => app.js(`new Promise((ok) => setTimeout(() => ok(true), ${Math.round(s * 1000)}))`);
    const mount = async (m: string) => {
      await app.js(`(() => { __bh.settings.shipMount = "${m}"; __bh.refresh(); __bh.touch(); return 1; })()`);
      // (the views' blend: E2E-VOLS §7)
      await seconds(1.5);
    };
    const osdRace = () =>
      app.js<{ shown: boolean; text: string }>(`(() => {
        const e = document.querySelector("[data-testid=drone-osd-race]");
        return { shown: !!e && !e.hidden && getComputedStyle(e).display !== "none", text: e?.textContent ?? "" };
      })()`);
    const voice = () => app.js<string[]>("(__bh.voice?.asked ?? []).map((x) => String(x.text ?? x))");
    const laps: Record<string, number[]> = {};

    try {
      // ---------------------------------------------------------------- 1
      await app.step("1 · démarrage");
      await app.js(`(() => { Object.assign(__bh.settings, { earthPipeline: "raster", dof: false, motionBlur: 0, wind: 0,
        weather: "fair", damage: false, dronePreset: "fpv5-freestyle" });
      __bh.game.setDate("2026-06-21T10:00:00Z"); __bh.settings.animate = true; __bh.settings.vessel = "f35"; __bh.touch(); return 1; })()`);
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "f35")`, 20_000);
      await app.js(`(() => { __bh.game.lineUp("Paris – Le Bourget"); __bh.touch(); return 1; })()`);
      await app.dataSettled("Le Bourget's ground", { maxMs: 90_000 });
      await app.stepDone("F-35 aligné au Bourget", problems.length === 0);

      // ---------------------------------------------------------------- 2
      await app.step("2 · l'écran des courses");
      await app.js("(__bh.flight.challenges.open(), true)");
      await app.waitFor(`!!document.querySelector('[data-testid="chp-race-bourget"]')`, 5_000);
      const cards = await app.js<string[]>(
        `[...document.querySelectorAll('[data-testid^="chp-race-"].chp-card')].map((e) => e.dataset.testid)`,
      );
      check(cards.includes("chp-race-bourget") && cards.includes("chp-race-champ-de-mars"), `the drone races' cards: ${cards.join(", ")}`);
      await app.shot(`${OUT}/ecran-courses.png`);
      await app.click('[data-testid="chp-race-demo-bourget"]');
      await app.waitFor(`(__bh.touch(), __bh.fleet.active === "drone" && !!__bh.drone.state()?.race)`, 10_000);
      const s2 = await state();
      check(!!s2.race && s2.race.course === "bourget" && s2.race.status === "wait", `the race begun: ${JSON.stringify(s2.race?.status)}`);
      check(!!s2.race?.demo, "the demonstration flying it");
      check(!s2.armed && s2.onGround, "the drone set down behind the start gate, disarmed");
      const closed = await app.js<boolean>(`!document.querySelector('[data-testid="challenge-panel"]')`);
      check(closed, "the panel closed");
      await app.waitFor(`(__bh.touch(), __bh.drone.state().race.ready)`, 30_000);
      await mount("cockpit");
      await app.shot(`${OUT}/depart-fpv.png`);
      await app.stepDone("course du Bourget lancée par la démonstration", problems.length === 0);

      // ---------------------------------------------------------------- 3
      await app.step("3 · premier tour");
      const started = await app.waitOptional(`(__bh.touch(), __bh.drone.state().race.status === "run")`, 30_000);
      check(started !== null, "through the start gate: the clock runs");
      // (the second gate ahead: the FPV view with the next gate lit)
      await app.waitOptional(`(__bh.touch(), __bh.drone.state().race.gate === 2)`, 25_000);
      const o3 = await osdRace();
      check(o3.shown && /LAP|TOUR/.test(o3.text) && /\d+\.\d\d/.test(o3.text), `the OSD's timing: « ${o3.text} »`);
      await app.shot(`${OUT}/tour1-fpv-portes.png`);
      const lap1 = await app.waitOptional(`(__bh.touch(), __bh.drone.state().race.lapTimes.length >= 1)`, 80_000);
      check(lap1 !== null, "the first lap flown");
      const s3 = await state();
      check(s3.race!.lapTimes[0]! > 20 && s3.race!.lapTimes[0]! < 70, `lap 1: ${s3.race!.lapTimes[0]!.toFixed(2)} s`);
      await app.stepDone(`tour 1 en ${s3.race!.lapTimes[0]!.toFixed(2)} s`, problems.length === 0);

      // ---------------------------------------------------------------- 4
      await app.step("4 · tours 2 et 3, le fantôme");
      await mount("chase");
      // (the ghost's place against the drone's, all the second lap: sampled in the page every 100 ms)
      await app.js(`(() => {
        const R = (window.__gh = { n: 0, max: 0, sum: 0 });
        clearInterval(window.__ghT);
        window.__ghT = setInterval(() => { const s = __bh.drone.state(); const r = s?.race;
          if (!r || r.status !== "run" || !r.ghost || r.clock < 0.5 || r.lapTimes.length !== 1) return;
          const g = r.ghost, D = Math.PI / 180, a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f);
          const la = s.lat * D, lo = s.lon * D, N = a / Math.sqrt(1 - e2 * Math.sin(la) ** 2);
          const p = [(N + s.h) * Math.cos(la) * Math.cos(lo), (N + s.h) * Math.cos(la) * Math.sin(lo), (N * (1 - e2) + s.h) * Math.sin(la)];
          const d = Math.hypot(g[0] - p[0], g[1] - p[1], g[2] - p[2]);
          R.n++; R.sum += d; R.max = Math.max(R.max, d); }, 100);
        return 1; })()`);
      await seconds(9);
      await app.shot(`${OUT}/tour2-fantome-poursuite.png`);
      const lap2 = await app.waitOptional(`(__bh.touch(), __bh.drone.state().race.lapTimes.length >= 2)`, 80_000);
      check(lap2 !== null, "the second lap flown");
      const gh = await app.js<{ n: number; max: number; sum: number }>("(clearInterval(window.__ghT), window.__gh)");
      check(gh.n > 150, `the ghost sampled ${gh.n} times through lap 2`);
      check(
        gh.max < 4,
        `the ghost on the drone's line: ${(gh.sum / Math.max(gh.n, 1)).toFixed(2)} m on average, ${gh.max.toFixed(2)} m at most`,
      );
      const done = await app.waitOptional(`(__bh.touch(), __bh.drone.state().race.status === "done")`, 80_000);
      check(done !== null, "the three laps flown: done");
      const s4 = await state();
      const L = s4.race!.lapTimes;
      laps.bourget = L;
      check(L.length === 3, `three laps: ${L.map((x) => x.toFixed(2)).join(" · ")}`);
      check(Math.max(...L) - Math.min(...L) < 2, "the same line each lap (within 2 s)");
      check(s4.hits.count === 0, `nothing struck (${s4.hits.count})`);
      const said = await voice();
      check(!said.some((x) => /missed|manquée/i.test(x)), "no gate said missed");
      // (the OSD's DOM drawn at its own cadence: the finish line within a second or two of the judge's)
      await app.waitOptional(`/FINISH|ARRIVÉE/.test(document.querySelector("[data-testid=drone-osd-race]")?.textContent ?? "")`, 3_000);
      const o4 = await osdRace();
      check(/FINISH|ARRIVÉE/.test(o4.text) && /\d+\.\d\d/.test(o4.text), `the OSD at the finish: « ${o4.text} »`);
      await mount("cockpit");
      await app.shot(`${OUT}/arrivee-osd.png`);
      await app.stepDone(
        `3 tours : ${L.map((x) => x.toFixed(2)).join(" / ")} s ; fantôme à ${gh.max.toFixed(2)} m au plus`,
        problems.length === 0,
      );

      // ---------------------------------------------------------------- 5
      await app.step("5 · ⇧X, ⌫, quitter");
      // (twice: in flight the first only cuts the throttle)
      for (let k = 0; k < 2; k++) await app.press("KeyX", "X", { shift: true });
      await app.waitFor(`(__bh.touch(), __bh.drone.state().race.status === "wait")`, 5_000);
      // (set down where the race began it — behind the start gate —; the demonstration, still on, arms and lifts at once: a
      // relaunch keeps the controller powered, no boot grace — 11 Dec 2026, the first run read it a moment late, armed at 1.8 m)
      const s5 = await state();
      const back = Math.hypot((s5.lat - s2.lat) * 111_200, (s5.lon - s2.lon) * 111_200 * Math.cos((s2.lat * Math.PI) / 180));
      check(
        s5.race!.lapTimes.length === 0 && back < 4,
        `⇧X: the race again from its line, the drone set down there (laps ${s5.race!.lapTimes.length}, ${back.toFixed(1)} m from the first set-down, ${s5.agl?.toFixed(2)} m up)`,
      );
      const up = await app.waitOptional(`(__bh.touch(), (__bh.drone.state().agl ?? 0) > 1)`, 20_000);
      check(up !== null, "the demonstration flies again");
      await app.press("Backspace", "Backspace");
      await app.waitFor(`(__bh.touch(), !__bh.drone.state().race.demo)`, 3_000);
      const s5b = await state();
      check(!s5b.race!.demo && !s5b.onGround, "⌫: the demonstration let go, the drone still in the air");
      await app.js("(__bh.flight.challenges.open(), true)");
      await app.waitFor(`!!document.querySelector('[data-testid="chp-race-stop"]')`, 5_000);
      await app.click('[data-testid="chp-race-stop"]');
      await app.waitFor(`(__bh.touch(), __bh.drone.state().race === null)`, 5_000);
      check(true, "the race left by the panel's button");
      await app.stepDone("relancée, ⌫, quittée", problems.length === 0);

      // ---------------------------------------------------------------- 6
      await app.step("6 · le Champ-de-Mars");
      const r6 = await app.js<string>(`__bh.drone.race("champ-de-mars")`);
      check(/start gate|porte de départ/i.test(r6), `begun: ${r6}`);
      // (the race needs its relief only — race.ready below —: a photograph tile still coming is said, not failed — 11 Dec 2026, two
      // Paris ortho tiles still pending after 120 s)
      await app
        .dataSettled("the Champ-de-Mars' ground", { maxMs: 120_000 })
        .catch((e) => console.log(`  (note: ${String(e.message ?? e)})`));
      await app.waitFor(`(__bh.touch(), __bh.drone.state().race.ready)`, 30_000);
      await app.js(`__bh.drone.relaunch()`);
      await app.js(`__bh.drone.demo(true)`);
      await mount("chase");
      const lapC = await app.waitOptional(`(__bh.touch(), __bh.drone.state().race.lapTimes.length >= 1)`, 120_000);
      const s6 = await state();
      laps["champ-de-mars"] = s6.race!.lapTimes;
      check(lapC !== null, `a lap of the Champ-de-Mars: ${s6.race!.lapTimes[0]?.toFixed(2)} s`);
      check(s6.hits.count === 0, `nothing struck in Paris (${s6.hits.count})`);
      const said6 = await voice();
      check(!said6.some((x) => /missed|manquée/i.test(x)), "no gate missed");
      await app.shot(`${OUT}/champ-de-mars-poursuite.png`);
      await app.stepDone(`Champ-de-Mars : ${s6.race!.lapTimes[0]?.toFixed(2)} s`, problems.length === 0);
    } finally {
      writeFileSync(`${OUT}/laps.json`, JSON.stringify(laps));
      try {
        await app.js(`(() => { clearInterval(window.__ghT); __bh.drone.demo(false); __bh.drone.race(null); return 1; })()`);
      } catch {}
      app.close();
    }
    if (problems.length) console.log(`\n  FAILED:\n  - ${problems.join("\n  - ")}`);
    expect(problems).toEqual([]);
  },
  600_000,
);
