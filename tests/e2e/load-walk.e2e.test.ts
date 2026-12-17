import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CLASS_RANK, type LoadClass } from "../../src/load/graph/schema";
import { CURRENT_LOAD_GRAPH } from "../../src/load/graph/current";
import { App, E2E, stopServer } from "./lib/app";
import { HELD_JS } from "./lib/held";

// contract — the first measured walk (PLAN-REGLAGES-MACHINES A3 = PLAN-VERIFICATION-CHARGEMENTS VC6): by ship, from the page's
// opening to Gargantua, then the Earth from orbit chosen in game, Gargantua again, the GPU lost — once on a fresh Chrome profile
// (cold: no shader cache), once more on the same profile (warm: the returning player's launch). Each step is a transition of the
// loadings' graph (src/load/graph/current.ts, its class DECLARED from reading the code); the loads' register (__bh.loads, A1) gives
// its class OBSERVED — the worst of the frames between the step's start and its end — with the time spent in V, A and B and the
// works under way. A film strip, one picture a second, is kept for each step.
// (15 Dec 2026, PLAN-REGLAGES-MACHINES C6 — the other transitions under the same mechanism: the Ranger's own voyage to the Moon (T11),
// a placement by the tools — hovering over Edwards — (T6, the road of T7/T8's missions, lessons and rooms), a save loaded (T9).
// Each second also reads the wait's mechanism: stage 0 standing in, the flight held by the wait (C5 — a second with stage 0 drawing
// and nothing holding the flight is « blind »: none expected), the cockpit view taken (C3).)
// (16 Dec 2026, « Fin de B »: the aircraft too — the F-35 taken and placed cruising over Edwards, the A320 over Paris-Le Bourget, each
// held by its autopilot (T17 + T6), between the save and Gargantua.)
//
// What it learns: passing, every step of the walk reached, its observed class written next to its declared one (an observed class
// worse than the declared one is a defect, dated in the report and the journal; a better one settles a « ? » or corrects the map);
// failing, which step did not end (its cap, what was still compiling) or a JS error.
// Done when: both passes walked, the report written (docs/progress/verification/load-walk-last.json), 0 JS error.
// Duration: ~6–10 min on this Mac (two boots, the kernels compiled cold once).
// Env: MACHINE (the class id — kerr-mini, m1max —, default « unknown »: never the host's name), WALK_OUT (the strips, default remote-results/load-walk), STRIP=0 (no pictures),
// WALK_COLD=1 (the cold pass empties Chrome's GPU-process Metal cache first — kernel-compile.e2e's KC_COLD: macOS keeps that cache
// across Chrome profiles, so a fresh profile alone is a warm compile — first walks, 15 Dec 2026: the launch 43.4 s on the first run
// after a shader change, 3.2 s on a fresh profile next. Only on the lab's mini, nothing else of Chrome running there).

// (never the host's name — it carries its owner's: the class id, given — kerr-mini, m1max —, else « unknown »)
const MACHINE = process.env.MACHINE ?? "unknown";
const OUT = process.env.WALK_OUT ?? "remote-results/load-walk";
const STRIP = process.env.STRIP !== "0";
const PROFILE = `${tmpdir()}/kerr-load-walk-profile`;

const KERNELS_IN =
  "(() => { const r = __bh.renderer, c = r.frameCompleteness(); return c.complete && c.standIns.length === 0 && !r.skyWaiting && r.sceneFresh; })()";
const COMPILING =
  "(() => { const c = __bh.renderer.frameCompleteness(); return [...c.compiling, ...c.standIns.map((s) => 'stand-in ' + s)].join(', ') || (__bh.renderer.skyWaiting ? 'the waiting sky' : 'nothing'); })()";
const IN_GAME = `!document.querySelector("[data-testid=entry]") && __bh.camera.piloting && ${KERNELS_IN} && __bh.loads.report().now === "I"`;

interface Step {
  id: string;
  /** the graph's transitions it walks (the first one's class is the declared one) */
  transitions: string[];
  label: string;
  /** what the player does (null: the page's opening, begun at boot) */
  act: ((app: App) => Promise<void>) | null;
  /** its end: what the player can use again */
  until: string;
  cap: number;
}

