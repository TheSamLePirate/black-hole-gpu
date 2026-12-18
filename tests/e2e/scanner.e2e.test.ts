import { afterAll, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { gpuTimes, passesJs } from "./lib/bridge-views";
import { J0_FIXED, J0_SCENE } from "./lib/j0-scene";

// The scanner, end to end (docs/PLAN-SCANNER-AAA.md SC9 — the milestone's big e2e, speed mode) — class: contract. Sam, 18 Dec 2026:
// « un genre de scanner dans le jeu : activable par une touche, plus d'effets, plus d'informations, plusieurs modes de scan, dont un
// qui montre le chargement de chaque partie de la vue ». Its three entries do the same (⇧@ by its physical key — a tap a wave, two the
// held scan, held the modes' wheel, Backspace off —, `__bh.scanner`, TARS's `scanner` tool); in four scenes — the F-35 low over
// Edwards, J0 (Toulon-Hyères, the coast and its town), orbit over the Himalaya, Gargantua — each of its five modes is drawn as a wave
// and held (the pass dispatched, the strip naming it), the exposure left where it was (the meter never reads it); the load mode is
// right (arriving at J0, the tiles waiting or on their way are counted, then drawn); the space mode draws the orbit about the Earth
// and the hole's rings; its cost (its pass, the frame's GPU time with it off and held) measured where it is heaviest, J0.
// What it learns: passing, the scanner works from every entry and in every world, and what it costs; failing, the check that broke —
// each is collected (the test goes on) and said at the end, with its scene and mode.
// Shots in remote-results/scanner/ (each scene's image, each mode's wave and held); its report remote-results/scanner/report.json →
// docs/progress/verification/scanner.json.
// Steps: 1 boot · 2 the key (tap, double, wheel, Backspace) · 3 TARS · 4 F-35 low · 5 J0 (arrival, modes, cost) · 6 orbit ·
// 7 Gargantua · 8 errors.
// Duration: ~4 min on kerr-mini (~2 min on the M1 Max; tiles on: J0's Earth data from the disk).
// Done when: the eight steps said, 0 failure, 0 JS error.

const OUT = process.env.SCAN_OUT ?? "remote-results/scanner";
const MODES = ["structure", "load", "topo", "ident", "space"] as const;
const KERNELS_IN =
  "(() => { const c = __bh.renderer.frameCompleteness(); return c.complete && c.standIns.length === 0 && !__bh.renderer.skyWaiting && __bh.renderer.sceneFresh; })()";

interface ScanState {
  mode: string;
  held: boolean;
  heldPhase: string | null;
  wave: { mode: string; ageMs: number } | null;
  active: boolean;
  pulses: number;
  drawn: boolean;
  ready: boolean;
  load: Record<string, number> | null;
  space: { orbitPoints: number; rings: boolean; prograde: boolean; soi: number; ergosphere: boolean; field: boolean } | null;
  aim: {
    lat: number;
    lon: number;
    d: number;
    h: number;
    relief: { z: number; state: number } | null;
    imagery: { z: number; state: number } | null;
  } | null;
  summits: number;
  buildings: number;
  facts: string[];
}
const STATE = "__bh.scanner.state()";
const STRIP = `(() => { const e = document.getElementById("scan-strip"); return e && e.style.display !== "none" ? { mode: e.dataset.mode, how: e.dataset.how, text: e.textContent } : null; })()`;

let app: App;
const failures: string[] = [];
const report: Record<string, unknown> = { date: new Date().toISOString(), scenes: {} as Record<string, unknown> };
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`  ${ok ? "✓" : "✗"} ${what}`);
};
afterAll(async () => {
  await app?.close();
  stopServer();
});

