import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { readPng } from "./lib/png";

// A launch filmed and heard in the game (PLAN-NAVETTE N6e; src/launch/cameras.ts, src/launch/sound.ts, src/controller/launchcine.ts) —
// class: contract. By the card's own key, the launch's cameras take the view and cut on the count then on the climb: the deck under the
// water, under the engines, the lift-off from the water tower, the roll, the beach, Mach 1 and its ring of vapour, the tank's camera, the
// boosters let go by their motors, the Earth's limb. And its sound on Chrome's own audio graph, in real time, from 1.7 km: nothing while
// the engines already burn, their roar five seconds late, the boosters' five seconds after they are lit.
// What it learns: passing, each camera at its time with the vehicle on the image, the sound late by its way; failing, which one.
// Shots and report.json (each camera, the sound's level by the count) in LAUNCH_CAMS_OUT (remote-results/launch-cameras).
// Steps: 1 le son en temps réel · 2 la carte · 3 le compte · 4 la montée · 5 la nuit, couvert. Duration: ~1 min 30 on
// the M1 Max.

const OUT = process.env.LAUNCH_CAMS_OUT ?? "remote-results/launch-cameras";
const COUNT: [t: number, cam: string][] = [
  [-14, "deck"],
  [-9, "nozzles"],
  [-1.5, "cabin"],
  [1.2, "liftoff"],
];
const CLIMB: [t: number, cam: string][] = [
  [5.5, "tower"],
  [12, "roll"],
  [34, "beach"],
  [49, "sonic"],
  [65, "tank"],
  [124.4, "apart"],
  [160, "limb"],
];
interface Now {
  cam: string | null;
  fov: number;
  mach: number;
  lag: number;
  dist: number;
  heard: number;
  collar: number;
  kicks: number;
}

