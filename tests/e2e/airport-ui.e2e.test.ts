import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { verifyClean } from "./lib/verify";

// The airport view's interface (PLAN-AEROPORT-AAA AAA-3 — Sam, 2 Dec 2026: « améliore l'ui/ux de la vue airport view, fais la AAA, et avec
// des toggles, une super manière de montrer les infos des vols, avions, leur status ») and its movements told once (D10): a busy airport
// (AIRPORT_UI_CODE, else Atlanta) in clear weather; the broadcast strap of the flight filmed (its status, countdown, steps, figures,
// source), the board's tabs, the tags over the aircraft, each layer's toggle, « Clean », the weather chip; then AIRPORT_UI_S seconds
// (else 90) watched for a movement told one way then the other (a subject relabelled — D10's fix — is logged, a flip-flop fails).
//
// Done when: the strap, the board and the tags are drawn; each toggle hides and shows its layer; no movement flips more than once.
// Duration: ~3 min (kerr-mini).

const CODE = process.env.AIRPORT_UI_CODE ?? "KATL";
const SECONDS = Number(process.env.AIRPORT_UI_S ?? 90);
const DIR = process.env.E2E_SHOTS ?? `remote-results/airport-ui/${CODE}`;
mkdirSync(DIR, { recursive: true });

const LAYERS = ["flight", "board", "plan", "radio", "tags", "weather", "director", "bars"] as const;

