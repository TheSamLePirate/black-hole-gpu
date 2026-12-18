import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { App, E2E, stopServer } from "../lib/app";
import { ENVS, placeEnv } from "../lib/environments";

// probe-perf — the profiles played (PLAN-REGLAGES-MACHINES D's big e2e = RM6, 15 Dec 2026): in each environment of the matrix, the game
// as the player has it — Game's automatic mode, its governors free, the machine's profile taken (`__bh.machine()`) — flown for
// SECONDS, the images presented counted (new images a second, from the renderer's completed frames between animation frames) and the
// GPU's frames. Judged against Sam's floor (D5): 30 images/s on the M1 Max, 24 on kerr-mini — the median, and the 95th centile of the
// intervals under 1.5 times the floor's. The machine's thermal line before and after (bounded and sustained, 13 Nov: a run from a cold
// machine says less).
// What it learns: passing, the floor held in every environment with the profile; failing, which environment and by how much — back to
// D3's optimiser for it (RM5). Env: ENVS, SECONDS_EACH (20), FLOOR_MACHINE (label), FLOOR_OUT (docs/progress/reglages-machines/profils),
// DATA_MAX_S (60), FLOOR_NATIVE (1: the display's own size and scale, with E2E_HEADED=1). Duration: ~1.5 min an environment.

const SECONDS = Number(process.env.SECONDS_EACH ?? 20);
const DATA_MAX_S = Number(process.env.DATA_MAX_S ?? 60);
// (the machine named by the class the game recognised — never the host's name, which carries its owner's: 16 Dec 2026, a sheet and a
// shot named after it were committed and withdrawn —; FLOOR_MACHINE overrides; set in beforeAll)
let MACHINE = process.env.FLOOR_MACHINE ?? "unknown";
const OUT = process.env.FLOOR_OUT ?? "docs/progress/reglages-machines/profils";
const picked = process.env.ENVS ? process.env.ENVS.split(",") : null;
const FREEZE = process.env.FLOOR_FREEZE === "1";
// (JSON, or k=v,k=v — the form that survives a remote command's quoting; numbers and booleans read as such)
const INJECT = (() => {
  const raw = process.env.FLOOR_INJECT;
  if (!raw) return null;
  if (raw.trim().startsWith("{")) return JSON.parse(raw) as Record<string, unknown>;
  return Object.fromEntries(
    raw.split(",").map((kv) => {
      const [k, v = ""] = kv.split("=");
      return [k, v === "true" ? true : v === "false" ? false : Number.isFinite(Number(v)) && v !== "" ? Number(v) : v];
    }),
  ) as Record<string, unknown>;
})();
const list = picked ? ENVS.filter((e) => picked.includes(e.id)) : ENVS;

const thermal = () =>
  Bun.spawnSync(["bun", "scripts/thermal.ts"], { stderr: "pipe" })
    .stdout.toString()
    .split("\n")[0]!
    .replace(/^this Mac\s+/, "")
    .trim();

/** SECONDS of play: the intervals between new images [ms], the GPU frames [ms], the render scale and blocks the governors chose */
// (turn: a view placed by a scene — no craft flying it — turned slowly, as a player looking round: held, it is the refinement the game
// measures, its governor leaves the scale at the full one — game/governor.ts — and the floor is the player's in motion)
const PLAY = `(async (seconds, turn) => {
  const r = __bh.renderer, frame = () => new Promise((res) => requestAnimationFrame(() => res(null)));
  const q = (a, p) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.min(b.length - 1, Math.floor(p * b.length))] : 0; };
  r.prof.enabled = false;
  const iv = []; let tl = performance.now(), done = r.completedFrames; const t0 = performance.now(); const f0 = __bh.gpu.frames().completedFrames;
  while (performance.now() - t0 < seconds * 1000) {
    await frame();
    if (turn) { __bh.settings.yaw = (__bh.settings.yaw + 0.25) % 360; __bh.touch(); }
    const now = performance.now();
    if (r.completedFrames !== done) { const n = r.completedFrames - done; for (let i = 0; i < n; i++) iv.push((now - tl) / n); done = r.completedFrames; tl = now; }
  }
  const g = __bh.gpu.frames().durationsMs.slice(-Math.min(400, __bh.gpu.frames().completedFrames - f0));
  const ivs = iv.slice(3);
  return { fps: +(1000 / q(ivs, 0.5)).toFixed(1), ivP50: +q(ivs, 0.5).toFixed(1), ivP95: +q(ivs, 0.95).toFixed(1), gpuP50: +q(g, 0.5).toFixed(1), gpuP95: +q(g, 0.95).toFixed(1), images: ivs.length,
    block: r.lastBlock, budget: +r.frameBudget(__bh.settings).toFixed(1), px: (() => { const c = document.querySelector("canvas"); return c ? c.width + "x" + c.height : "?"; })() };
})`;