const STEPS: Step[] = [
  {
    id: "open",
    transitions: ["T1", "T2"],
    label: "the page opened → the title usable, its first image",
    act: null,
    until: `!!document.querySelector("[data-testid=title-mode-ship]") && __bh.renderer.firstFrameDoneAt > 0`,
    cap: 180,
  },
  {
    id: "launch",
    transitions: ["T4"],
    label: "the title → by ship, the Ranger, Gargantua's side (the entry's veil)",
    act: async (app) => {
      await app.click("[data-testid=title-mode-ship]");
      await app.waitFor(`!!document.querySelector(".tt-root [data-mode=ship]")`, 10_000);
      await Bun.sleep(500);
      await app.click("[data-testid=title-vessel-ranger]");
      await app.waitFor(`document.querySelector(".tt-root [data-mode=ship]")?.dataset.vessel === "ranger"`, 5000);
      await app.js(`(document.querySelector("[data-testid=title-ship-dest-gargantua]").scrollIntoView({ block: "center" }), true)`);
      await Bun.sleep(500);
      await app.click("[data-testid=title-ship-dest-gargantua]");
    },
    until: `__bh.settings.vessel === "ranger" && __bh.settings.target === "wormhole" && ${IN_GAME}`,
    cap: 300,
  },
  {
    id: "earth",
    transitions: ["T5"],
    label: "a scene chosen in game: the Earth, the Himalaya from orbit",
    act: async (app) => {
      await app.js(`(__bh.preset("Earth: the Himalaya from orbit"), true)`);
    },
    until: IN_GAME,
    cap: 300,
  },
  {
    id: "voyage",
    transitions: ["T11"],
    label: "the Ranger's own voyage, from the Earth's orbit to the Moon",
    act: async (app) => {
      const why = await app.js<string | null>(`(__bh.settings.voyageWho = "ship", __bh.goTo("moon"))`);
      if (why) throw new Error(`no voyage: ${why}`);
    },
    until: `!__bh.voyage() && __bh.settings.target === "moon" && ${IN_GAME}`,
    cap: 180,
  },
  {
    id: "hover",
    transitions: ["T6"],
    label: "a placement by the tools: the Ranger hovering 1.5 km over Edwards (the game by the Moon saved first)",
    act: async (app) => {
      await app.js(
        `(window.__walkSave = JSON.stringify(__bh.game.snapshot("walk")), __bh.game.hoverOver("earth", 34.9, -117.88, 1.5), true)`,
      );
    },
    until: IN_GAME,
    cap: 180,
  },
  {
    id: "save",
    transitions: ["T9"],
    label: "a save loaded: back by the Moon",
    act: async (app) => {
      await app.js(`(__bh.freeze(false), __bh.game.importSave(window.__walkSave, false), true)`);
    },
    until: IN_GAME,
    cap: 180,
  },
  // (16 Dec 2026, Sam's go — PLAN-REGLAGES-MACHINES « Fin de B »: the aircraft's walks, A3's F-35 and A320. Each: the craft changed
  // (T17), then placed in flight by the tools (T6) and held — thrust, autopilot, autothrottle (lib/held.ts, E2E-VOLS rule 13) —, so it
  // cruises the step through; its end: the craft the active one and the game in (its kernels, its data). The change of craft in the
  // flight's own step: the simulation running (E2E-VOLS §5.2).)
  {
    id: "f35",
    transitions: ["T17", "T6"],
    label: "the F-35 taken, then placed cruising 3 000 m over Edwards, held",
    act: async (app) => {
      await app.js(`(() => { __bh.freeze(false); __bh.settings.vessel = "f35"; __bh.settings.wind = 0; return 1; })()`);
      await app.waitFor(`__bh.fleet.active === "f35"`, 30_000);
      await app.js(`(__bh.game.flyAt(34.95, -117.8, 3000, 90, 180), true)`);
      await app.js(HELD_JS);
    },
    until: `__bh.fleet.active === "f35" && ${IN_GAME}`,
    cap: 240,
  },
  {
    id: "a320",
    transitions: ["T17", "T6"],
    label: "the A320 taken, then placed cruising 3 000 m north-east of Paris-Le Bourget, held",
    act: async (app) => {
      await app.js(`(() => { __bh.settings.vessel = "a320"; return 1; })()`);
      await app.waitFor(`__bh.fleet.active === "a320"`, 30_000);
      await app.js(`(__bh.game.flyAt(49.05, 2.6, 3000, 270, 130), true)`);
      await app.js(HELD_JS);
    },
    until: `__bh.fleet.active === "a320" && ${IN_GAME}`,
    cap: 300,
  },
  {
    id: "gargantua",
    transitions: ["T5"],
    label: "a scene chosen in game: Gargantua again, along the disk",
    act: async (app) => {
      await app.js(`(__bh.preset("Interstellar: along the disk (the film's close pass)"), true)`);
    },
    until: IN_GAME,
    cap: 300,
  },
  {
    id: "gpu-loss",
    transitions: ["T28"],
    label: "the GPU device lost, recovered",
    act: async (app) => {
      await app.js(`(__bh.gpu.lose("browser"), true)`);
      await Bun.sleep(500);
    },
    until: `__bh.gpu.generation() > 1 && ${IN_GAME}`,
    cap: 180,
  },
];

