import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type Shot } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender } from "../../tests/e2e/lib/promo-settings";

// The carrier clip (docs/PLAN-VIDEOS-PROMO.md PV4-2 — Sam, 2 Dec 2026: « les atterrissages, décollages, les porte-avions »): the Gerald R.
// Ford off Toulon at a July evening's golden hour, an F-35C on its bow catapult; filmed frame by frame, its sound taped:
// (v2 — Sam, 2 Dec 2026: « plus cinématographiques, comme le mode réalisateur de la caméra, et du dynamisme … faut que ça déchire ! » —
// the game's director's grammar, cine/brain.ts: long lenses holding the jet 40 % of the frame, the chase close and wide, rolling with it)
//   1. a long lens riding with the carrier at its deck's edge by the bow, on the jet in tension on the catapult;
//   2. fired: the cockpit, the deck rushing;
//   3. off the bow: a long lens on the sea ahead, the jet passing low;
//   4. its clearing turn made a break right at 75° of bank on the afterburner, low over the sea (`breakStart`), chased close, rolling;
//   5. the jet and the carrier framed together (`poi` about the jet, at `cv:0`);
//   — a cut in time: the same jet on the Ford's final, 1.1 km out —
//   6. the cockpit on the final: the HUD, the deck, the ball;
//   7. a long lens riding with the carrier at its deck's port edge by the wires: the jet slamming down, the hook, the wire;
//   8. stopped: an orbit low about the jet on the deck.
// The cuts on the run's events (fired, airborne, the break, the wire caught, stopped), not on a clock. The scene's data not waited for
// (a test's film — PROMO_WAIT=1 or PROMO_FULL=1 waits).
//
// Each second: the jet's place and speed, the catapult's or the trap's phase, the shot filmed. Done when: PROMO_S × 24 frames captured
// (else 34 s), the jet off the catapult and climbing, a wire caught, nothing lost or paused, no data given up, the sound as long as the
// film. Duration: ~8 min (kerr-mini).

const SECONDS = Number(process.env.PROMO_S ?? 34);
const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("carrier");
mkdirSync(DIR, { recursive: true });
const SEA = { lat: 42.85, lon: 5.95 };