interface Row {
  id: string;
  code: string;
  missing: string[];
  env: string | null;
  signals: Record<string, unknown> | null;
  profile: unknown;
  play: {
    fps: number;
    ivP50: number;
    ivP95: number;
    gpuP50: number;
    gpuP95: number;
    images: number;
    block: number;
    budget: number;
    /** the canvas's pixels (the ratio the profile gave, under the tier's cap) */
    px: string;
  };
  holds: boolean;
}

describe.skipIf(!E2E)("the profiles played: the floor in each environment, this machine", () => {
  let app: App;
  const rows: Row[] = [];
  let floor = 30;
  const thermals: string[] = [];
  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true });
    thermals.push(thermal());
    // (FLOOR_NATIVE=1 with E2E_HEADED=1: full screen at the display's own size and scale — the player's Retina ×2, where Game's pixel
    // ratio is 1.25, not the 1 of the lab's 1:1 page; the city's Retina profile, 18 Dec 2026)
    app = await App.boot({ width: 1600, height: 1000, hash: "scene=game:artemis", tiles: true, native: process.env.FLOOR_NATIVE === "1" });
    await app.waitFor("__bh.renderer.firstFrameDoneAt > 0 && !!__bh.machine().fingerprint", 120_000);
    // (the player's game: the Game quality, automatic)
    await app.js(
      `(Object.assign(__bh.settings, { quality: "game", dynamicResolution: true, realtimeSubsampling: "auto", realtimeBudget: 16, fpsCap: 0 }), __bh.touch(), true)`,
    );
    const m = await app.js<{ class: { id: string; floorFps: number } | null }>("__bh.machine()");
    floor = m.class?.floorFps ?? 30;
    if (!process.env.FLOOR_MACHINE) MACHINE = m.class?.id ?? "unknown";
    console.log(`  machine: ${m.class?.id ?? "unknown"} — floor ${floor} images/s`);
  }, 300_000);
  afterAll(() => {
    thermals.push(thermal());
    if (rows.length) {
      const day = new Date().toISOString().slice(0, 10);
      // (a remote job's copy has no .git: the commit it was sent from — scripts/remote.ts KERR_COMMIT)
      const commit = Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"]).stdout.toString().trim() || (process.env.KERR_COMMIT ?? "");
      writeFileSync(
        `${OUT}/${MACHINE}-${day}.json`,
        JSON.stringify(
          { machine: MACHINE, commit, at: new Date().toISOString(), floor, seconds: SECONDS, thermal: thermals, envs: rows },
          null,
          1,
        ),
      );
    }
    app?.close();
    stopServer();
  });

  for (const e of list)
    test(`${e.id}: ${e.label}`, async () => {
      const { missing } = await placeEnv(app, e, DATA_MAX_S);
      // (FLOOR_INJECT: a regression set by hand over the profile — the nightly's positive witness, RM13 —, through the game's own set)
      if (INJECT)
        await app.js(
          `(() => { for (const [k, v] of Object.entries(${JSON.stringify(INJECT)})) __bh.game.set(k, v); __bh.touch(); return 1; })()`,
        );
      // (the environment taken — its dwell — and the governors settled from the load)
      await Bun.sleep(4000);
      const env = await app.js<string | null>("__bh.env().id");
      const profile = await app.js<unknown>("__bh.machine().profile?.settings ?? null");
      // (FLOOR_FREEZE=1: the flight frozen, the view turned — no data streams in: a diagnosis, the stream's share of the spikes)
      if (FREEZE) await app.js("(__bh.freeze(true), true)");
      const play = await app.js<Row["play"]>(`${PLAY}(${SECONDS}, ${!e.earth || FREEZE})`);
      if (FREEZE) await app.js("(__bh.freeze(false), true)");
      const holds = play.fps >= floor && play.ivP95 <= 1.5 * (1000 / floor);
      // (the signals the environment was read from: a view read as another than the plan's says which one misled the classifier)
      const signals = await app.js<Record<string, unknown> | null>("__bh.env().signals");
      rows.push({ id: e.id, code: e.code, missing, env, signals, profile, play, holds });
      console.log(
        `  ${e.id} (${env ?? "?"}): ${play.fps} images/s (p95 ${play.ivP95} ms), GPU ${play.gpuP50}/${play.gpuP95} ms, budget ${play.budget} ms, blocks ${play.block}, canvas ${play.px}; profile ${JSON.stringify(profile)} — ${holds ? "floor held" : "UNDER THE FLOOR"}${missing.length ? ` — MISSING: ${missing.join("; ")}` : ""}`,
      );
      await app.shot(`${OUT}/${MACHINE}-${e.id}.png`);
      expect(play.images).toBeGreaterThan(0);
    }, 600_000);

  test("the floor held in every environment measured", () => {
    const under = rows.filter((r) => !r.holds).map((r) => `${r.id} ${r.play.fps} images/s`);
    console.log(`  under the floor: ${under.join(", ") || "none"}`);
    expect(under).toEqual([]);
  });
});