interface Ep {
  cls: LoadClass;
  start: number;
  end: number;
  works: string[];
  why: string;
}
interface StepResult {
  id: string;
  transitions: string[];
  label: string;
  declared: LoadClass;
  observed: LoadClass;
  verdict: "as declared" | "worse than declared" | "better than declared";
  seconds: number;
  ended: boolean;
  /** the kernels' key before the step and at its end (a scene's change shows in it) */
  keys: [number, number];
  missing: string;
  /** time spent in each class during the step [ms] */
  ms: Record<LoadClass, number>;
  /** its episodes A and B, and its longest V */
  episodes: { cls: LoadClass; ms: number; why: string; works: string[] }[];
  frames: string[];
  /** C6: the wait's mechanism read each second — stage 0 drawing, the flight held by the wait, blind (stage 0 drawing, nothing
   *  holding the flight), the cockpit view taken */
  wait: { seconds: number; stage0: number; held: number; blind: number; forced: number };
  /** the page's frames during the step (rAF, recorded from the boot on): their intervals' median, 95th percentile and longest [ms], how
   *  many over 250 ms — the saccade of a compile under way (16 Dec 2026, « Fin de B »: ≈ 0.7 s read on the strips the 15th) */
  pace: { frames: number; medianMs: number; p95Ms: number; maxMs: number; over250: number };
}

/** Chrome's GPU-process Metal cache emptied (tests/e2e/probes/kernel-compile.e2e.test.ts) — the true cold of a first launch */
function emptyMetalCache() {
  const base = Bun.spawnSync(["getconf", "DARWIN_USER_CACHE_DIR"]).stdout.toString().trim();
  for (const app of ["com.google.Chrome.helper", "com.google.Chrome"])
    for (const sub of ["com.apple.metal", "com.apple.metalfe"]) {
      const dir = join(base, app, sub);
      try {
        for (const f of readdirSync(dir)) rmSync(join(dir, f), { recursive: true, force: true });
      } catch {
        /* (none yet) */
      }
    }
}

const declaredOf = (ids: string[], pass: "cold" | "warm"): LoadClass => {
  let worst: LoadClass = "I";
  for (const id of ids) {
    const t = CURRENT_LOAD_GRAPH.transitions.find((x) => x.id === id);
    if (!t) throw new Error(`no transition ${id} in the graph`);
    const c = t[pass];
    if (CLASS_RANK[c] > CLASS_RANK[worst]) worst = c;
  }
  return worst;
};

const result: {
  machine: string;
  commit: string;
  at: string;
  passes: {
    pass: string;
    steps: StepResult[];
    keys: { mismatches: number; census: unknown[] };
    /** B3: the kernels asked ahead and their fate (in time, late, wasted); B4: the calibration's state */
    anticipation?: unknown;
    calibration?: unknown;
  }[];
} = {
  machine: MACHINE,
  commit: Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"]).stdout.toString().trim(),
  at: new Date().toISOString(),
  passes: [],
};

