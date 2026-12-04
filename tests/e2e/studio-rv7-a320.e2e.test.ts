import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync } from "node:fs";
import { App, E2E, stopServer } from "./lib/app";
import { HELD } from "./lib/held";

// PLAN-RENDU-VIDEO-AAA RV7 — the A320's moving parts and its flight deck in the film (Sam, 4 Dec 2026: « TOUT ce qui est dans la vue en
// jeu doit être enregistré … données du cockpit, des écrans, trains, surfaces, volets »). The A320 over the sea off Toulon under its
// AP and A/THR, seen from its seat: recorded while its flap lever goes to 1 (the slats run out) and its gear comes down; at every other
// frame kept (`__bh.studio.rec.probe`, read at the very frame), its slats, flaps and nose gear as posed (`__bh.studio.scene().a320`)
// with the recording's clock. Filmed (HD), each frame traced
// the same way; the film, interpolated to each sample's time, against it. The witness: the film with the frame's fields not written again
// before the draw (`__bh.studio.rec.reapply(false)`, the state before 4 Dec) — the live A320's parts, all out, from its first frame.
// The displays (the PFD, the ND, the ECAM — drawn from the recording's data) shown side by side, live and filmed.
// Out: remote-results/rv7-a320/ (probe.json, the shots), board docs/progress/rendu-video/rv7-a320.jpg.
// Duration: ~3 min on this Mac.
// Done when: the slats and the gear in the film within 0.02 of the live at every sample, and the witness off by more than 0.3.

afterAll(stopServer);
const OUT = "remote-results/rv7-a320";
const BOARD = "docs/progress/rendu-video";
mkdirSync(OUT, { recursive: true });
mkdirSync(BOARD, { recursive: true });
const FPS = 24;
const FILM_CAP_S = 240;

type Parts = { slats: number; flaps: number; gear: number };
type Sample = { t: number; p: Parts | null };
type FilmFrame = { recT: number; p: Parts | null };

/** The film's parts at a recording's time: the two traced frames about it, interpolated. */
function filmAt(film: FilmFrame[], t: number): Parts | null {
  for (let i = 0; i + 1 < film.length; i++) {
    const A = film[i]!,
      B = film[i + 1]!;
    if (A.recT <= t && B.recT >= t && A.p && B.p) {
      const u = B.recT > A.recT ? (t - A.recT) / (B.recT - A.recT) : 0;
      return {
        slats: A.p.slats + (B.p.slats - A.p.slats) * u,
        flaps: A.p.flaps + (B.p.flaps - A.p.flaps) * u,
        gear: A.p.gear + (B.p.gear - A.p.gear) * u,
      };
    }
  }
  return null;
}
function compare(samples: Sample[], film: FilmFrame[]) {
  const rows: { t: number; live: Parts; film: Parts; err: number }[] = [];
  for (const s of samples) {
    const f = s.p ? filmAt(film, s.t) : null;
    if (!f || !s.p) continue;
    rows.push({
      t: s.t,
      live: s.p,
      film: f,
      err: Math.max(Math.abs(f.slats - s.p.slats), Math.abs(f.flaps - s.p.flaps), Math.abs(f.gear - s.p.gear)),
    });
  }
  return { n: rows.length, max: Math.max(0, ...rows.map((r) => r.err)), rows };
}

