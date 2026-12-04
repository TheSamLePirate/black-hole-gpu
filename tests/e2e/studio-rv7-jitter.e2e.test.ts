import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { J0_FIXED } from "./lib/j0-scene";

// PLAN-RENDU-VIDEO-AAA RV7 — the film's camera is the recording's (Sam, 4 Dec: « les vidéos ne prennent pas le même vol… d'énormes
// jitter », « la caméra doit être la même »). A recording of a turn from the cockpit (F-35 at Chamonix under its autopilot, a 40°
// heading change), filmed by Render › Video; measured frame by frame — the recording's camera speed against its clock (the flight's
// steps), the film's camera as drawn (the Studio's sample of the view's pose) against the recording's at the same instant. Before the
// fixes of 4 Dec (the recording's clock the wall's at the capture, frames not drawn losing their step; whL — ℓ, our universe's place
// along the wormhole — taken for a constant: the view never interpolated) the film's speed went 84 / 168 / 250 m/s frame to frame (13–16 %
// variation) and stood a recorded frame off (3.5 m); after: 168.2 m/s, 0.08 %, 0.06 mm. Out: remote-results/rv7-jitter/probe.json.
// Duration: ~3 min on this Mac.
// Done when: the recording's and the film's camera speeds vary under 1 % and the film's camera is the recording's to a thousandth of a
// frame's motion, its angles to 1e-6°.

afterAll(stopServer);
const OUT = "remote-results/rv7-jitter";
mkdirSync(OUT, { recursive: true });

type Pose = Record<string, number>;
const DEG = Math.PI / 180;
const pos = (p: Pose): [number, number, number] => {
  const r = p.distance!,
    th = p.inclination! * DEG,
    ph = p.azimuth! * DEG;
  return [r * Math.sin(th) * Math.cos(ph), r * Math.sin(th) * Math.sin(ph), r * Math.cos(th)];
};
const dist = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const cv = (xs: number[]) => {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
  return { mean: m, sd, cv: sd / Math.abs(m || 1) };
};