describe.skipIf(!E2E)("the airport view's interface — strap, board, tags, toggles", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 900, tiles: true, hash: "scene=game:artemis" });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  // (the page's monitor after each test — __bh.verify: no invariant broken, no step outside the guidance machine)
  afterEach(async () => {
    if (app) await verifyClean(app, "airport-ui");
  });
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(`${CODE}: the interface and its layers, ${SECONDS} s of movements`, async () => {
    await app.scenario(`Aéroport ${CODE} · interface AAA (bandeau, tableau, étiquettes, calques) et sens des mouvements (D10)`);
    app.steps(["le mode lancé", "un vol à l'écran", "le bandeau", "les étiquettes", "les calques", "le sens des mouvements"]);

    await app.step("le mode lancé");
    await app.js(`(localStorage.removeItem("bh.airport.layers"), true)`);
    await app.js(`__bh.airport.start(${JSON.stringify(CODE)}, "cinema")`);
    await app.waitFor(`__bh.airport.state()?.code === ${JSON.stringify(CODE)}`, 60_000);
    await app.js(`(() => { Object.assign(__bh.settings, { weather: "fair", wind: 0 }); __bh.refresh(); return true; })()`);
    await app.settled(90_000);
    await app.stepDone(CODE);

    await app.step("un vol à l'écran");
    // (a movement in the queue — a relay just started hears the airport's first minutes slowly —, then its strap)
    await app.waitFor(`(__bh.airport.state()?.queue.length ?? 0) > 0`, 60_000);
    await app.waitFor(`!!document.querySelector("[data-testid=airport-ui-card]")`, 60_000);
    await app.settled(30_000);
    await app.stepDone(await app.js<string>(`document.querySelector(".au-card-title")?.textContent ?? ""`));

    await app.step("le bandeau");
    const strap = await app.js<{
      title: string;
      sub: string;
      chip: string;
      src: string;
      steps: number;
      now: number;
      count: string;
      tele: number;
      rows: number;
      swatches: number;
    }>(`(() => {
      const c = document.querySelector("[data-testid=airport-ui-card]");
      const q = (s) => c.querySelector(s)?.textContent?.trim() ?? "";
      return {
        title: q(".au-card-title"), sub: q(".au-card-sub"), chip: q(".au-strap-top .au-chip"), src: q(".au-src"),
        steps: c.querySelectorAll(".au-steps li").length, now: c.querySelectorAll(".au-steps li.now").length,
        count: q("[data-testid=airport-ui-countdown]"), tele: c.querySelectorAll(".au-telemetry > div").length,
        rows: document.querySelectorAll("[data-testid^=airport-ui-row-]").length,
        swatches: [...document.querySelectorAll(".au-row .au-sw")].filter((e) => getComputedStyle(e).backgroundColor !== "rgba(0, 0, 0, 0)").length,
      };
    })()`);
    console.log(`  strap: ${JSON.stringify(strap)}`);
    expect(strap.title.length).toBeGreaterThan(2);
    expect(strap.chip.length).toBeGreaterThan(2);
    expect(strap.tele).toBe(3);
    expect(strap.rows).toBeGreaterThan(0);
    expect(strap.swatches).toBe(strap.rows);
    await app.shot(`${DIR}/1-default.png`);
    await app.stepDone(`${strap.title} · ${strap.chip} · ${strap.count || "—"}`);

    await app.step("les étiquettes");
    // (the overlay's tags drawn — its canvas's count, ui/overlay.ts —, none with the layer off, back with it on)
    const drawn = `Number(document.querySelector("#overlay")?.dataset.tags ?? -1)`;
    await app.waitFor(`${drawn} > 0`, 10_000);
    const withTags = await app.js<number>(drawn);
    await app.shot(`${DIR}/1b-tags.png`);
    await app.click("[data-testid=airport-layer-tags]");
    await app.waitFor(`${drawn} === 0`, 5_000);
    const without = await app.js<number>(drawn);
    await app.click("[data-testid=airport-layer-tags]");
    await app.waitFor(`${drawn} > 0`, 5_000);
    await app.stepDone(`${withTags} → ${without} → shown again`);

    await app.step("les calques");
    const shownOf = `(() => ({ flight: !document.querySelector(".au-slot-strap").hidden, board: !document.querySelector(".au-slot-board").hidden, plan: !document.querySelector(".au-map").hidden, radio: !document.querySelector(".au-slot-radio").hidden, weather: !document.querySelector(".au-slot-weather").hidden, director: !document.querySelector(".au-director").hidden, bars: !document.querySelector(".airport-bars").hidden }))()`;
    for (const layer of LAYERS) {
      if (layer === "tags") continue;
      const before = (await app.js<Record<string, boolean>>(shownOf))[layer];
      await app.click(`[data-testid=airport-layer-${layer}]`);
      await app.waitFor(`${shownOf}.${layer} === ${!before}`, 3_000);
      await app.click(`[data-testid=airport-layer-${layer}]`);
      await app.waitFor(`${shownOf}.${layer} === ${before}`, 3_000);
    }
    // (the weather's chip opens its panel; the departures' tab; « Clean »)
    await app.click("[data-testid=airport-ui-weather-chip]");
    await app.waitFor(`${shownOf}.weather`, 3_000);
    await app.click("[data-testid=airport-ui-tab-dep]");
    await app.shot(`${DIR}/2-weather-departures.png`);
    await app.click("[data-testid=airport-ui-weather-chip]");
    await app.click("[data-testid=airport-ui-tab-arr]");
    await app.click("[data-testid=airport-ui-fold]");
    const clean = await app.js<Record<string, boolean>>(shownOf);
    expect([clean.board, clean.plan, clean.radio, clean.flight, clean.director]).toEqual([false, false, false, true, true]);
    await app.shot(`${DIR}/3-clean.png`);
    await app.click("[data-testid=airport-ui-fold]");
    await app.waitFor(`${shownOf}.board && ${shownOf}.plan`, 3_000);
    await app.stepDone("8 calques, météo, onglets, épuré");

    await app.step("le sens des mouvements");
    const senses = new Map<string, boolean[]>();
    const line: unknown[] = [];
    const t0 = performance.now();
    let k = 0;
    while ((performance.now() - t0) / 1000 < SECONDS) {
      const S = await app.js<{
        q: { id: string; dep: boolean; eta: number }[];
        cur: string | null;
        shot: string;
        chip: string;
        count: string;
      }>(
        `(() => { const s = __bh.airport.state(); return { q: s.queue.map((x) => ({ id: x.id, dep: !!x.dep, eta: Math.round(x.eta) })), cur: s.current, shot: s.shot, chip: document.querySelector(".au-strap-top .au-chip")?.textContent ?? "", count: document.querySelector("[data-testid=airport-ui-countdown] b")?.textContent ?? "" }; })()`,
      );
      for (const x of S.q) {
        const a = senses.get(x.id) ?? [];
        if (a.at(-1) !== x.dep) a.push(x.dep);
        senses.set(x.id, a);
      }
      line.push({ t: Math.round((performance.now() - t0) / 1000), ...S });
      if (k % 15 === 0)
        console.log(`  ${Math.round((performance.now() - t0) / 1000)} s · ${S.cur ?? "—"} · ${S.shot} · ${S.chip} ${S.count}`);
      if (k % 30 === 10) await app.shot(`${DIR}/4-live-${k}.png`);
      k++;
      await Bun.sleep(1000);
    }
    writeFileSync(`${DIR}/timeline.json`, `${JSON.stringify(line)}\n`);
    const flipped = [...senses].filter(([, a]) => a.length > 1);
    console.log(
      `  ${senses.size} movements; told the other way: ${flipped.map(([id, a]) => `${id} ${a.map((d) => (d ? "↗" : "↘")).join("")}`).join(", ") || "none"}`,
    );
    expect(flipped.filter(([, a]) => a.length > 2).length).toBe(0);
    await app.stepDone(`${senses.size} mouvements, ${flipped.length} relabel`);
  }, 900_000);
});