describe.skipIf(!E2E)("the loads' walk: by ship from the page to Gargantua, cold then warm", () => {
  let app: App | null = null;
  afterAll(() => {
    app?.close();
    stopServer();
    if (result.passes.length) {
      mkdirSync("docs/progress/verification", { recursive: true });
      writeFileSync("docs/progress/verification/load-walk-last.json", JSON.stringify(result, null, 1));
      console.log("  written: docs/progress/verification/load-walk-last.json");
    }
  });

  const walk = async (pass: "cold" | "warm") => {
    if (pass === "cold") {
      rmSync(PROFILE, { recursive: true, force: true });
      if (process.env.WALK_COLD === "1") emptyMetalCache();
    }
    mkdirSync(`${OUT}/${pass}`, { recursive: true });
    app = await App.boot({ width: 1440, height: 900, profile: PROFILE });
    // (every frame's time from here on — the steps' pace read from it; at most the last 30 000)
    await app.js(
      `(() => { const t = (window.__walkFrames = []); const f = (x) => { t.push(x); if (t.length > 30000) t.splice(0, 5000); requestAnimationFrame(f); }; requestAnimationFrame(f); return 1; })()`,
    );
    const steps: StepResult[] = [];
    // (B1: the keys reached and the pure key's mismatches, read before each step and at the end — a GPU loss makes a new renderer,
    // its census and its count begin again: each renderer's kept by its generation)
    const census = new Map<number, { key: number; parts: string[]; frames: number }>();
    const mismatchesBy = new Map<number, number>();
    const collect = async () => {
      const k = await app!.js<{ gen: number; mismatches: number; census: { key: number; parts: string[]; frames: number }[] }>(
        "({ gen: __bh.gpu.generation(), mismatches: __bh.renderer.keyMismatches, census: __bh.renderer.keyCensus.list().map((e) => ({ key: e.key, parts: e.parts, frames: e.frames })) })",
      );
      mismatchesBy.set(k.gen, k.mismatches);
      for (const e of k.census) {
        const had = census.get(e.key);
        census.set(e.key, had && had.frames > e.frames ? had : e);
      }
    };
    for (const s of STEPS) {
      await collect();
      const t0 = s.act ? await app.js<number>("performance.now()") : 0;
      const key0 = await app.js<number>("__bh.renderer.featureKey");
      if (s.act) await s.act(app);
      const frames: string[] = [];
      const wall0 = Date.now();
      let ended = false;
      const wait = { seconds: 0, stage0: 0, held: 0, blind: 0, forced: 0 };
      for (let i = 0; ; i++) {
        const tick = Date.now();
        const w = await app
          .js<{ s0: boolean; h: string | null; f: boolean }>(
            "({ s0: __bh.loads.stage0().now, h: __bh.held(), f: __bh.loads.waitView().phase === 'forced' })",
          )
          .catch(() => null);
        if (w) {
          wait.seconds++;
          if (w.s0) wait.stage0++;
          if (w.h === "wait") wait.held++;
          if (w.s0 && w.h === null) wait.blind++;
          if (w.f) wait.forced++;
        }
        // (a scene's change takes a frame or more to reach the renderer: never ended before 1.5 s, the old scene's state not read as
        // the new one's — first walk, 15 Dec: the Earth « ready » in 0.5 s)
        ended =
          (!s.act || Date.now() - wall0 >= 1500) &&
          (await app.js<boolean>(`(() => { try { return !!(${s.until}); } catch { return false; } })()`)) === true;
        if (STRIP && frames.length < 60) {
          const f = `${OUT}/${pass}/${s.id}-${String(i).padStart(3, "0")}.jpg`;
          try {
            const r = await app.cdp.send<{ data: string }>("Page.captureScreenshot", {
              format: "jpeg",
              quality: 55,
              clip: { x: 0, y: 0, width: 1440, height: 900, scale: 0.25 },
            });
            await Bun.write(f, Buffer.from(r.data, "base64"));
            frames.push(f);
          } catch {
            // (the page busy — a GPU loss —: no picture that second)
          }
        }
        if (ended || Date.now() - wall0 > s.cap * 1000) break;
        await Bun.sleep(Math.max(0, 1000 - (Date.now() - tick)));
      }
      const missing = ended ? "" : await app.js<string>(COMPILING).catch(() => "?");
      const t1 = await app.js<number>("performance.now()");
      // (the page's opening counted from its navigation — its clock's zero —, not from the boot's return)
      const seconds = s.act ? (Date.now() - wall0) / 1000 : t1 / 1000;
      const key1 = await app.js<number>("__bh.renderer.featureKey");
      const rep = await app.js<{ episodes: Ep[] }>("__bh.loads.report()");
      const ms: Record<LoadClass, number> = { I: 0, V: 0, A: 0, B: 0 };
      const eps: StepResult["episodes"] = [];
      let observed: LoadClass = "I";
      for (const e of rep.episodes) {
        const a = Math.max(e.start, t0),
          b = Math.min(e.end, t1);
        if (b <= a) continue;
        ms[e.cls] += b - a;
        if (CLASS_RANK[e.cls] > CLASS_RANK[observed]) observed = e.cls;
        if (e.cls !== "V" || b - a >= 500) eps.push({ cls: e.cls, ms: Math.round(b - a), why: e.why, works: e.works.slice(0, 12) });
      }
      for (const k of Object.keys(ms) as LoadClass[]) ms[k] = Math.round(ms[k]);
      const pace = await app.js<StepResult["pace"]>(`(() => {
        const t = window.__walkFrames.filter((x) => x >= ${t0} && x <= ${t1}), d = t.slice(1).map((x, i) => x - t[i]).sort((a, b) => a - b);
        const q = (f) => d.length ? +d[Math.min(d.length - 1, Math.floor(f * d.length))].toFixed(1) : 0;
        return { frames: t.length, medianMs: q(0.5), p95Ms: q(0.95), maxMs: d.length ? +d[d.length - 1].toFixed(1) : 0, over250: d.filter((x) => x > 250).length };
      })()`);
      const declared = declaredOf(s.transitions, pass);
      const verdict =
        CLASS_RANK[observed] > CLASS_RANK[declared]
          ? "worse than declared"
          : CLASS_RANK[observed] < CLASS_RANK[declared]
            ? "better than declared"
            : "as declared";
      steps.push({
        id: s.id,
        transitions: s.transitions,
        label: s.label,
        declared,
        observed,
        verdict,
        seconds: +seconds.toFixed(1),
        ended,
        keys: [key0, key1],
        missing,
        ms,
        episodes: eps.slice(0, 20),
        frames,
        wait,
        pace,
      });
      console.log(
        `  ${pass} ${s.id} (${s.transitions.join("+")}): ${seconds.toFixed(1)} s${ended ? "" : ` — NOT ENDED (${missing})`}; declared ${declared}, observed ${observed} (${verdict}); V ${ms.V} ms, A ${ms.A} ms, B ${ms.B} ms; key ${key0} → ${key1}; wait: stage 0 ${wait.stage0}/${wait.seconds} s, held ${wait.held}, blind ${wait.blind}, cockpit taken ${wait.forced}`,
      );
      console.log(
        `      pace: ${pace.frames} frames, median ${pace.medianMs} ms, p95 ${pace.p95Ms}, longest ${pace.maxMs}, ${pace.over250} over 250 ms`,
      );
      for (const e of eps.filter((x) => x.cls === "A" || x.cls === "B"))
        console.log(`      ${e.cls} ${e.ms} ms (${e.why}): ${e.works.join(", ")}`);
      await app.js(`__bh.loads.mark("walk:${s.id}:end")`);
    }
    // (B1: the pure key agreed with the renderer's on every frame; the keys this pass reached, with their parts — the list B3 and B4
    // work from)
    await collect();
    const keys = { mismatches: [...mismatchesBy.values()].reduce((a, b) => a + b, 0), census: [...census.values()] };
    console.log(`  ${pass}: ${keys.census.length} kernel keys reached, ${keys.mismatches} key mismatches`);
    for (const k of keys.census) console.log(`      ${k.key} (${k.frames} frames): ${k.parts.join(", ")}`);
    // (B3/B4: what the anticipation asked and what became of it; the calibration — none on a first profile: nothing kept yet)
    const anticipation = await app.js<{ asked: number; inTime: number; late: number; wasted: number; headStartMs: number | null }>(
      "(() => { const r = __bh.loads.anticipation(); return { ...r, entries: r.entries.slice(-40) }; })()",
    );
    const calibration = await app.js<unknown>(
      "(() => { const c = __bh.loads.calibration(); return { ...c, stored: { calibrated: c.stored.calibrated, keys: c.stored.keys.length } }; })()",
    );
    console.log(
      `  ${pass}: anticipation — ${anticipation.asked} asked, ${anticipation.inTime} in time (head start ${anticipation.headStartMs ?? "—"} ms), ${anticipation.late} late, ${anticipation.wasted} wasted`,
    );
    result.passes.push({ pass, steps, keys, anticipation, calibration });
    const errors = app.cdp.errors.filter((e) => !/WebGPU device lost/i.test(e));
    app.close();
    app = null;
    return { steps, errors, mismatches: keys.mismatches };
  };
  // (B's end — PLAN-REGLAGES-MACHINES: no compile leaves a frozen image — since B2, stage 0 draws when no kernel can: the walk's
  // A episodes, none expected)
  // (C's end: no second with stage 0 drawing and the flight running — C5 —, each walk's transitions included)
  const frozen = (steps: StepResult[]) => [
    ...steps.flatMap((s) => s.episodes.filter((e) => e.cls === "A").map((e) => `${s.id}: A ${e.ms} ms (${e.why})`)),
    ...steps.filter((s) => s.wait.blind > 0).map((s) => `${s.id}: ${s.wait.blind} s blind (stage 0, the flight running)`),
  ];

  test("cold: a fresh Chrome profile, no shader cache", async () => {
    const { steps, errors, mismatches } = await walk("cold");
    expect(steps.filter((s) => !s.ended).map((s) => s.id)).toEqual([]);
    expect(mismatches).toBe(0);
    expect(errors).toEqual([]);
    expect(frozen(steps)).toEqual([]);
  }, 1_800_000);

  test("warm: the same profile again — the returning player", async () => {
    const { steps, errors, mismatches } = await walk("warm");
    expect(steps.filter((s) => !s.ended).map((s) => s.id)).toEqual([]);
    expect(mismatches).toBe(0);
    expect(errors).toEqual([]);
    expect(frozen(steps)).toEqual([]);
  }, 1_800_000);
});