describe.skipIf(!E2E)("RV7 — the A320's parts and deck in the film", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ width: 1600, height: 900, hash: "scene=game:artemis", tiles: false });
    await app.waitFor("__bh.camera.piloting", 120_000);
  }, 300_000);
  afterAll(() => app?.close());

  test("record the slats and the gear going out, film it, the film is what was seen", async () => {
    app.steps([
      "l'A320 au-dessus de la mer, AP et A/THR, au poste",
      "● : levier des volets sur 1, train sorti",
      "● : l'enregistrement gardé",
      "le film HD, chaque image relevée",
      "le témoin : le film sans réécriture",
      "la mesure et les images",
    ]);
    await app.scenario("RV7 A320 · becs, volets, train et écrans dans le film");

    await app.step("l'A320 au-dessus de la mer, AP et A/THR, au poste");
    await app.js(`(() => { Object.assign(__bh.settings, { vessel: "a320", traffic: false, autosave: false }); return 1; })()`);
    await app.waitFor(`__bh.fleet.active === "a320"`, 30_000);
    await app.js(`(() => { __bh.game.flyAt(43.0, 5.9, 2000, 90, 110); const c = __bh.camera; c.gearDown = false; c.airFlight.cfg.flaps = 0;
      ${HELD} __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset(); return 1; })()`);
    await app.waitFor(`!!__bh.renderer.a320Du && Object.keys(__bh.renderer.a320Du.cost).length >= 4`, 60_000);
    await app.settled(60_000).catch((e) => console.log(`  (not settled: ${String(e).slice(0, 160)})`));
    const f0 = await app.js<{ ap: boolean; p: Parts | null }>(
      `(() => ({ ap: !!__bh.camera.a320?.ap1 || !!__bh.camera.jetModes?.alt, p: __bh.studio.scene().a320 }))()`,
    );
    await app.stepDone(
      `au poste, AP ${f0.ap ? "engagé" : "non engagé"}, becs ${f0.p?.slats.toFixed(2)}, train ${f0.p?.gear.toFixed(2)}`,
      f0.ap && !!f0.p && f0.p.gear < 0.05,
    );
    expect(f0.ap).toBe(true);

    await app.step("● : levier des volets sur 1, train sorti");
    await app.js(`(() => { const S = (window.__S = []); let k = 0;
      __bh.studio.rec.probe((t) => { if (k++ % 2 === 0) S.push({ t, p: __bh.studio.scene().a320 }); }); return 1; })()`);
    await app.click("[data-testid=time-record]");
    await app.waitFor("__bh.studio.rec.state().on", 5_000);
    await app.js(`(() => { document.activeElement?.blur?.(); return 1; })()`);
    const recT = () => app.js<number>("__bh.studio.rec.state().seconds");
    const shots: { name: string; t: number }[] = [];
    const capture = async (name: string) => {
      const t1 = await recT();
      // (snap, not shot: shot waits for the scene settled — up to 3 min —, the recording running on meanwhile)
      await app.snap(`${OUT}/live-${name}.png`);
      shots.push({ name, t: (t1 + (await recT())) / 2 });
    };
    await app.waitFor("__bh.studio.rec.state().seconds > 0.8", 10_000);
    await capture("avant");
    await app.js(`(() => { const c = __bh.camera; c.airFlight.cfg.flaps = 0.25; c.gearDown = true; return 1; })()`);
    const movedAt = await recT();
    await app.waitFor(`__bh.studio.rec.state().seconds > ${movedAt + 3}`, 10_000);
    await capture("pendant");
    await app.waitFor(`__bh.studio.rec.state().seconds > ${movedAt + 7}`, 15_000);
    await capture("apres");
    await app.stepDone(`levier et train à ${movedAt.toFixed(2)} s`);

    await app.step("● : l'enregistrement gardé");
    await app.click("[data-testid=time-record]");
    await app.waitFor("!__bh.studio.rec.state().on && !!__bh.studio.rec.state().last", 10_000);
    await app.js("(__bh.studio.rec.probe(null), __bh.freeze(true), 1)");
    const samples = await app.js<Sample[]>("window.__S");
    const last = (await app.js<{ last: { id: string; seconds: number; frames: number } }>("__bh.studio.rec.state()")).last;
    const end = samples.at(-1)?.p;
    await app.stepDone(
      `${last.seconds.toFixed(2)} s, ${last.frames} images · ${samples.length} relevés · à la fin becs ${end?.slats.toFixed(2)}, train ${end?.gear.toFixed(2)}`,
    );

    const film = async (draft: boolean) => {
      await app.js(`(__bh.studio.trace(true), 1)`);
      const why = await app.js<string | null>(
        `__bh.studio.rec.film({ recording: "${last.id}", fps: ${FPS}, format: "mp4", draft: ${draft} })`,
      );
      if (why) throw new Error(`film refused: ${why}`);
      const t1 = performance.now();
      let seen = false;
      for (;;) {
        await Bun.sleep(1000);
        const st = await app.js<{ running: boolean; frame?: number; frames?: number } | null>("__bh.studio.state()");
        const s = (performance.now() - t1) / 1000;
        if (st?.running) seen = true;
        else if (seen || s > 20) break;
        if (s > FILM_CAP_S) {
          await app.js("__bh.studio.stop()");
          throw new Error(`film not done in ${FILM_CAP_S} s (frame ${st?.frame ?? "?"})`);
        }
        await app.progress(`image ${(st?.frame ?? 0) + 1} / ${st?.frames ?? "?"} · ${s.toFixed(0)} / ${FILM_CAP_S} s`);
      }
      const rep = await app.js<{
        log: { at: { recT?: number } | null; scene?: { a320: Parts | null } }[];
        summary: { median: number; incomplete: number };
      }>("__bh.studio.state()");
      await app.js(`(__bh.studio.trace(false), 1)`);
      const frames: FilmFrame[] = rep.log.flatMap((f) =>
        f.at?.recT !== undefined && f.scene ? [{ recT: f.at.recT, p: f.scene.a320 }] : [],
      );
      return { frames, summary: rep.summary, seconds: (performance.now() - t1) / 1000 };
    };

    await app.step("le film HD, chaque image relevée");
    await app.click("#btn-render");
    await app.waitFor(`!!document.getElementById("r-video")`, 5_000);
    await app.js(
      `(() => { const e = document.getElementById("r-res"); e.value = "HD 1280×720"; e.dispatchEvent(new Event("change")); return 1; })()`,
    );
    const F = await film(false);
    const v = await app.js<{ bytes: number; width: number; height: number }>("__bh.studio.rec.lastVideo()");
    await app.stepDone(
      `${F.frames.length} images, ${v.width}×${v.height}, médiane ${F.summary.median} ms, ${F.summary.incomplete} incomplètes`,
      F.frames.length > 0,
    );
    const parts: Uint8Array[] = [];
    for (let off = 0; off < v.bytes; off += 4 << 20) {
      const b64 = await app.js<string>(`__bh.studio.rec.videoPart(${off}, ${4 << 20})`);
      parts.push(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    }
    const mp4 = `${OUT}/rv7-a320.mp4`;
    await Bun.write(mp4, new Blob(parts as BlobPart[]));

    await app.step("le témoin : le film sans réécriture");
    await app.js(`(__bh.studio.rec.reapply(false), 1)`);
    const W = await film(true).finally(() => app.js(`(__bh.studio.rec.reapply(true), 1)`));
    await app.stepDone(`${W.frames.length} images (brouillon)`, W.frames.length > 0);

    await app.step("la mesure et les images");
    const m = compare(samples, F.frames);
    const w = compare(samples, W.frames);
    const ff = Bun.which("ffmpeg") ?? "/opt/homebrew/bin/ffmpeg";
    const films = shots.map((s) => {
      const out = `${OUT}/film-${s.name}.png`;
      const k = Math.min(Math.round(s.t * FPS), F.frames.length - 1);
      Bun.spawnSync([ff, "-y", "-loglevel", "error", "-i", mp4, "-vf", `select=eq(n\\,${k})`, "-frames:v", "1", out]);
      return out;
    });
    const n = shots.length;
    const ins = shots.flatMap((s, k) => ["-i", `${OUT}/live-${s.name}.png`, "-i", films[k]!]);
    const scale = Array.from({ length: 2 * n }, (_, k) => `[${k}]scale=640:-2[s${k}]`).join(";");
    const rows = Array.from({ length: n }, (_, k) => `[s${2 * k}][s${2 * k + 1}]hstack[r${k}]`).join(";");
    const stack = `${Array.from({ length: n }, (_, k) => `[r${k}]`).join("")}vstack=inputs=${n}`;
    const bo = Bun.spawnSync([
      ff,
      "-y",
      "-loglevel",
      "error",
      ...ins,
      "-filter_complex",
      `${scale};${rows};${stack}`,
      "-q:v",
      "3",
      `${BOARD}/rv7-a320.jpg`,
    ]);
    if (bo.exitCode !== 0) console.log(`  (board: ${bo.stderr.toString().slice(0, 200)})`);
    const r = {
      recording: last,
      movedAt,
      shots,
      film: { frames: F.frames.length, summary: F.summary, ...m },
      witness: { frames: W.frames.length, ...w },
    };
    await Bun.write(`${OUT}/probe.json`, `${JSON.stringify({ ...r, raw: { samples, film: F.frames } })}\n`);
    console.log(`  A320 ${JSON.stringify({ ...r, film: { ...r.film, rows: undefined }, witness: { ...r.witness, rows: undefined } })}`);
    const ok = m.n > 10 && m.max < 0.02 && w.max > 0.3;
    await app.stepDone(`film ${m.max.toFixed(4)} (${m.n} relevés) · témoin ${w.max.toFixed(2)}`, ok);
    expect(m.n).toBeGreaterThan(10);
    expect(m.max).toBeLessThan(0.02);
    expect(w.max).toBeGreaterThan(0.3);
    expect(F.summary.incomplete).toBe(0);
    expect(await app.js<number>("__bh.renderer.gpuErrors")).toBe(0);
  }, 900_000);
});