describe.skipIf(!E2E)("a launch's cameras and its sound", () => {
  let app: App;
  const report: { shots: (Now & { t: number })[]; sound: [t: number, dB: number, lag: number][] } = { shots: [], sound: [] };
  const to = (t: number) =>
    app.js(`(async () => { const c = __bh.camera, T = () => c.ascent ? c.ascent.t : (c.pads.count?.t ?? 0);
      const frame = () => new Promise((r) => requestAnimationFrame(r)); let i = 0;
      while (T() < ${t} - 0.5) { __bh.step(1 / 30); if (i++ % 45 === 44) await frame(); }
      while (T() < ${t}) { __bh.step(1 / 30); await frame(); } return 1; })()`);
  const shot = async (t: number, cam: string) => {
    await to(t);
    await app.settled(2500).catch(() => {});
    const n = await app.js<Now>(`(() => { const c = __bh.camera, A = c.pads.air.now, I = c.pads.fx?.fx.input;
      return { cam: __bh.game.pad().camera?.id ?? null, fov: +(c.cineFov ?? 0).toFixed(1), mach: +(c.airFlight.last?.out.mach ?? 0).toFixed(2),
        lag: +(A?.lag ?? 0).toFixed(1), dist: Math.round(A?.dist ?? 0), heard: +((A?.srb ?? 0) + (A?.ssme ?? 0)).toFixed(2),
        collar: Math.max(0, ...(I?.collars ?? []).map((k) => k.level)), kicks: (I?.flames ?? []).filter((f) => f.kind === "sep").length }; })()`);
    await app.shot(`${OUT}/${String(report.shots.length + 1).padStart(2, "0")}-${cam}.png`);
    report.shots.push({ t, ...n });
    console.log(`    T${t < 0 ? "−" : "+"}${Math.abs(t)} ${JSON.stringify(n)}`);
    expect(n.cam).toBe(cam);
    return n;
  };
  const sane = async () => expect(await app.js<unknown[]>("new Promise((r) => setTimeout(() => r(__bh.mixer.check()), 250))")).toEqual([]);

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    app = await App.boot({
      hash: `scene=${encodeURIComponent("Kennedy: the Space Shuttle on launch pad 39A")}`,
      lang: "fr",
      width: 1440,
      height: 810,
      tiles: true,
    });
    app.steps(["le son en temps réel", "la carte", "le compte", "la montée", "la nuit, couvert"]);
    await app.waitFor(
      `__bh.camera.pads.on && ["lc39-base", "shuttle-tank", "shuttle-srb"].every((k) => __bh.renderer.ship.meshes[k])`,
      90_000,
    );
    await app.js(`(() => { __bh.settings.subtitles = false; __bh.settings.voice = false; return 1; })()`);
    await app.press("KeyT");
    await app.press("KeyT");
    await app.waitFor(`__sound.ctx?.state === "running"`, 10_000);
    await app.settled(60_000).catch(() => {});
  }, 200_000);
  afterAll(() => {
    writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
    app?.close();
    stopServer();
  });

  test("from 1.7 km, in real time: silent while it burns, then the engines, then the boosters, each five seconds late", async () => {
    await app.step("le son en temps réel");
    await app.js(`(() => { const c = __bh.camera; __bh.freeze(true); __bh.game.pad("start", { from: 31 });
      __bh.settings.shipMount = "free"; c.pads.eye = { from: [1250, 1150, 6], at: [0, 0, 70] }; __bh.refresh(); return 1; })()`);
    await to(-10);
    // (the count let run: what the engines' channel gives, against the count's clock)
    report.sound = await app.js(`(async () => { const c = __bh.camera, T = () => c.ascent ? c.ascent.t : (c.pads.count?.t ?? -99), out = [];
      __bh.freeze(false); const t0 = performance.now();
      while (T() < 9 && performance.now() - t0 < 45000) { out.push([+T().toFixed(2), +Math.max(__sound.busLevels().engine ?? -200, -200).toFixed(1), +(c.pads.air.now?.lag ?? 0).toFixed(2)]);
        await new Promise((r) => setTimeout(r, 60)); }
      __bh.freeze(true); return out; })()`);
    const loud = (a: number, b: number) => {
      const v = report.sound.filter(([t]) => t >= a && t < b).map((x) => x[1]);
      expect(v.length).toBeGreaterThan(4);
      return v.sort((x, y) => x - y)[v.length >> 1]!;
    };
    // (lit from T−6.6 s, heard from T−1.6 s; the boosters lit at T0, heard at T+5)
    const [before, burning, engines, boosters] = [loud(-10, -7), loud(-6, -2.2), loud(0, 4.4), loud(6, 9)];
    console.log(
      `    le canal des moteurs : ${before} dB avant, ${burning} allumés pas encore entendus, ${engines} les moteurs, ${boosters} les boosters`,
    );
    await app.shot(`${OUT}/00-son.png`);
    expect(burning).toBeLessThan(before + 6);
    expect(engines).toBeGreaterThan(burning + 20);
    expect(boosters).toBeGreaterThan(engines + 2);
    await sane();
  }, 90_000);

  test("by the card's key: the launch's cameras, off again, on again", async () => {
    await app.step("la carte");
    await app.js(`(() => { const c = __bh.camera; c.pads.eye = null; __bh.settings.shipMount = "around"; c.padPlace("lc39a"); __bh.step(1 / 30);
      __bh.game.pad("start", { from: 31 }); __bh.step(1 / 30); __bh.refresh(); return 1; })()`);
    // (a click is dealt with after the protocol's answer: waited for)
    const cam = (id: string | null) =>
      app.waitFor(`(__bh.step(1 / 30), (__bh.game.pad().camera?.id ?? null) === ${JSON.stringify(id)})`, 5000);
    await cam(null);
    // (the card come back from the climb to the count: clicked while it changed, on kerr-mini, the press went with the key it was on)
    await app.waitFor(
      `/^T[-−]/.test(document.querySelector(".pad-clock")?.textContent ?? "") && !!document.querySelector("[data-testid=pad-hold]")`,
      5000,
    );
    for (const id of ["wide", null, "wide"]) {
      await app.click("[data-testid=pad-cameras]");
      await cam(id);
    }
    await app.js(`(() => { document.body.classList.add("hide-ui"); return 1; })()`);
  }, 60_000);

  test("the count, cut by cut", async () => {
    await app.step("le compte");
    for (const [t, cam] of COUNT) await shot(t, cam);
    await sane();
  }, 90_000);

  test("the climb: the beach fourteen seconds late, the ring at Mach 1, the boosters pushed off", async () => {
    await app.step("la montée");
    const got: Record<string, Now> = {};
    for (const [t, cam] of CLIMB) got[cam] = await shot(t, cam);
    expect(got.beach!.lag).toBeGreaterThan(12);
    expect(got.sonic!.collar).toBeGreaterThan(0.2);
    expect(got.tank!.collar).toBe(0);
    expect(got.apart!.kicks).toBe(4);
    expect(got.limb!.kicks).toBe(0);
  }, 150_000);

  test("by night under a closed sky: the beach's camera for the blind helicopter's, the clouds lit by the flames", async () => {
    await app.step("la nuit, couvert");
    await app.js(`(() => { __bh.settings.shipMount = "around"; __bh.game.setDate("2011-07-09T02:30:00Z"); __bh.camera.padPlace("lc39a");
      __bh.settings.weather = "overcast"; __bh.step(1 / 30); __bh.refresh(); __bh.game.pad("start", { from: 31 }); __bh.game.pad("cameras"); return 1; })()`);
    const n = await shot(17.5, "beach");
    expect(n.heard).toBeLessThan(0.5);
    // (its witness: the same instant without the launch's effects — the clouds' place black)
    const lit = async (file: string) => {
      const P = readPng(new Uint8Array(await Bun.file(`${OUT}/${file}.png`).arrayBuffer()));
      let s = 0,
        k = 0;
      for (let j = Math.floor(P.height * 0.2); j < P.height * 0.3; j += 3)
        for (let i = Math.floor(P.width * 0.56); i < P.width * 0.76; i += 3, k++) s += P.data[(j * P.width + i) * P.channels]!;
      return s / k;
    };
    const on = await lit("12-beach");
    await app.js(`(async () => { __bh.renderer.launchFxOff = true; __bh.touch();
      for (let i = 0; i < 20; i++) await new Promise((r) => requestAnimationFrame(r)); return 1; })()`);
    await app.shot(`${OUT}/12-beach-sans.png`);
    const off = await lit("12-beach-sans");
    await app.js(`(() => { __bh.renderer.launchFxOff = false; return 1; })()`);
    console.log(`    les nuages : ${on.toFixed(0)} éclairés, ${off.toFixed(0)} sans les flammes`);
    expect(on).toBeGreaterThan(off + 25);
    expect(app.cdp.errors).toEqual([]);
  }, 90_000);
});
