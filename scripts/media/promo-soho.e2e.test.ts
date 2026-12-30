import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { App, E2E, stopServer } from "../../tests/e2e/lib/app";
import { Director, type Shot } from "../../tests/e2e/lib/director";
import { promoDir, promoKernels, promoLabel, promoRender, promoTimeout } from "../../tests/e2e/lib/promo-settings";
import { FILM_SHOTS, type FilmShot, shotSeconds } from "./soho-film";
import { filmPage } from "./soho-film-page";

// « SOHO — trente et un ans face au Soleil » (docs/VIDEOS-PROMO.md §15 — Sam, 29 Dec 2026: « le film documentaire parfait sur SOHO […] toute l'histoire ») —
// class: tool-media. Its shots (soho-film.ts) filmed frame by frame where they happen: the visit's own eye about the probe (soho-film-page.ts),
// SOHO's own pictures over the Sun, the Earth's places by the free camera, the Ranger come beside it. A folder a chapter (film-hdr.mp4, film.wav, shots.json),
// cut together by soho-film-cut.ts.
//   PROMO_SOHO=prologue,perdue   some chapters (« terre »: the Earth's shots, « ranger »: the Ranger's — filmed apart, whatever their chapter)
//   PROMO_SHOTS=perdue-echo      some shots alone, under their names
//   PROMO_SOHO_STILLS=0.1,0.5,0.9  a picture at each of these shares of each shot instead of the film (frames/<shot>-<share>.png)
// Beside the tree: SOHO's pictures (SOHO_FILM, ~/kerr-lab/soho-film/img on the mini), the takes' lengths (scripts/media/soho-film-takes.json).
// Done when: each shot filmed whole, no setting drifted, no kernel failed, no page error. Duration: ~1–2 s a frame at 1080p HDR10 on kerr-mini.
const R = promoRender();
const LIMIT = promoTimeout(14_400_000);
const STILLS = (process.env.PROMO_SOHO_STILLS ?? "").split(",").filter(Boolean).map(Number);
const IMG = [process.env.SOHO_FILM, join(homedir(), "kerr-lab/soho-film/img"), join(homedir(), "Documents/DEV/soho-data/film/img")].find(
  (d) => d && existsSync(d),
)!;
const TAKES = JSON.parse(readFileSync("scripts/media/soho-film-takes.json", "utf8")) as Record<string, number>;
const only = process.env.PROMO_SHOTS?.split(",") ?? null;
const groupOf = (c: string, s: FilmShot) => (s.frame === "earth" ? "terre" : s.frame === "ranger" ? "ranger" : c);
const GROUPS = [...new Set(FILM_SHOTS.map((x) => groupOf(x.chapter.id, x.shot)))];
const asked = process.env.PROMO_SOHO?.split(",") ?? GROUPS;
for (const g of asked) if (!GROUPS.includes(g)) throw new Error(`PROMO_SOHO: « ${g} » is not one of ${GROUPS.join(", ")}`);