/** each mode, a wave caught at 0.4 of its run then the held scan: the pass dispatched, the strip naming it, the exposure kept */
async function modes(scene: string, list: readonly string[], extra?: (m: string, s: ScanState) => void) {
  // (the scene frozen — its own light's drift, the orbit into the night, not the scan's —: the scan's clock is the page's, it runs on,
  // and a still image is drawn again while the scan shows — renderer scanMoves)
  await app.js("(__bh.freeze(true), 1)");
  await Bun.sleep(1500);
  const ev0 = await app.js<number>("__bh.renderer.autoExposureEV");
  const out: Record<string, unknown> = { ev0 };
  for (const m of list) {
    await app.js(`(__bh.scanner.stop(), __bh.scanner.pulse(${JSON.stringify(m)}), __bh.scanner.pose(0.4), 1)`);
    // (the pass and the strip of a frame after the wave: at 10 images/s — Gargantua's on kerr-mini — the last frame's are the held
    // scan's before it, its fading out)
    await app.waitOptional(
      `${STATE}.drawn && ${STATE}.wave?.mode === ${JSON.stringify(m)} && (${STRIP})?.how === "pulse" && (${STRIP})?.mode === ${JSON.stringify(m)}`,
      3000,
    );
    const w = await app.js<ScanState>(STATE);
    const ws = await app.js<{ mode: string; how: string } | null>(STRIP);
    await app.shot(`${OUT}/${scene}-${m}-wave.png`);
    check(w.drawn && w.wave?.mode === m, `${scene} ${m}: the wave drawn (drawn ${w.drawn}, wave ${w.wave?.mode})`);
    check(ws?.mode === m && ws.how === "pulse", `${scene} ${m}: the strip says the wave (${JSON.stringify(ws)})`);
    await app.js(`(__bh.scanner.pose(null), __bh.scanner.stop(), __bh.scanner.hold(true, ${JSON.stringify(m)}), 1)`);
    await app.waitOptional(`${STATE}.heldPhase === "on"`, 4000);
    await Bun.sleep(400);
    const h = await app.js<ScanState>(STATE);
    const hs = await app.js<{ mode: string; how: string } | null>(STRIP);
    const ev = await app.js<number>("__bh.renderer.autoExposureEV");
    await app.shot(`${OUT}/${scene}-${m}-held.png`);
    check(h.drawn && h.held && h.heldPhase === "on", `${scene} ${m}: held and drawn (${h.heldPhase}, drawn ${h.drawn})`);
    check(hs?.mode === m && hs.how === "held", `${scene} ${m}: the strip says held (${JSON.stringify(hs)})`);
    // (the meter never reads the scan: the exposure where it was, within what the scene's own drift gives in a few seconds)
    check(Math.abs(ev - ev0) < 0.35, `${scene} ${m}: the exposure kept (EV ${ev0.toFixed(2)} → ${ev.toFixed(2)})`);
    extra?.(m, h);
    out[m] = { ev, load: h.load, space: h.space, aim: h.aim, summits: h.summits, buildings: h.buildings, facts: h.facts };
    await app.js("(__bh.scanner.stop(), 1)");
    await Bun.sleep(800);
  }
  await app.waitOptional(`!${STATE}.active && !${STATE}.drawn`, 3000);
  const off = await app.js<ScanState>(STATE);
  check(!off.active && !off.drawn, `${scene}: off after stop (active ${off.active}, drawn ${off.drawn})`);
  await app.js("(__bh.freeze(false), 1)");
  return out;
}

async function scene(id: string, set: string, waitMs = 60_000) {
  await app.scenario(id);
  await app.js(`(() => { ${set}; return 1; })()`);
  if ((await app.waitOptional(KERNELS_IN, waitMs)) === null) console.log(`  ${id}: kernels not all in at ${waitMs / 1000} s`);
  await Bun.sleep(2500);
  await app.shot(`${OUT}/${id}-0.png`);
}

