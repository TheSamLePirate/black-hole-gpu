import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join, resolve } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, FILM_CLEAN_JS } from "../../tests/e2e/lib/director";
import { ENVS, placeEnv } from "../../tests/e2e/lib/environments";
import { promoDir, promoLabel, promoRender } from "../../tests/e2e/lib/promo-settings";

// tool-media — the films at the machine's real profile (PLAN-REGLAGES-MACHINES RM12): in each environment (ENVS, by default the low
// orbit, the sea at Tarifa, Gargantua — none IGN's), the game as the player has it — Game's automatic mode, the machine's profile taken
// for the environment its classifier reads — first played in real time (the witness: its images a second, its canvas, its profile),
// then filmed frame by frame by the director at that same profile (PROMO_PROFILE: no pixel ratio, scale, shading nor subsampling
// asked — the game chooses them), at the game's rate measured at the shot. The parity probe compares the two images at the same frozen
// pose: the witness's still against the film's own still, drawn by the film's path at that pose before it rolls (SSIM, grey, at the film's size, ffmpeg). Its witnesses (rule 3): the
// witness's still against itself drawn again (A/A, the noise of TAA and the frame — negative) and against a still drawn with the
// profile defeated (half the canvas's ratio, shading « quarter » — positive: the probe sees a lighter image). The image's parity is
// said when the film's SSIM lies nearer the A/A than the defeated one — said, not judged: at a frozen pose the probe reads the data
// still streaming (from orbit the relief's detail after flightReady) and the temporal histories the film's start resets (kerr-mini,
// 16 Dec 2026: sea and Gargantua at parity on one run, the sea not on the next). Judged: the film drew in the witness's environment, at
// its profile and canvas, nothing drifted, at a rate measured in motion within a quarter of the game's played.
// One film for the run (the environments' films one after the other, each with its card: the machine, the environment, the rate played,
// the profile), parity.json and the stills kept; a copy of the figures in docs/progress/reglages-machines/films/.
//
// What it learns: passing, the film is the player's game on this machine — its profile, its canvas, its rate; failing, which
// environment differs and how (the profile not taken, another canvas, a setting drifted, a rate off the game's).
// Env: ENVS (orbit,sea,gargantua), FILM_S (4: each environment's seconds of film), WITNESS_S (6), DATA_MAX_S (60), FILM_MACHINE (label),
// PROMO_* (PROMO_PROFILE=1 and PROMO_FPS=game set here). Duration: ~3 min an environment on kerr-mini.

process.env.PROMO_PROFILE = "1";
process.env.PROMO_FPS ??= "game";
const R = promoRender();
const FILM_S = Number(process.env.FILM_S ?? 4);
const WITNESS_S = Number(process.env.WITNESS_S ?? 6);
const DATA_MAX_S = Number(process.env.DATA_MAX_S ?? 60);
const MACHINE = process.env.FILM_MACHINE ?? hostname().replace(/\.local$/, "");
const DIR = promoDir("profile");
const NOTES = "docs/progress/reglages-machines/films";
const picked = (process.env.ENVS ?? "orbit,sea,gargantua").split(",");
const list = ENVS.filter((e) => picked.includes(e.id));

/** the witness's real-time play: the intervals between new images, the view turned as a player looking round when no craft flies it
 *  (profile-floor's PLAY, shorter) — there and back, the view ending where it began: turned one way for 6 s the orbit's view looked
 *  90° off the Earth, Gargantua's off the disk (kerr-mini, 16 Dec 2026) */
const PLAY = `(async (seconds, turn) => {
  const r = __bh.renderer, frame = () => new Promise((res) => requestAnimationFrame(() => res(null)));
  const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(p * b.length))] : 0; };
  const iv = []; let tl = performance.now(), done = r.completedFrames; const t0 = performance.now();
  while (performance.now() - t0 < seconds * 1000) {
    await frame();
    if (turn) { __bh.settings.yaw += performance.now() - t0 < seconds * 500 ? 0.25 : -0.25; __bh.touch(); }
    const now = performance.now();
    if (r.completedFrames !== done) { const n = r.completedFrames - done; for (let i = 0; i < n; i++) iv.push((now - tl) / n); done = r.completedFrames; tl = now; }
  }
  const ivs = iv.slice(3);
  return { fps: +(1000 / q(ivs, 0.5)).toFixed(1), ivP95: +q(ivs, 0.95).toFixed(1), images: ivs.length };
})`;

