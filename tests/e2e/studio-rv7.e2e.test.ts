import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { J0_FIXED } from "./lib/j0-scene";
import { readPng } from "./lib/png";

// PLAN-RENDU-VIDEO-AAA RV7 — the player's path (Sam, D6): ● on the time bar, a flight, ● again, Render › Video › « a recording », its
// settings, the render. The F-35 over the Chamonix valley under its autopilot (altitude and speed held, asserted — E2E-VOLS rule 13),
// recorded for ~6 s from the time bar's real ● (a CDP click): the cockpit, then the chase view from ~2.5 s (a view change, replayed as
// played); the screen captured twice while it records (its recording clock read about each capture), ● again; the recording kept in the
// browser's store (listed). Then the render dialog opened by its toolbar button, HD 1280×720, the video section, « a recording », the
// latest, « Render video » clicked: the Studio films it — each frame its recorded state, waited for until complete —, the MP4 read
// back and probed (its frames: the recording's length × 24), the film's frames at the two capture times taken out (ffmpeg) and set by
// the screen's. Matched: each capture closer to the film's frame at its own time than to the other's (the views replayed at their
// moments: the cockpit's and the chase's differ widely). Board: docs/progress/rendu-video/rv7-enregistrement.jpg (screen while
// recording | film at that time, twice). The flight's drawing replayed in the trails' refactor (game/trail-replay.ts) is s3-replay's.
// Duration: ~3 min on this Mac.
// Done when: the recording is kept and listed, the film has its frames, none incomplete, and both captures match their film frames.

afterAll(stopServer);
const OUT = process.env.RV7_OUT ?? "remote-results/studio-rv7";
const BOARD = "docs/progress/rendu-video";
mkdirSync(OUT, { recursive: true });
mkdirSync(BOARD, { recursive: true });
const W = 1600;
const H = 900;
const FPS = 24;
/** the film's longest run [s]: past it, stopped and told */
const FILM_CAP_S = 300;

type Px = { width: number; height: number; channels: number; data: Uint8Array | Uint8ClampedArray };
const BW = 16;
const BH = 9;
const blocks = (p: Px) => {
  const out = new Float64Array(BW * BH * 3);
  const n = new Float64Array(BW * BH);
  for (let y = 0; y < p.height; y++)
    for (let x = 0; x < p.width; x++) {
      const b = Math.min(BH - 1, Math.floor((y * BH) / p.height)) * BW + Math.min(BW - 1, Math.floor((x * BW) / p.width));
      const i = (y * p.width + x) * p.channels;
      for (let c = 0; c < 3; c++) out[b * 3 + c]! += p.data[i + c]!;
      n[b]!++;
    }
  for (let b = 0; b < BW * BH; b++) for (let c = 0; c < 3; c++) out[b * 3 + c]! /= Math.max(n[b]!, 1);
  return out;
};
const diff = (a: Float64Array, b: Float64Array) => {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i]! - b[i]!);
  return +(sum / a.length).toFixed(2);
};

/** the autopilot's holds, the thrust applied, the height over the sea [m] and the speed [m/s] (E2E-VOLS rule 13) */
type Flight = { alt: number | null; spd: number | null; engine: number; seaAlt: number; speed: number };
const FLIGHT = `(() => { const c = __bh.camera; const g = c.geoNow();
  return { alt: c.jetModes.alt, spd: c.jetModes.spd, engine: c.pilot?.engineNow ?? 0, seaAlt: Math.round(g?.alt ?? 0),
    speed: Math.round(g?.speed ?? 0) }; })()`;

