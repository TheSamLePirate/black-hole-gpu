import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { J0_FIXED } from "./lib/j0-scene";

// PLAN-RENDU-VIDEO-AAA RV4 — a film's sound: the game's sound taped with each recorded frame, played back offline at the render, written as
// AAC in the MP4. The F-35 over the Chamonix valley under its altitude hold and autothrottle (asserted — E2E-VOLS rule 13), recorded for
// ~7 s from the time bar's real ● in the cockpit; at ~3.5 s the autothrottle let go and the throttle pushed to full (the engines' sound
// changes there). Then Render › Video › « a recording », HD 1280×720, « The game's sound » checked, the film made; read back, probed
// (ffprobe: an AAC stream as long as the picture), decoded (ffmpeg → f32 mono 48 kHz): its level (not silent, not clipped) and its
// envelope every 0.1 s — louder after the throttle step than before, its rise near the step's time. A second film of [2, 5] s of the
// same recording (a draft): 3 s of sound, heard from its first instant (the engines' state before the cut set at 0). A third, the Studio
// from now (no recording, 1 s): its sound taped as it is stepped. No fade-in at a film's start (the offline engine pre-rolled 1 s: its
// first 0.1 s within 4 dB of the next half second — before it, −53 dBFS rising to −27 over 0.6 s). Last, the sync witness
// (`__bh.studio.syncProbe`): white frames at 1 s and 2 s, 1 kHz beeps at 1.000 s and 2.050 s, the beeps' onsets found in the decoded
// sound against the white frames' times — the first ~0 (the sync), the second ~+50 ms (the measure sees an offset).
// Envelope and figures: remote-results/studio-rv4/rv4.json.
// Duration: ~3 min on this Mac.
// Done when: the three films have their AAC track at their length, not silent, without a fade-in, the first one louder after the
// step, and the sync witness reads 0 ± 1 frame and +50 ± 10 ms.

afterAll(stopServer);
const OUT = process.env.RV4_OUT ?? "remote-results/studio-rv4";
mkdirSync(OUT, { recursive: true });
const W = 1600;
const H = 900;
/** a film's longest run [s]: past it, stopped and told */
const FILM_CAP_S = 300;

/** the autopilot's holds, the thrust applied, the height over the sea [m] and the speed [m/s] (E2E-VOLS rule 13) */
type Flight = { alt: number | null; spd: number | null; engine: number; throttle: number; seaAlt: number; speed: number };
const FLIGHT = `(() => { const c = __bh.camera; const g = c.geoNow();
  return { alt: c.jetModes.alt, spd: c.jetModes.spd, engine: c.pilot?.engineNow ?? 0, throttle: c.pilot?.throttle ?? 0,
    seaAlt: Math.round(g?.alt ?? 0), speed: Math.round(g?.speed ?? 0) }; })()`;

type Sound = {
  seconds: number;
  peakDb: number;
  rmsDb: number;
  calls: number;
  firstUs: number | null;
  codec: string;
  renderMs: number;
} | null;
type Video = { name: string; frames: number; seconds: number; width: number; height: number; fps: number; format: string; bytes: number };