describe.skipIf(!E2E)("the carrier clip — an F-35C off the Ford's catapult, then its wire", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(`${SECONDS} s on the Ford: the catapult, the climb, the final, the wire`, async () => {
    await app.scenario(`Vidéo promo · PV4-2 · porte-avions Ford, F-35C, ${SECONDS} s en ${promoLabel(R)}`);
    app.steps(["le F-35C sur la catapulte", "le film image par image", "le son", "le bilan"]);

    await app.step("le F-35C sur la catapulte");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", f35Variant: "C", flightMode: "plane", traffic: false, weather: "fair", wind: 2, wingmen: 0, earthClouds: 0, sound: true, f35Vapour: true, f35AutoProtect: false }); __bh.game.setDate("2026-07-10T18:20:00Z"); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    await app.js(
      `(() => { __bh.game.flyAt(${SEA.lat}, ${SEA.lon}, 300, 20, 140); for (let i = 0; i < 6; i++) __bh.step(1 / 30); return 1; })()`,
    );
    await app.js(`__bh.camera.carrierSpawn("ford")`);
    await app.waitFor(`!!__bh.camera.carrierNow().length`, 10_000);
    // (on the bow catapult — the deck's map loads asynchronously: asked again until the run is set, « Catapult: the deck's map still
    // loading » is no launch —, then frozen while the scene loads)
    await app.waitFor(`(() => { const c = __bh.camera; if (!c.catRun) c.catLaunch(0); return c.catRun?.phase === "tension"; })()`, 30_000);
    await app.js(`(() => { __bh.freeze(true); return 1; })()`);
    await app.settled(60_000);
    const cat0 = await app.js<string>(`JSON.stringify(__bh.camera.catRun?.phase ?? null)`);
    await app.stepDone(`catapulte 0 · ${cat0}`);

    await app.step("le film image par image");
    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ ...R });
    // (a camera riding with the carrier, over the sea ahead of its bow, off its starboard side: the jet coming at it)
    await D.program([
      {
        kind: "track",
        about: "cv:0",
        look: "self",
        // (at the deck's starboard edge by the bow, a metre or two over the deck, looking aft at the jet in tension — a long lens)
        side: 36,
        up: 22,
        along: 150,
        frame: 0.45,
        lag: 0,
        hold: 60,
        label: "the catapult, a long lens by the bow",
      },
    ]);
    type Ev = { cat: string | null; trap: boolean; wire: boolean; last: boolean; alt: number | null; gs: number | null; vs: number };
    const EV = `(() => { const c = __bh.camera, g = c.geoNow();
      return { cat: c.catRun?.phase ?? null, trap: !!c.trapRun, wire: !!c.trapWire, last: !!c.trapLast, alt: g?.alt ?? null, gs: g?.gs ?? null, vs: g?.vs ?? 0 }; })()`;
    let phase: "cat" | "stroke" | "off" | "break" | "pair" | "final" | "approach" | "wire" | "stopped" = "cat";
    let at = 0;
    const marks: { t: number; what: string }[] = [];
    const cut = async (t: number, what: string, s: Shot) => {
      marks.push({ t, what });
      at = t;
      console.log(`  ✂ ${t.toFixed(2)} s · ${what}`);
      await D.play(s);
    };
    const checks: { t: number; alt: number | null; gs: number | null; cat: string | null; lost: string | null; animate: boolean }[] = [];
    let airborneAt = -1;
    let wireAt = -1;
    let gearUp = false;
    await D.roll(SECONDS, async (t) => {
      const e = await app.js<Ev>(EV);
      if ((phase === "cat" || phase === "stroke") && e.cat === "airborne" && airborneAt < 0) {
        airborneAt = t;
        marks.push({ t, what: "airborne" });
      }
      // (the gear up at the right moment — off the deck, a positive climb (Sam, 2 Dec 2026: « rentre-le au bon moment »))
      if (airborneAt >= 0 && !gearUp && e.vs > 1.5 && t - airborneAt > 1) {
        gearUp = true;
        await app.js(`(() => { __bh.camera.gearDown = false; return 1; })()`);
        marks.push({ t, what: "the gear up" });
      }
      if (phase === "cat" && e.cat === "stroke") {
        phase = "stroke";
        await cut(t, "fired: the cockpit", {
          kind: "cockpit",
          yaw: 0,
          pitch: [-3, 2],
          fov: [64, 70],
          hold: 99,
          label: "fired: the deck rushing",
        });
      } else if ((phase === "cat" || phase === "stroke") && airborneAt >= 0 && t - airborneAt > 0.3) {
        phase = "off";
        // (a long lens on the sea ahead, off the bow's port side: the jet passing low)
        await cut(t, "off the bow, a long lens on the sea", {
          kind: "flyby",
          lead: 2.4,
          side: -70,
          up: 3,
          ground: true,
          fov: 24,
          frame: 0.4,
          shake: 0.1,
          preroll: 0,
          hold: 99,
          label: "off the bow, passing low",
        });
      } else if (phase === "off" && t - at > 2.6) {
        phase = "break";
        // (the clearing turn made a break: the catapult's run let go, the gear up, low over the sea, 75° of bank right, the afterburner)
        const said = await app.js<string>(`(() => { const c = __bh.camera, g = c.geoNow(), m = c.jetModes;
          c.catRun = null; c.gearDown = false; m.alt = 120; m.hdg = c.attitudeNow().heading;
          c.jetCws.pitch = false; c.jetCws.roll = false; return c.breakStart("breakR"); })()`);
        console.log(`  ${said}`);
        marks.push({ t, what: "the break" });
        await cut(t, "the clearing break, chased", {
          kind: "chase",
          back: 20,
          up: 3,
          bank: 0.85,
          lag: 0.25,
          ahead: 80,
          fov: 64,
          shake: 0.6,
          preroll: 0,
          hold: 99,
          label: "the clearing break: 75° of bank",
        });
      } else if (phase === "break" && t - at > 3) {
        phase = "pair";
        // (overtaken low over the sea, rolling out of the break — v2 framed it with the Ford, already kilometres behind: a wing tip)
        await cut(t, "rolling out, overtaken over the sea", {
          kind: "track",
          side: -24,
          up: 5,
          along: [26, -22],
          fov: 52,
          lag: 0,
          shake: 0.4,
          preroll: 0,
          hold: 99,
          label: "rolling out of the break, low over the sea",
        });
      } else if (phase === "pair" && t - at > 3.5) {
        phase = "final";
        // (a cut in time: on the Ford's final 1.1 km out, the carrier landing engaged; the cockpit's view)
        const said = await app.js<string>(
          `(() => { const c = __bh.camera; c.brk = null; c.jetModes.bankMax = undefined; if (c.jetModes.ab) c.jetToggle("ab"); c.carrierFinal("ford", 900, 72); __bh.fleet.fuel.f35 = 3000; return c.trapLand("ford"); })()`,
        );
        console.log(`  ${said}`);
        await cut(t, "on the final", {
          kind: "cockpit",
          yaw: 0,
          pitch: [-7, -10],
          fov: [56, 50],
          hold: 99,
          label: "the final: the HUD, the deck, the ball",
        });
      } else if (phase === "final" && t - at > 4.5) {
        phase = "approach";
        // (a long lens riding with the carrier at its deck's port edge by the wires, a metre over the deck)
        await cut(t, "the trap, a long lens at the deck's edge", {
          kind: "track",
          about: "cv:0",
          look: "self",
          side: -42,
          up: 21,
          along: -95,
          // (coming at it nearly head-on: its span seen, not its length — v2's 0.42 of its 16 m held it a speck in the sky)
          frame: 0.75,
          lag: 0,
          preroll: 0,
          hold: 99,
          label: "the wire, from the deck's edge",
        });
      } else if (phase === "approach" && e.wire) {
        phase = "wire";
        wireAt = t;
        marks.push({ t, what: "the wire caught" });
      } else if (phase === "wire" && t - wireAt > 2.2) {
        // (on the wire, pulled up: the trap's grade comes at the ramp — v2 cut on it, 1.2 s before the wire, the trap filmed by the orbit)
        phase = "stopped";
        await cut(t, "stopped", {
          kind: "orbit",
          yaw: [210, 140],
          pitch: [6, 3],
          dist: [30, 24],
          fov: 50,
          preroll: 0,
          hold: 99,
          label: "on the deck, stopped",
        });
      }
      if (Math.abs(t - Math.round(t)) > 1e-6) return;
      const c = await app.js<{ lost: string | null; animate: boolean }>(
        `(() => ({ lost: document.querySelector(".craft-lost")?.textContent ?? null, animate: !!__bh.settings.animate }))()`,
      );
      checks.push({ t, alt: e.alt, gs: e.gs, cat: e.cat, ...c });
      console.log(
        `  t ${t} s · ${e.alt?.toFixed(0)} m · ${e.gs?.toFixed(0)} m/s · cat ${e.cat ?? "—"} · trap ${e.trap ? "on" : "—"}${e.wire ? " · WIRE" : ""}${e.last ? " · graded" : ""} · ${phase}${c.lost ? ` · LOST: ${c.lost}` : ""}`,
      );
    });
    for (const [i, f] of [0.08, 0.16, 0.3, 0.45, 0.62, 0.78, 0.92].map((x) => [x, Math.max(1, Math.round(x * SECONDS * D.fps))] as const))
      writeFileSync(join(DIR, `frame-${i}.png`), readFileSync(join(DIR, "frames", `${String(f).padStart(5, "0")}.png`)));
    writeFileSync(join(DIR, "marks.json"), `${JSON.stringify(marks, null, 1)}\n`);
    await app.stepDone(`${SECONDS * D.fps} images · ${marks.map((m) => `${m.t.toFixed(1)} s ${m.what}`).join(" · ")}`);

    await app.step("le son");
    const film = await D.stop();
    const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
    // (PV6: the render settings asked held the whole film — none drifted)
    expect(cuts.render.drift).toEqual([]);
    console.log(`  cuts.json: frames ${cuts.frames}, a frame ${JSON.stringify(cuts.renderMs)} ms, sound ${JSON.stringify(cuts.audio)}`);
    expect(cuts.audio?.frames).toBe(SECONDS * D.fps);
    expect(cuts.audio.rmsDb).toBeGreaterThan(-45);
    expect(cuts.audio.peakDb).toBeLessThan(0.1);
    await app.stepDone(`RMS ${cuts.audio.rmsDb.toFixed(1)} dBFS · crête ${cuts.audio.peakDb.toFixed(1)} dBFS`);

    await app.step("le bilan");
    // (the near scene at sea — PROBLEMES 2 Dec 2026: ~170 BD TOPO tiles all at sea asked, the scene never done in a film —: those skipped,
    // its last status; 3 Dec 2026)
    const sc = await app.js<{ status: string; bdtopoSea: number; bdtopoTiles: number; quick: boolean }>(
      `(() => { const s = __bh.renderer.earthScenery.stats(); return { status: s.status, bdtopoSea: s.bdtopoSea, bdtopoTiles: s.bdtopoTiles, quick: s.quick }; })()`,
    );
    console.log(`  near scene: ${JSON.stringify(sc)}`);
    expect(sc.bdtopoSea).toBeGreaterThan(50);
    expect(cuts.frames).toBe(SECONDS * D.fps);
    for (const c of checks) {
      expect(c.lost).toBeNull();
      expect(c.animate).toBe(true);
    }
    expect(marks.some((m) => m.what === "airborne")).toBe(true);
    expect(marks.some((m) => m.what === "the break")).toBe(true);
    expect(marks.some((m) => m.what === "the wire caught")).toBe(true);
    expect(cuts.dataWaits.filter((w: { gaveUp: boolean }) => w.gaveUp)).toEqual([]);
    expect(film).toBeTruthy();
    await app.stepDone(`${film} · ${cuts.renderMs.median} ms une image (médiane)`);
  }, 1_800_000);
});