/** what the game chose here: its environment, the machine's class, the profile, the canvas */
const CHOSEN = `(() => { const m = __bh.machine(), c = document.getElementById("view");
  return { env: __bh.env().id ?? null, machine: m.class?.id ?? null, label: m.class?.label ?? null, profile: m.profile?.settings ?? null,
    canvas: [c.width, c.height] }; })()`;
type Chosen = {
  env: string | null;
  machine: string | null;
  label: string | null;
  profile: Record<string, unknown> | null;
  canvas: number[];
};

const ff = Bun.which("ffmpeg") ?? (existsSync("/opt/homebrew/bin/ffmpeg") ? "/opt/homebrew/bin/ffmpeg" : null);
/** SSIM of two images, grey, at the film's own size (ffmpeg's ssim filter: « All: »), null without ffmpeg — at a smaller size a
 *  canvas of half the pixels compared as well as the full one (kerr-mini, 16 Dec 2026: 0.993 against an A/A of 0.994 at 640×360) */
function ssim(a: string, b: string): number | null {
  if (!ff) return null;
  const r = Bun.spawnSync([
    ff,
    "-hide_banner",
    "-i",
    a,
    "-i",
    b,
    "-lavfi",
    `[0]scale=${R.width}:${R.height},format=gray[a];[1]scale=${R.width}:${R.height},format=gray[b];[a][b]ssim`,
    "-f",
    "null",
    "-",
  ]);
  const m = /All:([\d.]+)/.exec(r.stderr.toString());
  return m ? Number(m[1]) : null;
}

interface Row {
  id: string;
  code: string;
  missing: string[];
  witness: Chosen & { fps: number; ivP95: number; images: number };
  film: { rate: number | null; frames: number; seconds: number; seen: Chosen | null; drift: string[]; file: string | null };
  ssim: { film: number | null; aa: number | null; defeated: number | null };
  parity: boolean;
}