describe.skipIf(!E2E)("RV4 — a film's sound", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: W, height: H, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
  }, 300_000);
  afterAll(() => app?.close());

  const ff = Bun.which("ffmpeg") ?? "/opt/homebrew/bin/ffmpeg";
  const fp = Bun.which("ffprobe") ?? "/opt/homebrew/bin/ffprobe";

  /** the film made by the dialog, waited for (a new name), its figures with its sound's, its file read back */
  const film = async (prev: string | null, file: string) => {
    const t0 = performance.now();
    for (;;) {
      await Bun.sleep(1000);
      const v = await app.js<Video | null>("__bh.studio.rec.lastVideo()");
      if (v && v.name !== prev) break;
      const st = await app.js<{ running: boolean; frame?: number; frames?: number } | null>("__bh.studio.state()");
      const s = (performance.now() - t0) / 1000;
      if (s > FILM_CAP_S) {
        await app.js("__bh.studio.stop()");
        throw new Error(`film not done in ${FILM_CAP_S} s (frame ${st?.frame ?? "?"})`);
      }
      await app.progress(`image ${(st?.frame ?? 0) + 1} / ${st?.frames ?? "?"} · ${s.toFixed(0)} / ${FILM_CAP_S} s`);
    }
    const v = await app.js<Video & { sound: Sound; soundError: string | null }>("__bh.studio.rec.lastVideo()");
    const parts: Uint8Array[] = [];
    for (let off = 0; off < v.bytes; off += 4 << 20) {
      const b64 = await app.js<string>(`__bh.studio.rec.videoPart(${off}, ${4 << 20})`);
      parts.push(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    }
    await Bun.write(file, new Blob(parts as BlobPart[]));
    await app.js(`(() => { document.querySelector("[data-testid=video-preview-close]")?.click(); return 1; })()`);
    return { ...v, wallS: (performance.now() - t0) / 1000 };
  };

  /** ffprobe's streams: the picture's and the sound's codec and duration */
  const probe = (file: string) => {
    const p = Bun.spawnSync([
      fp,
      "-v",
      "error",
      "-show_entries",
      "stream=codec_type,codec_name,duration,sample_rate,channels:format=duration",
      "-of",
      "json",
      file,
    ]);
    const j = JSON.parse(p.stdout.toString() || "{}") as {
      streams?: { codec_type: string; codec_name: string; duration?: string; sample_rate?: string; channels?: number }[];
      format?: { duration?: string };
    };
    const v = j.streams?.find((s) => s.codec_type === "video");
    const a = j.streams?.find((s) => s.codec_type === "audio");
    return {
      video: v ? { codec: v.codec_name, s: Number(v.duration ?? 0) } : null,
      audio: a ? { codec: a.codec_name, s: Number(a.duration ?? 0), rate: Number(a.sample_rate ?? 0), channels: a.channels ?? 0 } : null,
      err: p.stderr.toString().slice(0, 300),
    };
  };

  /** the sound decoded (mono f32 48 kHz): its RMS every 0.1 s [dBFS], its peak */
  const envelope = (file: string) => {
    const d = Bun.spawnSync([ff, "-v", "error", "-i", file, "-vn", "-ac", "1", "-ar", "48000", "-f", "f32le", "-"]);
    const b = d.stdout;
    const x = new Float32Array(b.buffer, b.byteOffset, Math.floor(b.byteLength / 4));
    const win = 4800;
    const env: number[] = [];
    let peak = 0;
    for (let k = 0; k + win <= x.length; k += win) {
      let e = 0;
      for (let i = k; i < k + win; i++) {
        e += x[i]! * x[i]!;
        peak = Math.max(peak, Math.abs(x[i]!));
      }
      env.push(+(10 * Math.log10(e / win + 1e-20)).toFixed(2));
    }
    return { env, peakDb: +(20 * Math.log10(peak + 1e-20)).toFixed(2), samples: x.length };
  };
  const meanDb = (env: number[], a: number, b: number) => {
    const s = env.slice(Math.max(0, Math.round(a * 10)), Math.round(b * 10)).map((d) => 10 ** (d / 10));
    return s.length ? +(10 * Math.log10(s.reduce((p, q) => p + q, 0) / s.length)).toFixed(2) : Number.NaN;
  };

  test("record with a throttle step, film it with its sound; a cut of it; the Studio from now", async () => {
    app.steps([
      "la scène posée (F-35, Chamonix, 900 m sol)",
      "autopilote et autothrottle engagés",
      "● : 7 s enregistrées, plein gaz à ~3,5 s",
      "Rendu › Vidéo › l'enregistrement, son du jeu coché",
      "le film et son son (ffprobe, enveloppe)",
      "un extrait de 2 à 5 s (brouillon)",
      "le Studio à partir de maintenant (1 s)",
      "le témoin de synchro (bips à 1,000 et 2,050 s)",
    ]);
    await app.scenario("RV4 · F-35 à Chamonix, le son d'un film");
    await app.step("la scène posée (F-35, Chamonix, 900 m sol)");
    await app.js(`(async () => { Object.assign(__bh.settings, ${J0_FIXED}); __bh.game.setDate("2026-07-10T16:40:00Z");
      for (let i = 0; i < 400 && __bh.fleet.active !== "f35"; i++) await new Promise((q) => setTimeout(q, 25));
      __bh.game.flyAt(45.89, 6.83, 900, 50, 170); __bh.freeze(true); __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset();
      for (let i = 0; i < 45; i++) __bh.step(1 / 30); __bh.camera.viewReset();
      Object.assign(__bh.settings, { earthRasterShading: "every", realtimeSubsampling: 1, dof: false, motionBlur: 0, lensFlare: 0 }); __bh.touch(); return 1; })()`);
    await app.dataSettled("RV4 Chamonix", { maxMs: 90_000 }).catch((e) => console.log(`  (not settled: ${String(e).slice(0, 160)})`));
    await app.settled(120_000);
    await app.stepDone("posée, données là");

    await app.step("autopilote et autothrottle engagés");
    await app.js(`(() => { __bh.game.flyAt(45.89, 6.83, 900, 50, 170); for (let i = 0; i < 10; i++) __bh.step(1 / 30);
      const c = __bh.camera; c.apSet({ ap: true, athr: true, alt: Math.round(c.geoNow().alt), spd: 170 });
      __bh.freeze(false); return 1; })()`);
    await Bun.sleep(1500);
    const f0 = await app.js<Flight>(FLIGHT);
    console.log(`  flight before: ${JSON.stringify(f0)}`);
    expect(f0.alt).not.toBeNull();
    expect(f0.spd).not.toBeNull();
    expect(f0.engine).toBeGreaterThan(0);
    await app.stepDone(`AP ${f0.alt} m, ATHR ${f0.spd}, manette ${f0.throttle.toFixed(2)}`);

    await app.step("● : 7 s enregistrées, plein gaz à ~3,5 s");
    await app.click("[data-testid=time-record]");
    await app.waitFor("__bh.studio.rec.state().on", 5_000);
    await app.waitFor("__bh.studio.rec.state().seconds > 3.5", 10_000);
    const stepT = await app.js<number>(`(() => { const c = __bh.camera; c.apSet({ athr: false }); c.pilot.throttle = 1;
      return __bh.studio.rec.state().seconds; })()`);
    await app.waitFor("__bh.studio.rec.state().seconds > 7", 10_000);
    const f1 = await app.js<Flight>(FLIGHT);
    await app.click("[data-testid=time-record]");
    await app.waitFor("!__bh.studio.rec.state().on && !!__bh.studio.rec.state().last", 10_000);
    await app.js("(__bh.freeze(true), 1)");
    const last = (await app.js<{ last: { id: string; seconds: number; frames: number; soundCalls: number } }>("__bh.studio.rec.state()"))
      .last;
    console.log(`  step at ${stepT.toFixed(2)} s · flight after: ${JSON.stringify(f1)} · recording ${JSON.stringify(last)}`);
    expect(f1.alt).not.toBeNull();
    expect(f1.throttle).toBeGreaterThan(0.95);
    expect(Math.abs(f1.seaAlt - (f0.alt ?? 0))).toBeLessThan(200);
    expect(last.soundCalls).toBeGreaterThan(last.frames);
    await app.stepDone(
      `${last.seconds.toFixed(2)} s, ${last.frames} images, ${last.soundCalls} appels au son · plein gaz à ${stepT.toFixed(2)} s (manette ${f1.throttle.toFixed(2)}, AP ${f1.alt} m)`,
    );

    await app.step("Rendu › Vidéo › l'enregistrement, son du jeu coché");
    await app.click("#btn-render");
    await app.waitFor(`!!document.getElementById("r-video")`, 5_000);
    const form = await app.js<{ source: string; recs: number; sound: boolean }>(`(async () => {
      const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event("change")); };
      set("r-res", "HD 1280×720");
      const box = document.getElementById("r-video"); if (!box.open) box.querySelector("summary").click();
      for (let i = 0; i < 40 && !document.querySelector('#v-source option[value="recording"]:not([disabled])'); i++) await new Promise((q) => setTimeout(q, 50));
      set("v-source", "recording");
      return { source: document.getElementById("v-source").value, recs: document.querySelectorAll("#v-rec option").length,
        sound: document.querySelector("[data-testid=video-sound]").checked }; })()`);
    console.log(`  dialog ${JSON.stringify(form)}`);
    expect(form.source).toBe("recording");
    expect(form.sound).toBe(true);
    await app.click("#v-start");
    await app.stepDone(`« ${form.source} », son coché : ${form.sound}, lancé`);

    await app.step("le film et son son (ffprobe, enveloppe)");
    const v1 = await film(null, `${OUT}/rv4.mp4`);
    const p1 = probe(`${OUT}/rv4.mp4`);
    const e1 = envelope(`${OUT}/rv4.mp4`);
    const before = meanDb(e1.env, 0.5, stepT - 0.2);
    const after = meanDb(e1.env, stepT + 1.5, last.seconds - 0.2);
    // (the step's rise: the first 0.1 s window past the step's time half-way between the two levels, in dB)
    const mid = (before + after) / 2;
    const riseK = e1.env.findIndex((d, k) => k / 10 >= stepT - 0.5 && d > mid);
    const rise = riseK >= 0 ? +(riseK / 10 - stepT).toFixed(2) : null;
    console.log(
      `  film ${JSON.stringify({ ...v1, wallS: Math.round(v1.wallS) })} · probe ${JSON.stringify(p1)} · level ${before} → ${after} dB, rise ${rise} s`,
    );
    await app.stepDone(
      `${p1.video?.codec} ${p1.video?.s.toFixed(2)} s + ${p1.audio?.codec ?? "pas de son"} ${p1.audio?.s.toFixed(2) ?? "–"} s · ${before} → ${after} dBFS, montée à ${rise} s du pas`,
      !!p1.audio && after > before + 1,
    );

    await app.step("un extrait de 2 à 5 s (brouillon)");
    await app.js(`(() => __bh.studio.rec.film({ recording: ${JSON.stringify(last.id)}, from: 2, to: 5, draft: true }))()`);
    const v2 = await film(v1.name, `${OUT}/rv4-cut.mp4`);
    const p2 = probe(`${OUT}/rv4-cut.mp4`);
    const e2 = envelope(`${OUT}/rv4-cut.mp4`);
    const head = meanDb(e2.env, 0, 0.3);
    console.log(`  cut ${JSON.stringify({ ...v2, wallS: Math.round(v2.wallS) })} · probe ${JSON.stringify(p2)} · first 0.3 s ${head} dB`);
    await app.stepDone(
      `${p2.audio?.codec ?? "pas de son"} ${p2.audio?.s.toFixed(2) ?? "–"} s · les 0,3 premières s à ${head} dBFS`,
      !!p2.audio && head > -60,
    );

    await app.step("le Studio à partir de maintenant (1 s)");
    await app.js(`(() => { __bh.freeze(false); return __bh.studio.start({ width: 640, height: 360, frames: 24, waitCapS: 3 }); })()`);
    const t3 = performance.now();
    let st3: { running: boolean; sound?: Sound; soundError?: string | null; frames?: number } | null = null;
    for (;;) {
      await Bun.sleep(500);
      st3 = await app.js("__bh.studio.state()");
      if (st3 && !st3.running) break;
      if ((performance.now() - t3) / 1000 > 120) throw new Error("the Studio's 1 s film not done in 120 s");
    }
    const bytes3 = await app.js<number>("__bh.studio.state().bytes");
    const parts: Uint8Array[] = [];
    for (let off = 0; off < bytes3; off += 4 << 20) {
      const b64 = await app.js<string>(`__bh.studio.videoPart(${off}, ${4 << 20})`);
      parts.push(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    }
    await Bun.write(`${OUT}/rv4-live.mp4`, new Blob(parts as BlobPart[]));
    const p3 = probe(`${OUT}/rv4-live.mp4`);
    console.log(`  live ${JSON.stringify({ sound: st3?.sound, soundError: st3?.soundError })} · probe ${JSON.stringify(p3)}`);
    await app.stepDone(`${p3.audio?.codec ?? `pas de son (${st3?.soundError})`} ${p3.audio?.s.toFixed(2) ?? "–"} s`, !!p3.audio);

    await app.step("le témoin de synchro (bips à 1,000 et 2,050 s)");
    const sp = await app.js<{ bytes: number; firstUs: number | null; seconds: number }>("__bh.studio.syncProbe()");
    const sparts: Uint8Array[] = [];
    for (let off = 0; off < sp.bytes; off += 4 << 20) {
      const b64 = await app.js<string>(`__bh.studio.videoPart(${off}, ${4 << 20})`);
      sparts.push(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    }
    const SYNC = `${OUT}/rv4-sync.mp4`;
    await Bun.write(SYNC, new Blob(sparts as BlobPart[]));
    // (the streams' start times, the white frames' times, the beeps' onsets — the first sample past a tenth of their level)
    const st = Bun.spawnSync([fp, "-v", "error", "-show_entries", "stream=codec_type,start_time", "-of", "json", SYNC]);
    const starts = Object.fromEntries(
      ((JSON.parse(st.stdout.toString() || "{}").streams ?? []) as { codec_type: string; start_time?: string }[]).map((s) => [
        s.codec_type,
        Number(s.start_time ?? 0),
      ]),
    ) as Record<string, number>;
    const fr = Bun.spawnSync([ff, "-v", "error", "-i", SYNC, "-an", "-vf", "scale=8:8", "-f", "rawvideo", "-pix_fmt", "gray", "-"]).stdout;
    const white: number[] = [];
    for (let i = 0; i * 64 < fr.length; i++) if (fr[i * 64 + 27]! > 128) white.push(i / 24 + (starts.video ?? 0));
    const au = Bun.spawnSync([ff, "-v", "error", "-i", SYNC, "-vn", "-ac", "1", "-ar", "48000", "-f", "f32le", "-"]).stdout;
    const x = new Float32Array(au.buffer, au.byteOffset, Math.floor(au.byteLength / 4));
    const onsets: number[] = [];
    for (let k = 0; k < x.length; k++)
      if (Math.abs(x[k]!) > 0.05) {
        onsets.push(k / 48000 + (starts.audio ?? 0));
        k += 24000;
      }
    const offs = onsets.map((t, k) => +((t - (white[k] ?? Number.NaN)) * 1000).toFixed(1));
    console.log(`  sync ${JSON.stringify({ starts, white, onsets, offsMs: offs, writer: sp })}`);
    await app.stepDone(
      `images blanches ${white.map((t) => t.toFixed(3)).join(", ")} s · bips ${onsets.map((t) => t.toFixed(4)).join(", ")} s · écarts ${offs.join(" et ")} ms`,
      Math.abs(offs[0] ?? 999) < 1000 / 24 && Math.abs((offs[1] ?? 999) - 50) < 10,
    );
    const fadeFilm = +(e1.env[0]! - meanDb(e1.env, 0.1, 0.6)).toFixed(2);
    const fadeCut = +(e2.env[0]! - meanDb(e2.env, 0.1, 0.6)).toFixed(2);

    const r = {
      recording: last,
      stepT,
      flight: [f0, f1],
      film: { video: v1, probe: p1, peakDb: e1.peakDb, before, after, rise, env: e1.env },
      cut: { video: v2, probe: p2, head, env: e2.env },
      live: { sound: st3?.sound ?? null, soundError: st3?.soundError ?? null, probe: p3 },
      fade: { film: fadeFilm, cut: fadeCut },
      sync: { starts, white, onsets, offsMs: offs, writer: sp },
    };
    await Bun.write(`${OUT}/rv4.json`, `${JSON.stringify(r, null, 1)}\n`);

    expect(p1.audio?.codec).toBe("aac");
    expect(p1.audio?.channels).toBe(2);
    expect(Math.abs((p1.audio?.s ?? 0) - (p1.video?.s ?? 0))).toBeLessThan(0.15);
    expect(v1.sound?.rmsDb ?? -200).toBeGreaterThan(-60);
    expect(e1.peakDb).toBeLessThan(0);
    expect(after).toBeGreaterThan(before + 1);
    expect(p2.audio?.codec).toBe("aac");
    expect(Math.abs((p2.audio?.s ?? 0) - 3)).toBeLessThan(0.15);
    expect(head).toBeGreaterThan(-60);
    expect(p3.audio?.codec).toBe("aac");
    expect(Math.abs(fadeFilm)).toBeLessThan(4);
    expect(Math.abs(fadeCut)).toBeLessThan(4);
    expect(white.length).toBe(2);
    expect(onsets.length).toBe(2);
    expect(Math.abs(offs[0]!)).toBeLessThan(1000 / 24);
    expect(Math.abs(offs[1]! - 50)).toBeLessThan(10);
    expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
  }, 900_000);
});
