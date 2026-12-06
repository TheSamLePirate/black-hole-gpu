import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type Shot } from "../../tests/e2e/lib/director";
import { promoDir, promoLabel, promoRender } from "../../tests/e2e/lib/promo-settings";

// The take-off and landing clip (docs/PLAN-VIDEOS-PROMO.md PV4-6 — Sam, 2 Dec 2026: « les atterrissages, décollages »): an F-35A at
// Toulon-Hyères at a July evening's golden hour; filmed frame by frame, its sound taped:
// (v2 — Sam, 2 Dec 2026: « plus cinématographiques, comme le mode réalisateur de la caméra, et du dynamisme. Décollage avec un virage dès
// qu'on a décollé de quelques mètres … c'est un jeu d'avion de chasse, faut que ça déchire ! » — the game's director's grammar
// (cine/brain.ts): the chase close and wide, its lens opened by the afterburner; the fly-by's long lens holding the jet 40 % of the frame;
// the tracking camera on the ground far off, long lens)
//   1. lined up, chased close and low behind the nozzle, wide, shaken: full power, the afterburner lit, the run;
//   2. a long lens on the runway's edge ahead: the jet blasting past, rotating;
//   3. a few metres up: a break left at 75° of bank on the afterburner toward the setting sun (`breakStart`), chased
//      close, the camera rolling with it;
//   4. chased from under its tail, looking up: its belly banked against the sky (the gear raised at a positive climb);
//   5. tracked beside it as it rolls out of the break, low;
//   — a cut in time: the same jet on the ILS of the same runway, its final flown (stepped, not filmed) to 700 m out —
//   6. head-on, a camera on the ground just past the threshold: the jet coming down the slope at it, its lights, passing overhead;
//   7. the cockpit: the HUD, the flare;
//   8. a long lens beside the touchdown zone: the touchdown;
//   9. the rollout chased low.
// The cuts on the run's events (the speed on the runway, off the ground, the break, the threshold, the touchdown), not on a clock. The
// scene's data not waited for (a test's film — PROMO_WAIT=1 or PROMO_FULL=1 waits).
//
// Each second: the jet's height over the sea, its speed, the take-off's or the ILS's phase, the shot filmed. Done when: PROMO_S × 24
// frames captured (else 34 s), the jet off the runway, then down on it again by the ILS, nothing lost or paused, no data given up, the
// sound as long as the film. Duration: ~8 min (kerr-mini).

const SECONDS = Number(process.env.PROMO_S ?? 34);
const R = promoRender();
const SIZE = { width: R.width, height: R.height, scale: R.scale };
const DIR = promoDir("runway");
mkdirSync(DIR, { recursive: true });
const FIELD = "LFTH";
/** the final's start [m before the threshold] (flown stepped) and where the film takes it again [m before the threshold] */
const FINAL_FROM = 6000;
const FINAL_AT = 700;
/** the break after the lift-off: its height over the runway [m], its side, the height held through it [m over the runway] */
const BREAK_AT_M = 6;
const BREAK_HOLD_M = 100;
/** …and its speed [m/s]: v2 broke at 52 m/s, just off — the holds pulled it up to 206 m, 66 over their height */
const BREAK_AT_MS = 62;