describe.skipIf(!E2E)("the films at the machine's real profile: real time, then frame by frame, compared", () => {
  let app: App;
  const rows: Row[] = [];
  const size = { width: R.width, height: R.height, deviceScaleFactor: 1, mobile: false };
  beforeAll(async () => {
    rmSync(DIR, { recursive: true, force: true });
    mkdirSync(DIR, { recursive: true });
    mkdirSync(NOTES, { recursive: true });
    app = await App.boot({ width: R.width, height: R.height, hash: "scene=game:artemis", tiles: true });
    await app.waitFor("__bh.renderer.firstFrameDoneAt > 0 && !!__bh.machine().fingerprint", 120_000);
    // (the page at the film's size, one device pixel a CSS pixel — the witness as the film will be)
    await app.cdp.send("Emulation.setDeviceMetricsOverride", size);
    await app.js(
      `(Object.assign(__bh.settings, { quality: "game", dynamicResolution: true, realtimeSubsampling: "auto", fpsCap: 0 }), __bh.touch(), true)`,
    );
  }, 300_000);
  afterAll(() => {
    if (rows.length) {
      const commit = Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"]).stdout.toString().trim() || (process.env.KERR_COMMIT ?? "");
      const day = new Date().toISOString().slice(0, 10);
      const out = {
        machine: MACHINE,
        commit,
        at: new Date().toISOString(),
        label: promoLabel(R),
        filmS: FILM_S,
        witnessS: WITNESS_S,
        envs: rows,
      };
      writeFileSync(join(DIR, "parity.json"), `${JSON.stringify(out, null, 1)}\n`);
      writeFileSync(`${NOTES}/${MACHINE}-${day}.json`, `${JSON.stringify(out, null, 1)}\n`);
    }
    app?.close();
    stopServer();
  });

  for (const e of list)
    test(`${e.id}: ${e.label} — the witness in real time, the film frame by frame, their images compared`, async () => {
      const { missing } = await placeEnv(app, e, DATA_MAX_S);
      // (the environment taken — its dwell —, the profile's targets made, the governors settled)
      await Bun.sleep(4000);
      const play = await app.js<{ fps: number; ivP95: number; images: number }>(`${PLAY}(${WITNESS_S}, ${!e.earth})`);
      const chosen = await app.js<Chosen>(CHOSEN);
      console.log(
        `  ${e.id} witness: ${play.fps} images/s (p95 ${play.ivP95} ms), ${chosen.env} on ${chosen.machine ?? "an unknown machine"}, canvas ${chosen.canvas.join("×")}, profile ${JSON.stringify(chosen.profile)}`,
      );
      // (the pose frozen: the witness's still, drawn again (A/A), then with the profile defeated — a pixel ratio and a shading set by
      // hand are the player's, the profile leaves them —, then the profile's back)
      // (the interface hidden as the film hides it — its clean frame: the first stills compared the panels and the HUD with it —, the
      // Earth's data in — the orbit's relief still coming between two stills gave an A/A of 0.87, kerr-mini, 16 Dec 2026)
      await app.js(`(() => { __bh.freeze(true); ${FILM_CLEAN_JS}; document.body.classList.add("hide-ui", "film-clean"); return 1; })()`);
      if ((await app.js<string | null>("__bh.env().signals?.near ?? null")) === "earth")
        if ((await app.waitOptional("__bh.renderer.earthSettled", 30_000)) === null)
          missing.push("Earth data not settled for the stills at 30 s");
      // (and all the scene asks — the director's own wait, flightReady: from orbit the Himalaya's detail kept coming while the Earth read
      // settled, its snow filling in from one still to the next — an A/A of 0.81, kerr-mini, 16 Dec 2026), 60 s at most, said
      {
        const t0 = Date.now();
        let why: string[] = [];
        while (Date.now() - t0 < 60_000) {
          why = await app.js<string[]>(
            `(async () => { const r = await __bh.sys.flightReady(); return r.ready ? [] : (r.why ?? ["?"]); })()`,
          );
          if (!why.length) break;
          await Bun.sleep(500);
        }
        if (why.length) missing.push(`scene data still missing for the stills at 60 s: ${why.join("; ")}`);
      }
      const still = async (file: string) => {
        await app.js("(async () => { for (let i = 0; i < 40; i++) await new Promise((q) => requestAnimationFrame(q)); return 1; })()");
        const s = await app.cdp.send<{ data: string }>("Page.captureScreenshot", { format: "png", fromSurface: true });
        writeFileSync(file, Buffer.from(s.data, "base64"));
      };
      const w = join(DIR, `${e.id}-witness.png`);
      await still(w);
      await still(join(DIR, `${e.id}-witness-aa.png`));
      // (the defeat: half the canvas's own ratio — the profile's halved, a ratio the probe must see —, the shading a quarter)
      const half = Math.round((chosen.canvas[0]! / R.width) * 50) / 100;
      // (the canvas made again — `__bh.resize`, as the settings panel's « resize » effect does: written into the settings alone, the
      // first defeats drew the same image)
      const keep = await app.js<{ pixelRatio: number; earthRasterShading: string }>(
        `(() => { const s = __bh.settings; const k = { pixelRatio: s.pixelRatio, earthRasterShading: s.earthRasterShading };
          Object.assign(s, { pixelRatio: ${half}, earthRasterShading: "quarter" }); __bh.resize(); __bh.touch(); return k; })()`,
      );
      const defeatedCanvas = await app.js<number[]>(
        `(async () => { for (let i = 0; i < 5; i++) await new Promise((q) => requestAnimationFrame(q)); const c = document.getElementById("view"); return [c.width, c.height]; })()`,
      );
      await still(join(DIR, `${e.id}-defeated.png`));
      await app.js(`(() => { Object.assign(__bh.settings, ${JSON.stringify(keep)}); __bh.resize(); __bh.touch(); return 1; })()`);
      console.log(`  ${e.id} defeated: canvas ${defeatedCanvas.join("×")} (the profile's ${chosen.canvas.join("×")})`);
      await app.js("(async () => { for (let i = 0; i < 30; i++) await new Promise((q) => requestAnimationFrame(q)); return 1; })()");
      // (the card: the machine, the environment, the rate played, the profile — drawn by the page, the lab's ffmpeg has no drawtext)
      const card = `${chosen.label ?? MACHINE} · ${e.code} (${chosen.env ?? "?"}) · ${play.fps} i/s en jeu · profil réel : ${
        Object.entries(chosen.profile ?? {})
          .map(([k, v]) => `${k} ${v}`)
          .join(", ") || "—"
      }`;
      const png =
        await app.js<string>(`(() => { const t = ${JSON.stringify(card)}, c = document.createElement("canvas"), f = "20px system-ui, sans-serif";
        let g = c.getContext("2d"); g.font = f; c.width = Math.ceil(g.measureText(t).width) + 28; c.height = 40;
        g = c.getContext("2d"); g.fillStyle = "rgba(0,0,0,0.55)"; g.fillRect(0, 0, c.width, c.height); g.font = f; g.fillStyle = "#fff";
        g.textBaseline = "middle"; g.fillText(t, 14, 21); return c.toDataURL("image/png").split(",")[1]; })()`);
      writeFileSync(join(DIR, `${e.id}-card.png`), Buffer.from(png, "base64"));

      // (the film started at that pose: its own still first — the film's path, its settings, its hold, the same frozen pose: the image
      // the parity compares —, then frame by frame at the game's rate measured in motion at the shot)
      const dir = join(DIR, e.id);
      const D = new Director(app, { filmDir: dir, log: (t) => console.log(`  ${t}`) });
      await D.recordPromo({ ...R, profile: true, audio: false, shotDataS: Math.min(DATA_MAX_S, 30) });
      const first = join(DIR, `${e.id}-film.png`);
      {
        // (60 frames: the film's start resets the temporal histories — after 20 the sea's clouds were still in blocks, kerr-mini, 16 Dec)
        const c0 = await app.js<number>("__bh.film.converge(60)");
        const t0 = Date.now();
        while ((await app.js<number>("__bh.renderer.completedFrames")) < c0 + 60 && Date.now() - t0 < 30_000) await Bun.sleep(20);
        const s = await app.cdp.send<{ data: string }>("Page.captureScreenshot", { format: "png", fromSurface: true });
        writeFileSync(first, Buffer.from(s.data, "base64"));
      }
      await D.play(
        e.earth
          ? { kind: "own", mount: "cockpit", hold: FILM_S, label: `${e.id}: the cockpit`, preroll: 0 }
          : {
              kind: "free",
              // (there and back over the shot, as the witness's)
              every: "__bh.settings.yaw += 30 * dt * Math.cos(2 * Math.PI * u); __bh.touch();",
              hold: FILM_S,
              label: `${e.id}: the view turned`,
              preroll: 0,
            },
      );
      await D.roll(FILM_S);
      copyFileSync(join(dir, "frames", "00001.png"), join(DIR, `${e.id}-film-first.png`));
      const file = await D.stop();
      // (the page given back its film size by the director: again, for the next environment's witness)
      await app.cdp.send("Emulation.setDeviceMetricsOverride", size);
      await app.js(`(__bh.freeze(false), document.body.classList.remove("hide-ui", "film-clean"), true)`);
      const cuts = (await Bun.file(join(dir, "cuts.json")).json()) as {
        frames: number;
        render: { rates: { fps: number }[]; seconds: number; seen: (Chosen & { t: number })[]; drift: { what: string }[] };
      };
      const seen = cuts.render.seen.at(-1) ?? null;
      const s = {
        film: ssim(w, first),
        aa: ssim(w, join(DIR, `${e.id}-witness-aa.png`)),
        defeated: ssim(w, join(DIR, `${e.id}-defeated.png`)),
      };
      // (nearer the A/A than the defeated profile; the probe seeing the defeat at all — its positive witness — first)
      const sees = s.aa !== null && s.defeated !== null && s.aa - s.defeated > 0.005;
      const parity = sees && s.film !== null && s.film >= (s.aa! + s.defeated!) / 2;
      const row: Row = {
        id: e.id,
        code: e.code,
        missing,
        witness: { ...chosen, ...play },
        film: {
          rate: cuts.render.rates[0]?.fps ?? null,
          frames: cuts.frames,
          seconds: cuts.render.seconds,
          seen,
          drift: cuts.render.drift.map((d) => d.what),
          file,
        },
        ssim: s,
        parity,
      };
      rows.push(row);
      console.log(
        `  ${e.id} film: ${row.film.rate} i/s measured at the shot (witness ${play.fps}), ${cuts.frames} frames, ${seen?.env} profile ${JSON.stringify(seen?.profile ?? null)} canvas ${seen?.canvas?.join("×")} — SSIM film ${s.film} / A/A ${s.aa} / defeated ${s.defeated} → ${parity ? "PARITY" : sees ? "NOT AT PARITY" : "the probe does not see the defeat here"}${missing.length ? ` — MISSING: ${missing.join("; ")}` : ""}`,
      );
      expect(file).toBeTruthy();
      expect(row.film.drift).toEqual([]);
      // (the film drew at the witness's profile and canvas)
      expect(seen?.env).toBe(chosen.env);
      expect(JSON.stringify(seen?.profile ?? null)).toBe(JSON.stringify(chosen.profile));
      expect(seen?.canvas).toEqual(chosen.canvas);
      // (the film's rate, measured in motion at the shot, within a quarter of the game's played — 0.92 to 1.16 on kerr-mini, 16 Dec)
      expect(Math.abs((row.film.rate ?? 0) / play.fps - 1)).toBeLessThanOrEqual(0.25);
    }, 900_000);

  test("one film: the environments one after the other, each captioned; the parity said", () => {
    const films = rows.filter((r) => r.film.file);
    expect(films.length).toBeGreaterThan(0);
    if (!ff) return;
    // (each environment's film with its card laid over its foot — the machine, the environment, the rate, the profile —, at 60 i/s,
    // then joined)
    const parts: string[] = [];
    for (const r of films) {
      const out = join(DIR, `${r.id}-captioned.mp4`);
      const card = join(DIR, `${r.id}-card.png`);
      const done = Bun.spawnSync([
        ff,
        "-y",
        "-loglevel",
        "error",
        "-i",
        r.film.file!,
        ...(existsSync(card) ? ["-i", card, "-filter_complex", "[0]fps=60[v];[v][1]overlay=24:H-h-24"] : ["-vf", "fps=60"]),
        "-c:v",
        "libx264",
        "-crf",
        "16",
        "-pix_fmt",
        "yuv420p",
        out,
      ]);
      if (done.exitCode !== 0) console.log(`  (${r.id}: not captioned — ${done.stderr.toString().slice(0, 200)})`);
      else parts.push(resolve(out));
    }
    const listFile = join(DIR, "films.txt");
    writeFileSync(listFile, `${parts.map((p) => `file '${p}'`).join("\n")}\n`);
    const j = Bun.spawnSync([
      ff,
      "-y",
      "-loglevel",
      "error",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      listFile,
      "-c",
      "copy",
      join(DIR, "film.mp4"),
    ]);
    console.log(`  film: ${j.exitCode === 0 ? join(DIR, "film.mp4") : `not joined — ${j.stderr.toString().slice(0, 200)}`}`);
    const off = rows.filter((r) => !r.parity).map((r) => `${r.id} (SSIM ${r.ssim.film} vs A/A ${r.ssim.aa}, defeated ${r.ssim.defeated})`);
    // (the image's parity said, not judged: at a frozen pose the probe reads the data still streaming — from orbit the relief's detail
    // after flightReady — and the temporal histories the film's start resets; its witnesses kept with it. The film's own parity —
    // environment, profile, canvas, nothing drifted, the rate — is judged above, per environment.)
    console.log(`  image parity (SSIM, said): ${rows.length - off.length}/${rows.length}${off.length ? ` — off: ${off.join("; ")}` : ""}`);
    expect(j.exitCode).toBe(0);
  });
});