describe.skipIf(!E2E)("RV7 — the film's camera is the recording's", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 900, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => app?.close());

  test("record a turn, film it, compare frame by frame", async () => {
    app.steps(["la scène posée", "AP engagé", "enregistrement d'un virage (5 s)", "le film", "la mesure"]);
    await app.scenario("RV7 sonde · virage du F-35, l'enregistrement contre le film");
    await app.step("la scène posée");
    await app.js(`(async () => { Object.assign(__bh.settings, ${J0_FIXED}); __bh.game.setDate("2026-07-10T16:40:00Z");
      for (let i = 0; i < 400 && __bh.fleet.active !== "f35"; i++) await new Promise((q) => setTimeout(q, 25));
      __bh.game.flyAt(45.89, 6.83, 900, 50, 170); __bh.freeze(true); __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset();
      for (let i = 0; i < 45; i++) __bh.step(1 / 30); __bh.camera.viewReset(); __bh.touch(); return 1; })()`);
    await app.dataSettled("RV7 probe", { maxMs: 90_000 }).catch((e) => console.log(`  (not settled: ${String(e).slice(0, 160)})`));
    await app.settled(120_000);
    await app.stepDone("posée");

    await app.step("AP engagé");
    await app.js(`(() => { __bh.game.flyAt(45.89, 6.83, 900, 50, 170); for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), spd: 170 }); __bh.freeze(false); return 1; })()`);
    await Bun.sleep(1500);
    const f0 = await app.js<{ alt: number | null; spd: number | null; engine: number }>(
      `(() => { const c = __bh.camera; return { alt: c.jetModes.alt, spd: c.jetModes.spd, engine: c.pilot?.engineNow ?? 0 }; })()`,
    );
    expect(f0.alt).not.toBeNull();
    expect(f0.engine).toBeGreaterThan(0);
    await app.stepDone(`AP ${f0.alt} m, ATHR ${f0.spd}`);

    await app.step("enregistrement d'un virage (5 s)");
    await app.click("[data-testid=time-record]");
    await app.waitFor("__bh.studio.rec.state().on", 5_000);
    await app.js(
      `(() => { const c = __bh.camera; c.apSet({ hdg: (c.attitudeNow().heading + 40 * Math.PI / 180) % (2 * Math.PI) }); return 1; })()`,
    );
    await app.waitFor("__bh.studio.rec.state().seconds > 5", 15_000);
    await app.click("[data-testid=time-record]");
    await app.waitFor("!__bh.studio.rec.state().on && !!__bh.studio.rec.state().last", 10_000);
    await app.js("(__bh.freeze(true), 1)");
    // (the recording's frames from the browser's store: each frame's clock, the scene's time, the view's pose as recorded)
    const rec = await app.js<{ t: number; time: number; p: Pose }[]>(`(async () => {
      const id = __bh.studio.rec.state().last.id;
      const db = await new Promise((q, j) => { const r = indexedDB.open("kerr-studio"); r.onsuccess = () => q(r.result); r.onerror = () => j(r.error); });
      const frames = await new Promise((q) => { const r = db.transaction("frames").objectStore("frames").get(id); r.onsuccess = () => q(r.result); });
      db.close(); const s = {}; const K = ["distance", "inclination", "azimuth", "yaw", "pitch", "roll", "fov", "anchor", "whL", "motion", "rotation", "shipMount"];
      return frames.map((f) => { Object.assign(s, f.set); const p = {}; for (const k of K) p[k] = s[k]; return { t: f.t, time: f.time, p }; }); })()`);
    await app.stepDone(`${rec.length} images, ${rec.at(-1)!.t.toFixed(2)} s`);

    await app.step("le film");
    await app.click("#btn-render");
    await app.waitFor(`!!document.getElementById("r-video")`, 5_000);
    await app.js(`(async () => {
      const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("change")); };
      set("r-res", "HD 1280×720"); const box = document.getElementById("r-video"); if (!box.open) box.querySelector("summary").click();
      for (let i = 0; i < 40 && !document.querySelector('#v-source option[value="recording"]:not([disabled])'); i++) await new Promise((q) => setTimeout(q, 50));
      set("v-source", "recording"); return 1; })()`);
    await app.click("#v-start");
    const t0 = performance.now();
    while (!(await app.js<boolean>("!!__bh.studio.rec.lastVideo()"))) {
      await Bun.sleep(1000);
      const s = (performance.now() - t0) / 1000;
      if (s > 300) throw new Error("film not done in 300 s");
      const st = await app.js<{ frame?: number; frames?: number } | null>("__bh.studio.state()");
      await app.progress(`image ${(st?.frame ?? 0) + 1} / ${st?.frames ?? "?"} · ${s.toFixed(0)} / 300 s`);
    }
    const log = (await app.js<{ log: { i: number; at: Pose | null }[] }>("__bh.studio.state()")).log;
    await app.stepDone(`${log.length} images`);

    await app.step("la mesure");
    // (the recording: its camera's speed between frames, on its clock; the scene's time against it)
    const recSpeed: { t: number; v: number }[] = [];
    const ratio: number[] = [];
    for (let k = 1; k < rec.length; k++) {
      const dt = rec[k]!.t - rec[k - 1]!.t;
      if (dt <= 0) continue;
      recSpeed.push({ t: rec[k]!.t, v: dist(pos(rec[k]!.p), pos(rec[k - 1]!.p)) / dt });
      ratio.push((rec[k]!.time - rec[k - 1]!.time) / dt);
    }
    // (the film: its camera's speed between frames at 1/24 s; against the recording's pose at its instant)
    const fps = 24;
    const at = (t: number) => {
      let i = 0;
      while (i + 1 < rec.length && rec[i + 1]!.t <= t) i++;
      const a = rec[i]!,
        b = rec[Math.min(i + 1, rec.length - 1)]!;
      const u = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
      const p: Pose = {};
      for (const k of Object.keys(a.p)) p[k] = a.p[k]! + (b.p[k]! - a.p[k]!) * u;
      return p;
    };
    const filmSpeed: { t: number; v: number }[] = [];
    const off: {
      t: number;
      m: number;
      deg: number;
      recT: number | null;
      set: number | null;
      frame: number;
      wrote: number | null;
      now: number | null;
      wroteVsRec: number | null;
    }[] = [];
    for (let k = 0; k < log.length; k++) {
      const p = log[k]!.at;
      if (!p) continue;
      const t = k / fps;
      const e = at(t);
      // (what the playback set for that frame, against what was drawn: the drawn pose one set at another time?)
      const es = p.recT !== undefined ? at(p.recT) : null;
      off.push({
        t,
        m: dist(pos(p), pos(e)),
        deg: Math.max(Math.abs(p.yaw! - e.yaw!), Math.abs(p.pitch! - e.pitch!), Math.abs(p.roll! - e.roll!)),
        recT: p.recT ?? null,
        // (what the playback wrote, what the settings hold at the measure — against the drawn pose)
        wrote: p.setD !== undefined ? dist(pos(p), pos({ distance: p.setD!, inclination: p.setI!, azimuth: p.setA! })) : null,
        now: p.nowD !== undefined ? dist(pos(p), pos({ distance: p.nowD!, inclination: p.nowI!, azimuth: p.nowA! })) : null,
        wroteVsRec: es && p.setD !== undefined ? dist(pos(es), pos({ distance: p.setD!, inclination: p.setI!, azimuth: p.setA! })) : null,
        set: es ? dist(pos(p), pos(es)) : null,
        frame: p.frame!,
      });
      const q = log[k - 1]?.at;
      if (q) filmSpeed.push({ t, v: dist(pos(p), pos(q)) * fps });
    }
    const r = {
      recording: { frames: rec.length, seconds: rec.at(-1)!.t, speed: cv(recSpeed.map((x) => x.v)), timeRatio: cv(ratio) },
      film: { frames: log.length, sampled: off.length, speed: cv(filmSpeed.map((x) => x.v)) },
      offset: { maxM: Math.max(...off.map((x) => x.m)), meanM: cv(off.map((x) => x.m)).mean, maxDeg: Math.max(...off.map((x) => x.deg)) },
      series: { recSpeed, filmSpeed, off },
      raw: { rec, log: log.map((x) => x.at) },
      units: "distance in the settings' unit (M) — speeds per second",
    };
    await Bun.write(`${OUT}/probe.json`, `${JSON.stringify(r, null, 1)}\n`);
    console.log(`  PROBE ${JSON.stringify({ ...r, series: undefined })}`);
    // (a frame's motion in the film: the recording's mean speed over the film's rate — the offset's yardstick, in the settings' unit)
    const step = r.recording.speed.mean / fps;
    const ok = r.recording.speed.cv < 0.01 && r.film.speed.cv < 0.01 && r.offset.maxM < step * 1e-3 && r.offset.maxDeg < 1e-6;
    await app.stepDone(
      `enregistrement : vitesse CV ${(r.recording.speed.cv * 100).toFixed(2)} % · film : vitesse CV ${(r.film.speed.cv * 100).toFixed(2)} % · écart max ${(r.offset.maxM / step).toExponential(1)} image, ${r.offset.maxDeg.toExponential(1)}°`,
      ok,
    );
    expect(r.recording.speed.cv).toBeLessThan(0.01);
    expect(r.film.speed.cv).toBeLessThan(0.01);
    expect(r.offset.maxM).toBeLessThan(step * 1e-3);
    expect(r.offset.maxDeg).toBeLessThan(1e-6);
  }, 900_000);
});