describe.skipIf(!E2E)("the take-off and landing clip — an F-35A at Toulon-Hyères", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: SIZE.width, height: SIZE.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => {
    app?.close();
    stopServer();
  });

  test(`${SECONDS} s at ${FIELD}: the take-off, the climb, the final, the touchdown`, async () => {
    await app.scenario(`Vidéo promo · PV4-6 · décollage et atterrissage, F-35A à Toulon-Hyères, ${SECONDS} s en ${promoLabel(R)}`);
    app.steps(["le F-35A aligné", "le film image par image", "le son", "le bilan"]);

    await app.step("le F-35A aligné");
    await app.js(
      `(() => { Object.assign(__bh.settings, { vessel: "f35", f35Variant: "A", flightMode: "plane", traffic: false, weather: "fair", wind: 1, wingmen: 0, earthClouds: 0, sound: true, f35Vapour: true, f35AutoProtect: false }); __bh.game.setDate("2026-07-10T18:25:00Z"); __bh.refresh(); return 1; })()`,
    );
    await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
    // (a world airfield's runway known once its tile is in — lineUp throws « no runway » before (run 1): flown over Hyères first, the
    // tiles loaded, lineUp asked again until it answers)
    await app.js(`(() => { __bh.game.flyAt(43.097, 6.146, 800, 50, 150); __bh.step(1 / 30); __bh.freeze(true); return 1; })()`);
    await app.settled(60_000);
    await app.waitFor(`(() => { try { __bh.game.lineUp(${JSON.stringify(FIELD)}); return true; } catch { return false; } })()`, 30_000);
    const lined = await app.js<string>(
      `(() => { const s = __bh.game.lineUp(${JSON.stringify(FIELD)}); __bh.step(1 / 30); __bh.freeze(true); return s; })()`,
    );
    console.log(`  ${lined}`);
    // (the runway's end lined up on — its ILS end, the same heading —: the landing comes back down it)
    type End = { id: string; lat: number; lon: number; hdg: number; elev: number; glide: number };
    await app.waitFor(`!!__bh.camera.ilsRunways(${JSON.stringify(FIELD)})?.ends?.length`, 30_000);
    const end = await app.js<End>(`(() => { const c = __bh.camera, h = c.attitudeNow().heading * 180 / Math.PI;
      const e = c.ilsRunways(${JSON.stringify(FIELD)}).ends.map((e) => ({ e, d: Math.abs(((e.rwy.hdg - h) % 360 + 540) % 360 - 180) })).sort((a, b) => a.d - b.d)[0].e;
      return { id: e.id, lat: e.rwy.lat, lon: e.rwy.lon, hdg: e.rwy.hdg, elev: e.rwy.elev, glide: e.rwy.glide ?? 3 }; })()`);
    console.log(`  the runway's end: ${JSON.stringify(end)}`);
    expect(end.id).toBeTruthy();
    await app.settled(60_000);
    // (the ground along the axis, every 200 m from the threshold — run 3 left the ground at 52 m/s and sank to 4 m, 10 m under the
    // threshold's 14.6 m: PROBLEMES-A-REGLER « Toulon-Hyères, piste 05 »)
    const axis = await app.js<string>(`(() => { const D = Math.PI / 180, out = [];
      for (let m = 0; m <= 2200; m += 200) { const lat = ${end.lat} + Math.cos(${end.hdg} * D) * m / 111320, lon = ${end.lon} + Math.sin(${end.hdg} * D) * m / (111320 * Math.cos(${end.lat} * D));
        const g = __bh.sys.groundAt(lat, lon); out.push(m + " m " + (g == null ? "?" : g.toFixed(1))); }
      return out.join(" · "); })()`);
    console.log(`  the ground along ${end.id} (over the ellipsoid): ${axis}`);
    await app.stepDone(`${lined} · piste ${end.id}`);

    await app.step("le film image par image");
    const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
    await D.recordPromo({ ...R });
    await D.program([
      {
        kind: "chase",
        back: 15,
        up: 1.6,
        bank: 0,
        lag: 0.2,
        ahead: 260,
        fov: 66,
        shake: 0.55,
        hold: 99,
        label: "lined up: full power, the afterburner",
      },
    ]);
    D.when(0.6, `__bh.camera.runwayTakeoff()`, "the take-off");
    type Ev = { rwy: string | null; ils: string | null; landed: boolean; alt: number | null; gs: number | null; vs: number; d: number };
    const EV = `(() => { const c = __bh.camera, g = c.geoNow(), D = Math.PI / 180;
      const dn = ((g?.lat ?? 0) - ${end.lat}) * 111320, de = ((g?.lon ?? 0) - ${end.lon}) * 111320 * Math.cos(${end.lat} * D);
      return { rwy: c.rwyRun?.phase ?? null, ils: c.ilsRun?.phase ?? null, landed: !!c.ilsLast, alt: g?.alt ?? null, gs: g?.gs ?? null, vs: g?.vs ?? 0,
        d: -(dn * Math.cos(${end.hdg} * D) + de * Math.sin(${end.hdg} * D)) }; })()`;
    let phase: "run" | "pass" | "break" | "ground" | "side" | "final" | "head" | "cockpit" | "touch" | "rollout" = "run";
    let at = 0;
    const marks: { t: number; what: string }[] = [];
    const cut = async (t: number, what: string, s: Shot) => {
      marks.push({ t, what });
      at = t;
      console.log(`  ✂ ${t.toFixed(2)} s · ${what}`);
      await D.play(s);
    };
    const checks: {
      t: number;
      alt: number | null;
      gs: number | null;
      rwy: string | null;
      ils: string | null;
      lost: string | null;
      animate: boolean;
    }[] = [];
    let offAt = -1;
    let gearUp = false;
    let downAt = -1;
    await D.roll(SECONDS, async (t) => {
      const e = await app.js<Ev>(EV);
      if (e.rwy === "climb" && offAt < 0) {
        offAt = t;
        marks.push({ t, what: "off the runway" });
      }
      // (the gear up at the right moment — a positive climb, some 8 m up (Sam, 2 Dec 2026: « rentre-le au bon moment »); the take-off's
      // own waits for 15 m)
      if (offAt >= 0 && !gearUp && (e.alt ?? 0) - end.elev > 8 && e.vs > 1.5) {
        gearUp = true;
        await app.js(`(() => { __bh.camera.gearDown = false; return 1; })()`);
        marks.push({ t, what: "the gear up" });
      }
      if ((e.ils === "rollout" || e.ils === "done" || e.landed) && downAt < 0 && phase === "touch") {
        downAt = t;
        marks.push({ t, what: "the touchdown" });
      }
      // (cut late — 48 m/s, ~2.5 s before the rotation —, the eye ~150 m ahead: run 5 on the mini cut at 28 m/s, its eye 110 m ahead
      // was passed 4 s before the rotation, the jet held far and small on a dark field)
      if (phase === "run" && (e.gs ?? 0) > 48) {
        phase = "pass";
        // (a long lens on the runway's edge ahead: the jet 40 % of the frame, blasting past as it rotates)
        await cut(t, "the run, a long lens on the runway's edge", {
          kind: "flyby",
          lead: 3,
          side: 35,
          up: 1.2,
          ground: true,
          fov: 30,
          frame: 0.4,
          shake: 0.08,
          preroll: 0,
          hold: 99,
          label: "the rotation, from the runway's edge",
        });
      } else if (phase === "pass" && offAt >= 0 && (e.alt ?? 0) - end.elev > BREAK_AT_M && (e.gs ?? 0) > BREAK_AT_MS) {
        phase = "break";
        // (a few metres up: the take-off's run let go, the gear up, the height held low, a break left on the afterburner — 75° of bank,
        // 90° of turn: toward the setting sun)
        const said = await app.js<string>(`(() => { const c = __bh.camera, m = c.jetModes;
          c.rwyRun = null; c.gearDown = false; m.alt = ${end.elev + BREAK_HOLD_M}; m.hdg = ${(end.hdg * Math.PI) / 180};
          c.jetCws.pitch = false; c.jetCws.roll = false; return c.breakStart("breakL"); })()`);
        console.log(`  ${said}`);
        marks.push({ t, what: "the break" });
        await cut(t, "the break, chased", {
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
          label: "the break: 75° of bank, the afterburner",
        });
      } else if (phase === "break" && t - at > 2.6) {
        phase = "ground";
        // (chased from under its tail, looking up: its belly and wings banked against the sky — v2's long lens from the ground saw it
        // against an empty sky; run 5's track from above held it small at the frame's edge over a dark field)
        await cut(t, "the break, from under its tail", {
          kind: "chase",
          back: 26,
          up: -5,
          bank: 0.6,
          lag: 0.3,
          ahead: 40,
          fov: 58,
          shake: 0.4,
          preroll: 0,
          hold: 99,
          label: "the break, from below",
        });
      } else if (phase === "ground" && t - at > 3) {
        phase = "side";
        await cut(t, "rolling out of the break", {
          kind: "track",
          side: -26,
          up: 4,
          along: [-30, 18],
          fov: 50,
          lag: 0.25,
          shake: 0.35,
          preroll: 0,
          hold: 99,
          label: "rolling out of the break, low",
        });
      } else if (phase === "side" && t - at > 3) {
        phase = "final";
        // (a cut in time: on the ILS 6 km out, its final flown stepped — not filmed — to FINAL_AT metres before the threshold)
        // (the take-off's run let go first, dry, the throttle back: run 3 cut while its climb still held full power — the ILS flown over
        // by its holds, 1 157 m and 200 m/s 219 m before the threshold, a missed approach filmed)
        const said = await app.js<string>(`(() => { const c = __bh.camera, D = Math.PI / 180, back = ${FINAL_FROM};
          c.rwyRun = null; c.brk = null; c.jetModes.bankMax = undefined; if (c.jetModes.ab) c.jetToggle("ab"); c.pilot.throttle = 0.45;
          const lat = ${end.lat} - Math.cos(${end.hdg} * D) * back / 111320, lon = ${end.lon} - Math.sin(${end.hdg} * D) * back / (111320 * Math.cos(${end.lat} * D));
          __bh.game.flyAt(lat, lon, Math.round((back + 300) * Math.tan(${end.glide} * D)), ${end.hdg}, 80);
          const s = c.ilsStart(${JSON.stringify(FIELD)}, { runway: ${JSON.stringify(end.id)} });
          c.gearDown = true; c.gearExt = 1; c.gearInit = true; __bh.fleet.fuel.f35 = 3000;
          return s; })()`);
        console.log(`  ${said}`);
        let e2 = await app.js<Ev>(EV);
        for (let k = 0; k < 60 && e2.d > FINAL_AT && !e2.landed; k++) {
          await app.js(`(() => { for (let i = 0; i < 90; i++) __bh.step(1 / 30); return 1; })()`);
          e2 = await app.js<Ev>(EV);
          await app.progress(
            "la finale (pas filmée)",
            `${e2.d.toFixed(0)} m du seuil · ${e2.alt?.toFixed(0)} m · ${e2.gs?.toFixed(0)} m/s · ${e2.ils}`,
          );
        }
        console.log(
          `  on the final: ${e2.d.toFixed(0)} m before the threshold, ${e2.alt?.toFixed(0)} m, ${e2.gs?.toFixed(0)} m/s, ${e2.ils}`,
        );
        // (on the slope, at an approach's speed, the ILS on its final — else no short final to film: said, not filmed)
        const slope = e2.d * Math.tan((end.glide * Math.PI) / 180);
        expect(e2.ils).toBe("final");
        expect(Math.abs((e2.alt ?? 0) - end.elev - slope)).toBeLessThan(60);
        expect(e2.gs ?? 0).toBeLessThan(95);
        phase = "head";
        // (head-on: a camera on the ground just past the threshold, a little off the axis — the jet down the slope at it, overhead)
        await cut(t, "short final, head-on", {
          kind: "flyby",
          lead: 8.4,
          side: -9,
          up: 1.5,
          ground: true,
          fov: 24,
          // (head-on its length is not seen — its span is: v2 held it at 0.28 of its 16 m, a speck)
          frame: 0.62,
          shake: 0.08,
          preroll: 0,
          hold: 99,
          label: "short final, head-on: the lights, overhead",
        });
      } else if (phase === "head" && e.d < 40) {
        phase = "cockpit";
        await cut(t, "the flare, the cockpit", {
          kind: "cockpit",
          yaw: 0,
          pitch: [-4, -2],
          fov: [60, 56],
          hold: 99,
          label: "the flare: the HUD",
        });
      } else if (phase === "cockpit" && t - at > 2.2) {
        phase = "touch";
        // (a long lens beside the touchdown zone: the jet 3 s away along its path, 40 % of the frame)
        await cut(t, "the touchdown, a long lens", {
          kind: "flyby",
          lead: 3,
          side: -55,
          up: 1.2,
          ground: true,
          fov: 24,
          frame: 0.4,
          shake: 0.08,
          preroll: 0,
          hold: 99,
          label: "the touchdown",
        });
      } else if (phase === "touch" && downAt >= 0 && t - downAt > 2.5) {
        phase = "rollout";
        await cut(t, "the rollout", {
          kind: "chase",
          back: 18,
          up: 2,
          bank: 0,
          lag: 0.3,
          ahead: 160,
          fov: 58,
          shake: 0.3,
          preroll: 0,
          hold: 99,
          label: "the rollout",
        });
      }
      if (Math.abs(t - Math.round(t)) > 1e-6) return;
      const c = await app.js<{ lost: string | null; animate: boolean }>(
        `(() => ({ lost: document.querySelector(".craft-lost")?.textContent ?? null, animate: !!__bh.settings.animate }))()`,
      );
      checks.push({ t, alt: e.alt, gs: e.gs, rwy: e.rwy, ils: e.ils, ...c });
      console.log(
        `  t ${t} s · ${e.alt?.toFixed(0)} m · ${e.gs?.toFixed(0)} m/s · take-off ${e.rwy ?? "—"} · ILS ${e.ils ?? "—"}${e.landed ? " · graded" : ""} · ${e.d.toFixed(0)} m · ${phase}${c.lost ? ` · LOST: ${c.lost}` : ""}`,
      );
    });
    for (const [i, f] of [0.06, 0.2, 0.32, 0.45, 0.6, 0.75, 0.9].map((x) => [x, Math.max(1, Math.round(x * SECONDS * D.fps))] as const))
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
    expect(cuts.frames).toBe(SECONDS * D.fps);
    for (const c of checks) {
      expect(c.lost).toBeNull();
      expect(c.animate).toBe(true);
    }
    expect(marks.some((m) => m.what === "off the runway")).toBe(true);
    expect(marks.some((m) => m.what === "the break")).toBe(true);
    expect(marks.some((m) => m.what === "the touchdown")).toBe(true);
    expect(cuts.dataWaits.filter((w: { gaveUp: boolean }) => w.gaveUp)).toEqual([]);
    expect(film).toBeTruthy();
    await app.stepDone(`${film} · ${cuts.renderMs.median} ms une image (médiane)`);
  }, 1_800_000);
});