describe.skipIf(!E2E)("SOHO, the documentary", () => {
  let app: App;
  let files: ReturnType<typeof Bun.serve>;
  beforeAll(async () => {
    files = Bun.serve({
      port: 0,
      fetch: (r) => new Response(Bun.file(join(IMG, new URL(r.url).pathname)), { headers: { "Access-Control-Allow-Origin": "*" } }),
    });
    app = await App.boot({ width: R.width, height: R.height, hash: "scene=game:artemis", lang: "fr", tiles: true });
    await app.waitFor("__bh.camera.piloting", 60_000);
    app.steps(asked.map((k) => `« ${k} »`));
  }, 300_000);
  afterAll(() => {
    app?.close();
    files?.stop(true);
    stopServer();
  });

  let shown = false;
  /** the visit begun, its page made the film's */
  const visit = async () => {
    if (shown) return;
    await app.js(`(Object.assign(__bh.settings, { sound: true, dof: false }), __bh.soho.tour.start("probe"))`);
    await app.waitFor(
      "__bh.soho.tour.state().on && __bh.soho.tour.state().records && __bh.soho.loaded() && __bh.renderer.soho.ready",
      60_000,
    );
    await app.js(`(${filmPage.toString()})(${files.port})`);
    shown = true;
  };
  /** the pad's parts and the flames' pipelines in, the ground's tiles */
  const pad = () =>
    app.waitFor(
      `__bh.renderer.combatOthers.filter((o) => o.id.startsWith("lc36") && __bh.renderer.ship.has(o.id)).length >= 7 && __bh.renderer.ship.families.get("pad")?.pipe && __bh.renderer.launchFxRenderer?.ready`,
      90_000,
    );
  const clean = (s: FilmShot) => {
    const { say: _, keys: __, scene: ___, cap: ____, ...x } = s;
    return x;
  };
  /** the hidden craft put in a low orbit over the place, the clock at the shot's date, the place's own settings (promo-sky.e2e.test.ts) */
  const earth = async (s: FilmShot) => {
    const k = s.keys![0]!;
    await app.js(`(() => { Object.assign(__bh.settings, { traffic: false, ship: false, weather: "clear", aurora: 0, earthClouds: 1, detailReach: "veryFar" }, ${JSON.stringify(s.scene ?? {})});
      __bh.settings.exposure = ${s.ev ?? 0}; __bh.renderer.debugSkipShip = true; const at = ${Date.parse(s.at)};
      __bh.setDate(at); __bh.game.setDate(new Date(at).toISOString()); __bh.game.orbitOver("earth", ${k.at[0]}, ${k.at[1]}, { altKm: 400, inc: 51.6 });
      __bh.game.warp(1); __bh.freeze(true); __bh.refresh(); return 1; })()`);
  };
  /** the Ranger put before SOHO, still beside it (its place along SOHO's own axes [m]), seen from its cabin: SOHO in the canopy, coming nearer */
  const ranger = async (s: FilmShot) => {
    await app.js(`(() => { Object.assign(__bh.settings, { ship: true, shipMount: "cockpit", animate: true, target: "soho", cabinLight: 1, exposure: 1.6, fov: 44, navLights: false, strobeLights: false });
      const at = ${Date.parse(s.at)}; __bh.setDate(at); __bh.game.setDate(new Date(at).toISOString()); __bh.game.warp(1); __bh.spectate(false);
      Object.defineProperty(__bh.renderer, "autoEVDrawn", { configurable: true, get: () => ${s.lock ?? 17}, set: () => {} });
      window.__beside = (u) => { const t = __bh.sim.time, P = __bh.soho.track.peek(t) ?? __bh.soho.orbit(t), A = __bh.soho.axes(P.X, P.V, t), k = 1 / 1.476625e11;
        const q = u * u * (3 - 2 * u), m = (a, b) => a + (b - a) * q, o = [m(15, 9), m(17, 11), m(46, 27)];
        const X = [0, 1, 2].map((i) => P.X[i] + k * (A[0][i] * o[0] + A[1][i] * o[1] + A[2][i] * o[2]));
        const d = X.map((x, i) => P.X[i] - x), l = Math.hypot(...d), a = ((window.__tilt ?? 14) * Math.PI) / 180;
        __bh.sys.setHomePose(X, d.map((x, i) => (x / l) * Math.cos(a) - A[0][i] * Math.sin(a)), A[0], P.V); return l / k; };
      document.body.classList.add("hide-ui"); __beside(0); __bh.refresh(); __bh.camera.viewReset(); __bh.touch(); return 1; })()`);
    await app.waitFor("__bh.renderer.ship.cabinShown && __bh.renderer.soho.ready", 60_000);
  };
  /** the shot's own way looked along before it is filmed, from its end to its start: its ground asked for and in */
  const alongIt = async (s: FilmShot) => {
    for (const u of [1, 0.5, 0]) {
      const k = stand(s, u)[0]!;
      const [n, e] = k.look ? [(k.look[0] - k.at[0]) * 111_200, (k.look[1] - k.at[1]) * 111_200 * Math.cos(k.at[0] / 57.3)] : [0, 0];
      const heading = k.look ? Math.atan2(e, n) * 57.2958 : k.heading;
      const pitch = k.look ? Math.atan2(k.look[2] - k.at[2], Math.hypot(n, e)) * 57.2958 : k.pitch;
      await app.js(`(__bh.film.eye(${k.at.join(", ")}, ${heading}, ${pitch}, ${k.fov}, 0, "earth"), __bh.refresh(), 1)`);
      await Bun.sleep(1500);
      await app.settled(60_000).catch(() => {});
    }
  };
  const path = (s: FilmShot, hold: number, label: string): Shot => ({
    kind: "path",
    hold,
    label,
    keys: s.keys!.map((k) => ({
      u: k.u,
      at: { lat: k.at[0], lon: k.at[1], h: k.at[2] },
      ...(k.look ? { look: { lat: k.look[0], lon: k.look[1], h: k.look[2] } } : { heading: k.heading, pitch: k.pitch }),
      fov: k.fov,
    })),
  });

  for (const g of asked)
    test(
      `« ${g} »`,
      async () => {
        const list = FILM_SHOTS.filter((x) => groupOf(x.chapter.id, x.shot) === g && (!only || only.includes(x.name)));
        if (!list.length) return;
        await app.step(`« ${g} »`);
        const DIR = promoDir(`soho-${g}`);
        mkdirSync(join(DIR, "stills"), { recursive: true });
        if (g !== "terre" && g !== "ranger") await visit();
        else
          await app.js(
            `(Object.assign(__bh.settings, { sound: true, dof: false }), (__bh.renderer.stage0On = false), __bh.freeze(true), 1)`,
          );
        const errors = app.cdp.errors.length;
        const D = new Director(app, { filmDir: DIR, log: (t) => console.log(`  ${t}`) });
        const marks: { name: string; frames: [number, number, number]; s: number }[] = [];
        let n = 0,
          begun = false;
        // (each scene seen once before the film holds the loop: the rocket, the pad, their pipelines asked for as they are first drawn)
        if (g !== "terre" && g !== "ranger")
          for (const { shot } of list) {
            await app.js(`__film.cut(${JSON.stringify(clean({ ...shot, pics: undefined }))}, ${shot.d / 2})`);
            if (shot.at.startsWith("1995-12-02T08")) await app.waitFor("__bh.renderer.soho.launcherReady", 60_000);
            if (shot.frame === "pad") await pad();
            await app.js(`(async () => { for (let i = 0; i < 12; i++) await new Promise((r) => requestAnimationFrame(r)); return 1; })()`);
          }
        for (const { name, shot } of list) {
          const d = shotSeconds(name, shot, TAKES);
          const s = { ...shot, d };
          const visited = g !== "terre" && g !== "ranger";
          if (visited) {
            const sets = (s.pics ?? []).map((q) => q.set);
            const got = await app.js<string>(`__film.load(${JSON.stringify(sets)})`);
            if (sets.length) console.log(`  ${name}: ${got}`);
            // (its place and its date first, its data waited for unfilmed)
            await app.js(`__film.cut(${JSON.stringify(clean(s))})`);
          } else if (g === "terre") {
            await earth(s);
            if (!STILLS.length) await alongIt(s);
          } else await ranger(s);
          await app.settled(90_000);
          // (at the pad, buildings of the far layer that no source has: not waited for at each frame)
          if (!begun)
            await D.recordPromo({ ...R, ui: visited, fastPng: true, ...(visited ? { shotDataS: 20, gaveUpS: 0 } : { gaveUpS: 1 }) });
          begun = true;
          const cut = `__film.cut(${JSON.stringify(clean(s))}`;
          const shares = STILLS.length ? STILLS : [null];
          const from = n;
          for (const u of shares) {
            const hold = u === null ? d : 1 / D.fps;
            const film: Shot = visited
              ? {
                  kind: "free",
                  js: `${cut}, ${(u ?? 0) * d})`,
                  every: u === null ? `__film.at(u * ${d})` : `__film.at(${u * d})`,
                  hold,
                  label: name,
                  preroll: 0,
                }
              : g === "ranger"
                ? {
                    kind: "free",
                    js: `__beside(${u ?? 0})`,
                    every: u === null ? "__beside(u)" : `__beside(${u})`,
                    hold,
                    label: name,
                    preroll: 2,
                  }
                : g === "terre" && u !== null
                  ? path({ ...s, keys: stand(s, u) }, hold, name)
                  : path(s, hold, name);
            // (the lens's reflections in the shots that ask them: the film's own setting moved with it, or it is said to drift)
            const flare = s.flare ? 0.02 : 0;
            (D as unknown as { promo: { o: { flare: number } } }).promo.o.flare = flare;
            await app.js(`(__bh.settings.lensFlare = ${flare}, 1)`);
            await D.program([film]);
            D.steady = visited && (s.lock !== undefined || s.frame === "probe" || s.frame === "still");
            await D.roll(hold);
            n += Math.round(hold * D.fps);
            if (u !== null) {
              const f = join(DIR, "frames", `${String(n).padStart(5, "0")}.png`);
              if (existsSync(f)) copyFileSync(f, join(DIR, "stills", `${name}-${Math.round(u * 100)}.png`));
            }
          }
          marks.push({ name, frames: [from + 1, from + 1 + ((n - from) >> 1), n], s: d });
          const now = await app.js(
            `({ utc: __bh.game.date?.() ?? null, rect: __bh.renderer.soho.rect, ev: +(__bh.renderer.autoEVDrawn ?? 0).toFixed(2), fx: __bh.renderer.launchFx ? __bh.renderer.launchFxRenderer?.stats?.puffs : undefined })`,
          );
          console.log(`  ${name}: ${d.toFixed(2)} s · ${JSON.stringify(now)}`);
          if (app.cdp.errors.length > errors) break;
        }
        const out = await D.stop();
        writeFileSync(join(DIR, "shots.json"), `${JSON.stringify({ shots: marks }, null, 1)}\n`);
        expect(app.cdp.errors.slice(errors)).toEqual([]);
        const cuts = JSON.parse(readFileSync(join(DIR, "cuts.json"), "utf8"));
        const kernels = promoKernels(cuts);
        console.log(kernels.line);
        // (the frames — gigabytes — let go once the film is made: one a second kept)
        const frames = join(DIR, "frames");
        if (existsSync(frames) && out) {
          for (const f of readdirSync(frames)) if (Number.parseInt(f, 10) % 48 !== 1) rmSync(join(frames, f));
        }
        expect(cuts.render.drift).toEqual([]);
        expect(kernels.failed).toEqual([]);
        expect(out).toBeTruthy();
        await app.stepDone(`${(cuts.frames / cuts.fps).toFixed(0)} s, ${promoLabel(R)}`);
      },
      LIMIT,
    );
});

/** an Earth shot's keys held at a share of it (a still) */
function stand(s: FilmShot, u: number): NonNullable<FilmShot["keys"]> {
  const K = s.keys!;
  let i = 0;
  while (i < K.length - 2 && u > K[i + 1]!.u) i++;
  const a = K[i]!,
    b = K[i + 1]!;
  const k = (u - a.u) / (b.u - a.u);
  const m = (x?: number, y?: number) => (x === undefined || y === undefined ? undefined : x + (y - x) * k);
  const m3 = (x?: [number, number, number], y?: [number, number, number]) =>
    x && y ? (x.map((q, j) => m(q, y[j])!) as [number, number, number]) : undefined;
  const at = {
    at: m3(a.at, b.at)!,
    look: m3(a.look, b.look),
    heading: m(a.heading, b.heading),
    pitch: m(a.pitch, b.pitch),
    fov: m(a.fov, b.fov)!,
  };
  return [
    { u: 0, ...at },
    { u: 1, ...at },
  ];
}