test.skipIf(!E2E)(
  "the scanner: its entries, its five modes in four worlds, its load map, its cost",
  async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({ width: 1280, height: 800, hash: "scene=game:artemis", tiles: true });
    app.steps(["boot", "the key", "TARS", "F-35 low", "J0", "orbit", "Gargantua", "errors"]);
    await app.step("boot");
    await app.waitFor("__bh.camera.piloting", 60_000);
    await app.waitFor(`${STATE}.ready`, 60_000);
    await app.stepDone("the scanner's pipeline compiled");

    // ---- the F-35 low over Edwards (the key's and TARS's steps fly here)
    await scene(
      "f35-low",
      `__bh.freeze(true); __bh.game.setDate("2026-06-21T18:00:00Z"); Object.assign(__bh.settings, { vessel: "f35", flightMode: "plane", wind: 0, traffic: true, autosave: false });
      for (let i = 0; i < 5; i++) __bh.step(1 / 30);
      __bh.game.flyAt(34.905, -117.884, 600, 90, 200); __bh.settings.shipMount = "chase";
      for (let i = 0; i < 10; i++) __bh.step(1 / 30); __bh.freeze(false); __bh.refresh(); __bh.camera.viewReset();
      const c = __bh.camera; c.pilot.throttle = 0.7; c.pilot.engineNow = 0.7`,
    );

    await app.step("the key");
    {
      const p0 = (await app.js<ScanState>(STATE)).pulses;
      await app.press("IntlBackslash", "@", { shift: true });
      await app.waitOptional(`${STATE}.pulses > ${p0}`, 2000);
      const a = await app.js<ScanState>(STATE);
      check(a.pulses === p0 + 1 && !!a.wave, `key: a tap sends a wave (pulses ${p0} → ${a.pulses}, wave ${a.wave?.mode})`);
      await Bun.sleep(4200);
      await app.press("IntlBackslash", "@", { shift: true });
      await app.press("IntlBackslash", "@", { shift: true });
      await app.waitOptional(`${STATE}.held`, 2000);
      const b = await app.js<ScanState>(STATE);
      check(b.held, `key: two taps hold the scan (held ${b.held})`);
      await app.press("Backspace");
      await app.waitOptional(`!${STATE}.held`, 2000);
      const c = await app.js<ScanState>(STATE);
      check(!c.held, `key: Backspace turns the held scan off (held ${c.held})`);
      let wheel = false;
      await app.hold(
        "IntlBackslash",
        700,
        async () => {
          wheel = await app.js<boolean>(
            `(() => { const e = document.querySelector("[data-testid=wheel]"); return !!e && e.isConnected && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().width > 0; })()`,
          );
          await app.shot(`${OUT}/key-wheel.png`);
        },
        { shift: true },
      );
      check(wheel, "key: held, the modes' wheel opens");
      await app.js("(__bh.scanner.stop(), 1)");
      // (@ alone: never the scanner — the F-35's flares)
      const p1 = (await app.js<ScanState>(STATE)).pulses;
      await app.press("IntlBackslash", "@");
      await Bun.sleep(500);
      check((await app.js<ScanState>(STATE)).pulses === p1, "key: @ without Shift leaves the scanner alone");
      await app.stepDone(`${failures.length} failure(s) so far`, failures.length === 0);
    }

    await app.step("TARS");
    {
      const run = (args: Record<string, unknown>) =>
        app.js<ScanState>(
          `Promise.resolve(__bh.tars.tools().find((t) => t.name === "scanner").run(${JSON.stringify(args)}, new AbortController().signal)).then((r) => r.result ?? r)`,
        );
      const a = await run({ action: "pulse", mode: "ident" });
      check(!!a.wave && a.wave.mode === "ident", `TARS: pulse ident (${JSON.stringify(a.wave)})`);
      const b = await run({ action: "hold_on", mode: "load" });
      check(b.held && b.mode === "load", `TARS: hold_on load (held ${b.held}, mode ${b.mode})`);
      const c = await run({ action: "stop" });
      check(!c.held && !c.wave, "TARS: stop");
      await app.stepDone(`${failures.length} failure(s) so far`, failures.length === 0);
    }

    await app.step("F-35 low");
    (report.scenes as Record<string, unknown>)["f35-low"] = await modes("f35-low", MODES, (m, s) => {
      if (m === "load") check((s.load?.fine ?? 0) > 0, `f35-low load: tiles counted drawn (${JSON.stringify(s.load)})`);
    });
    await app.stepDone(`${failures.length} failure(s) so far`, failures.length === 0);

    // ---- J0: the coast, its town; the load map seen while the place comes in
    await app.step("J0");
    {
      await app.scenario("j0");
      const [lat, lon, agl, hdg, spd] = J0_SCENE.start;
      await app.js(`(() => { __bh.freeze(true); __bh.game.setDate("${J0_SCENE.date}"); Object.assign(__bh.settings, ${J0_FIXED});
        for (let i = 0; i < 5; i++) __bh.step(1 / 30);
        __bh.game.flyAt(${lat}, ${lon}, ${agl}, ${hdg}, ${spd}); __bh.settings.shipMount = "cockpit";
        for (let i = 0; i < 10; i++) __bh.step(1 / 30); __bh.freeze(false); __bh.refresh(); __bh.camera.viewReset();
        __bh.scanner.hold(true, "load"); return 1; })()`);
      // (arriving: the tiles not yet drawn — waiting, on their way, stood in for — counted, then drawn)
      let pending = 0;
      let fine0 = -1;
      let fine = 0;
      for (let i = 0; i < 40; i++) {
        const s = await app.js<ScanState>(STATE);
        const L = s.load ?? {};
        pending = Math.max(pending, (L.waiting ?? 0) + (L.inFlight ?? 0) + (L.coarse ?? 0));
        if (fine0 < 0 && s.load) fine0 = L.fine ?? 0;
        fine = L.fine ?? 0;
        if (i === 3) await app.shot(`${OUT}/j0-load-arriving.png`);
        await app.progress(`the load map ${i + 1}/40`, `pending ${pending} · drawn ${fine}`);
        if (i > 10 && pending > 0 && fine > fine0 && (L.waiting ?? 0) + (L.inFlight ?? 0) === 0) break;
        await Bun.sleep(500);
      }
      check(pending > 0, `j0 load: tiles seen not yet drawn on arrival (max ${pending})`);
      check(fine > fine0, `j0 load: tiles drawn as they came (${fine0} → ${fine})`);
      await app.js("(__bh.scanner.stop(), 1)");
      if ((await app.waitOptional(KERNELS_IN, 60_000)) === null) console.log("  j0: kernels not all in at 60 s");
      await Bun.sleep(2500);
      await app.shot(`${OUT}/j0-0.png`);
      (report.scenes as Record<string, unknown>).j0 = {
        arrival: { pending, fine0, fine },
        ...(await modes("j0", MODES, (m, s) => {
          // (SC2: the aimed point read back — on the coast west of Toulon —, its tiles' levels)
          if (m === "structure")
            check(
              !!s.aim && Math.abs(s.aim.lat - 43.07) < 0.5 && Math.abs(s.aim.lon - 6.1) < 0.6 && !!s.aim.relief,
              `j0 structure: the aimed point, its place and its tiles' levels (${JSON.stringify(s.aim)})`,
            );
          // (SC3: the buildings' cells, the forest, the sources — the IGN's over France —, the rate and the time)
          if (m === "load")
            check(
              s.facts.length >= 4 && s.facts.some((f) => f.includes("IGN")),
              `j0 load: the strip's facts — cells, forest, sources, rate, time (${JSON.stringify(s.facts)})`,
            );
          // (SC4: the ground under the view and the craft's height said)
          if (m === "topo") check(s.facts.length >= 2, `j0 topo: the ground and the craft said (${JSON.stringify(s.facts)})`);
          // (SC5: J0 looks west over the sea, the coast's towns a few pixels at 15–25 km: said, not required — the town's own view, below)
          if (m === "ident") console.log(`  j0 ident: buildings found in view ${s.buildings}`);
        })),
      };
      // (the cost: the frame's GPU time with the scan off, held in relief, held in structure — its mesh's lines drawn —; its passes)
      await app.js("(__bh.freeze(true), 1)");
      const off = await gpuTimes(app);
      const cost: Record<string, unknown> = { off };
      for (const m of ["topo", "structure", "load"]) {
        await app.js(`(__bh.scanner.hold(true, ${JSON.stringify(m)}), 1)`);
        await app.waitOptional(`${STATE}.heldPhase === "on"`, 4000);
        const g = await gpuTimes(app);
        const p = await app.js<{ passes: Record<string, number> }>(passesJs(30));
        const scan = Object.fromEntries(Object.entries(p.passes).filter(([k]) => /scan|wire/i.test(k)));
        cost[m] = { gpu: g, passes: scan };
        console.log(`  j0 cost ${m}: GPU p50 ${g.p50} ms (off ${off.p50}) — ${JSON.stringify(scan)}`);
        check((scan.scanner ?? 0) > 0, `j0 cost ${m}: the scanner's pass profiled (${JSON.stringify(scan)})`);
        await app.js("(__bh.scanner.stop(), 1)");
        await Bun.sleep(900);
      }
      await app.js("(__bh.renderer.prof.enabled = false, __bh.freeze(false), 1)");
      (report as Record<string, unknown>).cost = cost;
      // (SC5, SC2: over the bay of Hyères, the town 6 km ahead — its buildings found by the ident scan, their height; the aimed point)
      await app.js(`(() => { __bh.freeze(true); __bh.game.flyAt(43.1, 6.2, 350, 290, 120); __bh.settings.shipMount = "cockpit";
        for (let i = 0; i < 10; i++) __bh.step(1 / 30); __bh.freeze(false); __bh.refresh(); __bh.camera.viewReset();
        __bh.settings.shipLookPitch = -4; return 1; })()`);
      // (frozen once placed — the world still loads —: unpowered, the jet would slow and pitch up while the town comes in)
      await Bun.sleep(1200);
      await app.js("(__bh.freeze(true), 1)");
      const sceneryIn =
        "(() => { const s = __bh.renderer.earthScenery.stats(); return s.status === 'ready' && !s.pending && __bh.renderer.earthTiles.pending === 0; })()";
      if ((await app.waitOptional(sceneryIn, 45_000)) === null) console.log("  hyeres: the scenery not all in at 45 s");
      if ((await app.waitOptional(KERNELS_IN, 30_000)) === null) console.log("  hyeres: kernels not all in at 30 s");
      await app.js(`(__bh.freeze(true), __bh.scanner.hold(true, "ident"), 1)`);
      await app.waitOptional(`${STATE}.heldPhase === "on" && ${STATE}.buildings > 0`, 6000);
      await Bun.sleep(600);
      const town = await app.js<ScanState>(STATE);
      await app.shot(`${OUT}/hyeres-ident-held.png`);
      check(town.buildings > 0, `hyeres ident: the town's buildings found (${town.buildings})`);
      await app.js(`(__bh.scanner.stop(), __bh.scanner.hold(true, "structure"), 1)`);
      await app.waitOptional(`${STATE}.heldPhase === "on" && !!${STATE}.aim`, 6000);
      await Bun.sleep(600);
      const aimed = await app.js<ScanState>(STATE);
      await app.shot(`${OUT}/hyeres-structure-held.png`);
      check(
        !!aimed.aim && Math.abs(aimed.aim.lat - 43.1) < 0.2 && !!aimed.aim.relief,
        `hyeres structure: the aimed point and its tiles' levels (${JSON.stringify(aimed.aim)})`,
      );
      (report.scenes as Record<string, unknown>).hyeres = { buildings: town.buildings, aim: aimed.aim };
      await app.js("(__bh.scanner.stop(), __bh.settings.shipLookPitch = 0, __bh.freeze(false), 1)");
      await Bun.sleep(900);
      await app.stepDone(`${failures.length} failure(s) so far`, failures.length === 0);
    }

    await app.step("orbit");
    await scene("orbit", `__bh.preset("Earth: the Himalaya from orbit")`);
    // (SC4: the summits in view — the Himalaya's, looking north over them from 400 km —, the preset's own aim)
    {
      await app.js(`(__bh.freeze(true), __bh.scanner.hold(true, "topo"), 1)`);
      // (the summits need the range's relief tiles drawn: on kerr-mini they come several seconds after the scene's — 18 Dec, run
      // 20261218-165944: 0 at 6 s, 4 labelled in the shot just after; the wait bounded, said)
      const t0 = Date.now();
      await app.waitOptional(`${STATE}.heldPhase === "on" && ${STATE}.summits > 0`, 20_000);
      console.log(`  orbit topo: summits waited ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      const s = await app.js<ScanState>(STATE);
      await app.shot(`${OUT}/orbit-topo-summits.png`);
      check(s.summits > 0, `orbit topo: the Himalaya's summits found (${s.summits})`);
      (report.scenes as Record<string, unknown>).orbitSummits = s.summits;
      await app.js("(__bh.scanner.stop(), __bh.freeze(false), 1)");
      await Bun.sleep(900);
    }
    // (the look turned to the way the craft goes, after the preset's own aim: from inside it the orbit is the great circle through the
    // prograde and the nadir — looking north at the mountains it stays out of the frame)
    await app.js(
      `(() => { __bh.freeze(false); __bh.settings.shipLookYaw = 90; __bh.settings.shipLookPitch = 0; __bh.refresh(); return 1; })()`,
    );
    await Bun.sleep(1500);
    console.log(
      `  orbit: the look ${await app.js<string>("JSON.stringify([__bh.settings.shipLookYaw, __bh.settings.shipLookPitch, __bh.settings.shipMount])")}`,
    );
    (report.scenes as Record<string, unknown>).orbit = await modes("orbit", ["space", "topo", "structure"], (m, s) => {
      if (m === "space")
        check(
          (s.space?.orbitPoints ?? 0) > 50 && !!s.space?.prograde,
          `orbit space: the orbit about the Earth drawn and the prograde (${JSON.stringify(s.space)})`,
        );
      if (m === "space")
        check(!!s.space?.field && !s.space.ergosphere, `orbit space: the Earth's field lines (${JSON.stringify(s.space)})`);
      if (m === "space")
        check(
          ["speed", "periapsis", "apoapsis"].every((k) => s.facts.some((f) => f.startsWith(k))),
          `orbit space: the orbit's speed, periapsis and apoapsis said (${JSON.stringify(s.facts)})`,
        );
    });
    await app.stepDone(`${failures.length} failure(s) so far`, failures.length === 0);

    await app.step("Gargantua");
    await scene(
      "gargantua",
      `__bh.preset("Interstellar: the Endurance before Gargantua"); __bh.settings.shipLookYaw = 0; __bh.settings.shipLookPitch = 0; __bh.refresh()`,
    );
    (report.scenes as Record<string, unknown>).gargantua = await modes("gargantua", ["space", "structure"], (m, s) => {
      if (m === "space") check(!!s.space?.rings, `gargantua space: the hole's rings (${JSON.stringify(s.space)})`);
      if (m === "space")
        check(
          !!s.space?.ergosphere && !s.space.field,
          `gargantua space: the ergosphere, the horizon and the bent grid (${JSON.stringify(s.space)})`,
        );
      if (m === "space")
        check(
          s.facts.some((f) => f.startsWith("speed")) && s.facts.some((f) => f.startsWith("dτ/dt")),
          `gargantua space: the speed and the proper time's rate said (${JSON.stringify(s.facts)})`,
        );
    });
    await app.stepDone(`${failures.length} failure(s) so far`, failures.length === 0);

    await app.step("errors");
    const errs = await app.js<string[]>("(window.__errors ?? []).slice(0, 5)");
    check(errs.length === 0, `no JS error (${JSON.stringify(errs)})`);
    report.failures = failures;
    writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
    await app.stepDone(`${failures.length} failure(s)`, failures.length === 0);
    expect(failures).toEqual([]);
  },
  900_000,
);