describe.skipIf(!E2E)("RV7 — ● in the game, then Render › a recording", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: W, height: H, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => app?.close());

  const ff = Bun.which("ffmpeg") ?? "/opt/homebrew/bin/ffmpeg";
  const fp = Bun.which("ffprobe") ?? "/opt/homebrew/bin/ffprobe";

  test("record a flight with a view change, film it, its frames match the screen at their times", async () => {
    app.steps([
      "la scène posée (F-35, Chamonix, 900 m sol)",
      "autopilote et autothrottle engagés",
      "● : l'enregistrement commence",
      "cockpit puis poursuite, deux captures",
      "● : l'enregistrement gardé",
      "Rendu › Vidéo › un enregistrement",
      "le film",
      "le fichier et les images aux instants des captures",
    ]);
    await app.scenario("RV7 · F-35 à Chamonix, ● puis Rendu");
    await app.step("la scène posée (F-35, Chamonix, 900 m sol)");
    await app.js(`(async () => { Object.assign(__bh.settings, ${J0_FIXED}); __bh.game.setDate("2026-07-10T16:40:00Z");
      for (let i = 0; i < 400 && __bh.fleet.active !== "f35"; i++) await new Promise((q) => setTimeout(q, 25));
      __bh.game.flyAt(45.89, 6.83, 900, 50, 170); __bh.freeze(true); __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset();
      for (let i = 0; i < 45; i++) __bh.step(1 / 30); __bh.camera.viewReset();
      Object.assign(__bh.settings, { earthRasterShading: "every", realtimeSubsampling: 1, dof: false, motionBlur: 0, lensFlare: 0 }); __bh.touch(); return 1; })()`);
    await app.dataSettled("RV7 Chamonix", { maxMs: 90_000 }).catch((e) => console.log(`  (not settled: ${String(e).slice(0, 160)})`));
    await app.settled(120_000);
    await app.stepDone("posée, données là");

    await app.step("autopilote et autothrottle engagés");
    // (placed again at the height asked — the data's wait held it frozen —, a few steps in the air, then the autopilot: E2E-VOLS §6)
    await app.js(`(() => { __bh.game.flyAt(45.89, 6.83, 900, 50, 170); for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), spd: 170 });
      __bh.freeze(false); return 1; })()`);
    await Bun.sleep(1500);
    const f0 = await app.js<Flight>(FLIGHT);
    console.log(`  flight before: ${JSON.stringify(f0)}`);
    expect(f0.alt).not.toBeNull();
    expect(f0.spd).not.toBeNull();
    expect(f0.engine).toBeGreaterThan(0);
    await app.stepDone(`AP ${f0.alt} m, ATHR ${f0.spd}, poussée ${f0.engine.toFixed(2)}`);

    await app.step("● : l'enregistrement commence");
    await app.click("[data-testid=time-record]");
    await app.waitFor("__bh.studio.rec.state().on", 5_000);
    await app.stepDone("● pressé : en cours");

    await app.step("cockpit puis poursuite, deux captures");
    const recT = () => app.js<number>("__bh.studio.rec.state().seconds");
    const capture = async (name: string) => {
      const a = await recT();
      await app.shot(`${OUT}/${name}.png`);
      const b = await recT();
      return { name, t: (a + b) / 2, span: b - a };
    };
    await app.waitFor("__bh.studio.rec.state().seconds > 1.2", 10_000);
    const c1 = await capture("screen-cockpit");
    await app.waitFor("__bh.studio.rec.state().seconds > 2.4", 10_000);
    await app.js(`(() => { __bh.settings.shipMount = "chase"; __bh.camera.viewReset(); return 1; })()`);
    await app.waitFor("__bh.studio.rec.state().seconds > 4.4", 10_000);
    const c2 = await capture("screen-chase");
    await app.waitFor("__bh.studio.rec.state().seconds > 6", 10_000);
    const f1 = await app.js<Flight>(FLIGHT);
    console.log(`  captures ${JSON.stringify([c1, c2])} · flight during: ${JSON.stringify(f1)}`);
    expect(f1.alt).not.toBeNull();
    expect(f1.engine).toBeGreaterThan(0);
    expect(Math.abs(f1.seaAlt - (f0.alt ?? 0))).toBeLessThan(200);
    await app.stepDone(`cockpit à ${c1.t.toFixed(2)} s, poursuite à ${c2.t.toFixed(2)} s · AP ${f1.alt} m, à ${f1.seaAlt} m`);

    await app.step("● : l'enregistrement gardé");
    await app.click("[data-testid=time-record]");
    await app.waitFor("!__bh.studio.rec.state().on && !!__bh.studio.rec.state().last", 10_000);
    await app.js("(__bh.freeze(true), 1)");
    const last = (await app.js<{ last: { id: string; seconds: number; frames: number } }>("__bh.studio.rec.state()")).last;
    const listed =
      await app.js<{ id: string; seconds: number; frames: number; craft: string | null; name: string }[]>("__bh.studio.rec.list()");
    console.log(`  recording ${JSON.stringify(last)} · listed: ${JSON.stringify(listed.slice(0, 3))}`);
    expect(listed[0]?.id).toBe(last.id);
    expect(listed[0]?.craft).toBe("f35");
    await app.stepDone(`${last.seconds.toFixed(2)} s, ${last.frames} images, gardé dans le navigateur (${listed[0]?.name})`);

    await app.step("Rendu › Vidéo › un enregistrement");
    await app.click("#btn-render");
    await app.waitFor(`!!document.getElementById("r-video")`, 5_000);
    const form = await app.js<{ shots: string[]; source: string; recs: number; to: string }>(`(async () => {
      const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("change")); };
      set("r-res", "HD 1280×720");
      const box = document.getElementById("r-video"); if (!box.open) box.querySelector("summary").click();
      for (let i = 0; i < 40 && !document.querySelector('#v-source option[value="recording"]:not([disabled])'); i++) await new Promise((q) => setTimeout(q, 50));
      set("v-source", "recording");
      return { shots: [...document.querySelectorAll("#v-source option")].map((o) => o.value + (o.disabled ? "×" : "")),
        source: document.getElementById("v-source").value, recs: document.querySelectorAll("#v-rec option").length,
        to: document.getElementById("v-to").value }; })()`);
    console.log(`  dialog ${JSON.stringify(form)}`);
    expect(form.source).toBe("recording");
    expect(form.recs).toBeGreaterThan(0);
    await app.click("#v-start");
    await app.stepDone(`« ${form.source} », ${form.recs} enregistrement(s), fin ${form.to} s, lancé`);

    await app.step("le film");
    const t0 = performance.now();
    let during = false;
    for (;;) {
      await Bun.sleep(1000);
      const st = await app.js<{ running: boolean; frame?: number; frames?: number } | null>("__bh.studio.state()");
      const done = await app.js<boolean>("!!__bh.studio.rec.lastVideo()");
      const s = (performance.now() - t0) / 1000;
      if (done) break;
      if (st?.running && !during) {
        during = true;
        await app.shot(`${OUT}/during.png`);
      }
      if (s > FILM_CAP_S) {
        await app.js("__bh.studio.stop()");
        throw new Error(`film not done in ${FILM_CAP_S} s (frame ${st?.frame ?? "?"})`);
      }
      await app.progress(`image ${(st?.frame ?? 0) + 1} / ${st?.frames ?? "?"} · ${s.toFixed(0)} / ${FILM_CAP_S} s`);
    }
    const v = await app.js<{ frames: number; seconds: number; width: number; height: number; fps: number; format: string; bytes: number }>(
      "__bh.studio.rec.lastVideo()",
    );
    const rep = await app.js<{
      running: boolean;
      wallS: number;
      summary: { median: number; p95: number; waited: number; incomplete: number; standIns: number; waits: Record<string, number> };
    }>("__bh.studio.state()");
    console.log(`  video ${JSON.stringify(v)} · studio ${JSON.stringify(rep?.summary ?? null)}`);
    await app.stepDone(
      `${v.frames} images ${v.width}×${v.height} en ${((performance.now() - t0) / 1000).toFixed(0)} s` +
        (rep?.summary ? ` · médiane ${rep.summary.median} ms, ${rep.summary.incomplete} incomplètes` : ""),
      v.frames === Math.round(last.seconds * FPS) || v.frames === Math.ceil(last.seconds * FPS),
    );

    await app.step("le fichier et les images aux instants des captures");
    const parts: Uint8Array[] = [];
    for (let off = 0; off < v.bytes; off += 4 << 20) {
      const b64 = await app.js<string>(`__bh.studio.rec.videoPart(${off}, ${4 << 20})`);
      parts.push(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    }
    const mp4 = `${OUT}/rv7.${v.format === "webm" ? "webm" : "mp4"}`;
    await Bun.write(mp4, new Blob(parts as BlobPart[]));
    const probe = Bun.spawnSync([
      fp,
      "-v",
      "error",
      "-count_frames",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=nb_read_frames,width,height,codec_name:format=duration",
      "-of",
      "json",
      mp4,
    ]);
    const pj = JSON.parse(probe.stdout.toString() || "{}") as {
      streams?: { nb_read_frames?: string; width?: number; height?: number; codec_name?: string }[];
      format?: { duration?: string };
    };
    const frames = Number(pj.streams?.[0]?.nb_read_frames ?? 0);
    const at = (c: { name: string; t: number }) => {
      const out = `${OUT}/film-${c.name}.png`;
      const k = Math.min(frames - 1, Math.round(c.t * FPS));
      Bun.spawnSync([ff, "-y", "-loglevel", "error", "-i", mp4, "-vf", `select=eq(n\\,${k})`, "-frames:v", "1", out]);
      return out;
    };
    const film1 = at(c1);
    const film2 = at(c2);
    const px = async (f: string) => blocks(readPng(new Uint8Array(await Bun.file(f).arrayBuffer())));
    const [s1, s2, g1, g2] = await Promise.all([`${OUT}/screen-cockpit.png`, `${OUT}/screen-chase.png`, film1, film2].map(px));
    const m = { cockpit: { own: diff(s1!, g1!), other: diff(s1!, g2!) }, chase: { own: diff(s2!, g2!), other: diff(s2!, g1!) } };
    const r = {
      recording: last,
      captures: [c1, c2],
      probe: {
        frames,
        codec: pj.streams?.[0]?.codec_name,
        s: Number(pj.format?.duration ?? 0),
        size: [pj.streams?.[0]?.width, pj.streams?.[0]?.height],
      },
      studio: rep?.summary ?? null,
      wallS: rep?.wallS ?? null,
      match: m,
      flight: [f0, f1],
      during,
    };
    await Bun.write(`${OUT}/rv7.json`, `${JSON.stringify(r, null, 1)}\n`);
    console.log(`  RV7 ${JSON.stringify(r)}`);
    const b = Bun.spawnSync([
      ff,
      "-y",
      "-loglevel",
      "error",
      "-i",
      `${OUT}/screen-cockpit.png`,
      "-i",
      film1,
      "-i",
      `${OUT}/screen-chase.png`,
      "-i",
      film2,
      "-filter_complex",
      "[0]scale=640:-2[a];[1]scale=640:-2[b];[2]scale=640:-2[c];[3]scale=640:-2[d];[a][b]hstack[t];[c][d]hstack[u];[t][u]vstack",
      "-q:v",
      "3",
      `${BOARD}/rv7-enregistrement.jpg`,
    ]);
    if (b.exitCode !== 0) console.log(`  (board: ffmpeg ${b.stderr.toString().slice(0, 200)})`);
    await app.stepDone(
      `${r.probe.codec} ${frames} images, ${r.probe.s.toFixed(2)} s · cockpit ${m.cockpit.own} (autre ${m.cockpit.other}) · poursuite ${m.chase.own} (autre ${m.chase.other})`,
      m.cockpit.own < m.cockpit.other && m.chase.own < m.chase.other,
    );
    expect(frames).toBe(v.frames);
    expect(rep?.summary?.incomplete ?? 0).toBe(0);
    expect(m.cockpit.own).toBeLessThan(m.cockpit.other);
    expect(m.chase.own).toBeLessThan(m.chase.other);
    await app.js(`(() => { document.querySelector("[data-testid=video-preview-close]")?.click(); return 1; })()`);
    expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
  }, 900_000);
});
