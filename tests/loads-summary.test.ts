import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { type GameHost, gameTools } from "../src/ai/game-tools";
import { AnticipationQueue } from "../src/load/anticipation";
import {
  type CalibrationNotice,
  type CalibrationStorage,
  Calibrator,
  calibrationCounts,
  calibrationNotice,
  NOTICE_DONE_MS,
  type StoppableTarget,
} from "../src/load/calibration";
import { LoadsAction, loadsSummary, noticeLines, STOPPED_TEXT } from "../src/load/loads-summary";
import { LoadRegister } from "../src/load/register";
import { NO_WAIT, waitState } from "../src/load/wait-state";

// PLAN-REGLAGES-MACHINES B4 and C1 (16 Dec 2026) — the calibration announced and stopped, the register read in the Labo:
// - the notice (load/calibration.ts calibrationNotice, Calibrator.notice): idle, running (shown, the keys ready of total, the time
//   announced), done (« Shaders ready » NOTICE_DONE_MS once seen running), stopped (gone);
// - the one action (load/loads-summary.ts LoadsAction) behind the three ways in — the compile meter's Stop (main.ts, "player"),
//   __bh.loads.calibrationStop (automation.ts, "bh"), TARS's `loads` stop_calibration (game-tools.ts, "tars"): each drops the
//   calibration's keys through Calibrator.stop, which says who stopped it;
// - the summary (loadsSummary): the register's counts and shares by class, the wait now, the works running and ended, the episodes.
// Witnesses (rule 3): a stop with keys left is seen (positive: the keys dropped, its author kept), a stop with nothing running
// changes nothing (negative); the other paths' wiring is read in their files (a path of its own would be seen).

/** a renderer as the calibrator sees it, over a real anticipation queue (renderer.calibrate / calibration / stopCalibration) */
function fakeRenderer() {
  const q = new AnticipationQueue();
  const compiled = new Set<number>();
  const r: StoppableTarget & { q: AnticipationQueue; compile(key: number, now: number): void } = {
    q,
    traceFingerprint: "v2",
    keyCensus: { list: () => [] },
    calibrate: (keys) => keys.filter((k) => !compiled.has(k) && q.ask("calibration", k, 0)).length,
    calibration: () => calibrationCounts(q.report().entries, [20]),
    stopCalibration: () => q.dropPending("calibration", 1),
    compile: (key, now) => {
      compiled.add(key);
      q.frame(now, -1, (k) => compiled.has(k));
    },
  };
  return r;
}

const mem = (): CalibrationStorage => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
};

test("the notice: idle, running with the time announced, done shown a few seconds, stopped gone", () => {
  const c = { total: 0, ready: 0, left: 0, dropped: 0, estimateS: null };
  expect(calibrationNotice(c, null, 0, null)).toMatchObject({ phase: "idle", shown: false });
  const run = calibrationNotice({ total: 8, ready: 3, left: 5, dropped: 0, estimateS: 100 }, "changed", 0, null);
  expect(run).toEqual({ phase: "running", shown: true, reason: "changed", total: 8, ready: 3, left: 5, etaS: 100 });
  const done = { total: 8, ready: 8, left: 0, dropped: 0, estimateS: 0 };
  expect(calibrationNotice(done, "changed", 1000, 0)).toMatchObject({ phase: "done", shown: true, etaS: null });
  expect(calibrationNotice(done, "changed", NOTICE_DONE_MS + 1, 0).shown).toBe(false);
  // (done but never seen running — nothing announced)
  expect(calibrationNotice(done, "changed", 10, null).shown).toBe(false);
  expect(calibrationNotice({ total: 8, ready: 2, left: 0, dropped: 6, estimateS: 0 }, "changed", 0, null)).toMatchObject({
    phase: "stopped",
    shown: false,
  });
  // (keys asked by hand: a test's, __bh's)
  expect(calibrationNotice({ ...done, left: 1, ready: 7 }, null, 0, null).reason).toBe("asked");
});

test("the meter's words, French and English: what, the keys ready of all, the time announced; « ready » once in", () => {
  const n: CalibrationNotice = { phase: "running", shown: true, reason: "changed", total: 8, ready: 3, left: 5, etaS: 95 };
  const l = noticeLines(n);
  expect(l.title).toEqual({ fr: "Préparation des shaders", en: "Preparing shaders" });
  expect(l.detail).toEqual({ fr: "jeu mis à jour · 3 sur 8 · ~1:35", en: "game updated · 3 of 8 · ~1:35" });
  expect(noticeLines({ ...n, reason: "asked", etaS: null }).detail).toEqual({ fr: "3 sur 8", en: "3 of 8" });
  // (B4's first launch: the reachable keys' most likely — B1's explorer —, said so)
  expect(noticeLines({ ...n, reason: "first", etaS: null }).detail).toEqual({
    fr: "premier lancement · 3 sur 8",
    en: "first launch · 3 of 8",
  });
  expect(calibrationNotice({ total: 8, ready: 3, left: 5, dropped: 0, estimateS: null }, "first", 0, null).reason).toBe("first");
  expect(noticeLines({ ...n, phase: "done", ready: 8, left: 0, etaS: null }).title.en).toBe("Shaders ready");
  expect(STOPPED_TEXT.fr).toContain("prochain lancement");
});

test("a calibration followed: running while keys compile, done once all are in, « ready » for a few seconds only", () => {
  const r = fakeRenderer();
  const cal = new Calibrator(mem);
  expect(cal.notice(r, 0).phase).toBe("idle");
  expect(r.calibrate([11, 22, 33])).toBe(3);
  let n = cal.notice(r, 10);
  expect(n).toMatchObject({ phase: "running", shown: true, total: 3, ready: 0, left: 3, etaS: 60 });
  r.compile(11, 20);
  expect(cal.notice(r, 30)).toMatchObject({ ready: 1, left: 2, etaS: 40 });
  r.compile(22, 40);
  r.compile(33, 50);
  n = cal.notice(r, 60);
  expect(n).toMatchObject({ phase: "done", shown: true });
  expect(cal.notice(r, 60 + NOTICE_DONE_MS + 1).shown).toBe(false);
});

test("positive witness: the stop with keys left drops them, says who stopped it, the notice gone", () => {
  const r = fakeRenderer();
  const storage = mem();
  const cal = new Calibrator(() => storage);
  r.calibrate([11, 22, 33]);
  r.compile(11, 5);
  expect(cal.notice(r, 6).phase).toBe("running");
  expect(cal.stop(r, 7, "player")).toBe(2);
  expect(cal.stopped).toEqual({ by: "player", at: 7, keys: 2 });
  expect(cal.notice(r, 8)).toMatchObject({ phase: "stopped", shown: false, ready: 1, left: 0 });
  // (the compiled one stays — its kernel there —, the two left dropped)
  expect(r.q.keys()).toEqual([11]);
  expect(cal.state(r).stopped?.by).toBe("player");
});

test("negative witness: a stop with nothing running drops nothing and names no one", () => {
  const r = fakeRenderer();
  const cal = new Calibrator(mem);
  expect(cal.stop(r, 1, "tars")).toBe(0);
  expect(cal.stopped).toBeNull();
  r.calibrate([5]);
  r.compile(5, 2);
  expect(cal.stop(r, 3, "bh")).toBe(0);
  expect(cal.stopped).toBeNull();
});

test("the one action: the meter's, __bh's and TARS's stops reach Calibrator.stop with their author", async () => {
  for (const by of ["player", "bh", "tars"] as const) {
    const r = fakeRenderer();
    const cal = new Calibrator(mem);
    const action = new LoadsAction({
      now: () => 100,
      report: () => new LoadRegister().report(),
      running: () => [],
      wait: () => NO_WAIT,
      notice: (now) => cal.notice(r, now),
      stop: (now, who) => cal.stop(r, now, who),
    });
    r.calibrate([1, 2]);
    if (by === "tars") {
      // (TARS's tool, as he calls it: `loads` stop_calibration, then its status)
      const host = { log: () => [], loads: action } as unknown as GameHost;
      const tool = gameTools(host).find((t) => t.name === "loads")!;
      const out = (await tool.run({ action: "stop_calibration" }, new AbortController().signal)) as { stopped: number };
      expect(out.stopped).toBe(2);
      const again = (await tool.run({ action: "stop_calibration" }, new AbortController().signal)) as { stopped: number; note: string };
      expect(again).toEqual({ stopped: 0, note: "nothing to stop: the shader preparation is stopped" });
      const st = (await tool.run({ action: "status" }, new AbortController().signal)) as { calibration: CalibrationNotice };
      expect(st.calibration.phase).toBe("stopped");
    } else expect(action.stopCalibration(by).stopped).toBe(2);
    expect(cal.stopped?.by).toBe(by);
  }
  // (the wiring of the two other ways in, read in their files: each calls the action with its own author, none drops on its own)
  const main = readFileSync("src/main.ts", "utf8");
  const bh = readFileSync("src/automation.ts", "utf8");
  expect(main).toContain('loadsAction.stopCalibration("player")');
  expect(bh).toContain('calibrationStop: () => c.loadsAction.stopCalibration("bh").stopped');
  expect(bh).not.toContain('anticipation.drop("calibration"');
  expect(main).not.toContain('anticipation.drop("calibration"');
});

test("the summary: counts and shares by class, the wait now, the works running and ended, the last episodes", () => {
  const reg = new LoadRegister();
  let t = 0;
  for (let i = 0; i < 60; i++) reg.frame({ now: (t += 16), fresh: true, simRuns: true, works: i < 30 ? ["scene-tracer"] : [] });
  for (let i = 0; i < 20; i++) reg.frame({ now: (t += 16), fresh: true, simRuns: true, stage0: true, works: ["tiles"] });
  for (let i = 0; i < 20; i++) reg.frame({ now: (t += 16), fresh: true, simRuns: true, inputsHeld: true, works: ["tiles"] });
  const wait = waitState({
    now: t,
    veil: true,
    gpuRecovering: false,
    stages: [{ id: "scene-tracer", label: "", startedAt: t - 2000 }],
    compiles: 1,
    compilingNow: ["main"],
    compileEtaS: 40,
    stage0: false,
    waitingSky: false,
    standIns: 0,
    imageHeld: false,
    tiles: 0,
  });
  const n = calibrationNotice({ total: 2, ready: 1, left: 1, dropped: 0, estimateS: 30 }, "changed", t, null);
  const s = loadsSummary(reg.report(), reg.running(t + 500), { ...wait, since: t - 1500 }, n, t + 500);
  expect(s.frames).toBe(100);
  expect(s.counts).toEqual({ I: 60, V: 20, A: 0, B: 20 });
  expect(s.share).toEqual({ I: 60, V: 20, A: 0, B: 20 });
  expect(s.now).toBe("B");
  expect(s.worst).toBe("B");
  expect(s.wait).toMatchObject({ waiting: true, kind: "veil", what: ["scene-tracer"], forS: 2 });
  expect(s.running).toEqual([{ id: "tiles", s: 1.1 }]);
  expect(s.recent).toEqual([{ id: "scene-tracer", worst: "I", s: 0.5, agoS: 1.6 }]);
  expect(s.episodes.map((e) => `${e.cls} ${e.why}`)).toEqual(["B veil/gpu", "V stage-0"]);
  expect(s.episodes[0]!.works).toEqual(["tiles"]);
  expect(s.calibration.phase).toBe("running");
  // (nothing seen yet: no share divided by zero)
  expect(loadsSummary(new LoadRegister().report(), [], NO_WAIT, n, 0).share).toEqual({ I: 0, V: 0, A: 0, B: 0 });
});

test("the anticipation queue's drop says how many it dropped (the stop's count)", () => {
  const q = new AnticipationQueue();
  q.ask("calibration", 1, 0);
  q.ask("calibration", 2, 0);
  q.ask("title", 3, 0);
  expect(q.drop("calibration", 1)).toBe(2);
  expect(q.drop("calibration", 2)).toBe(0);
  expect(q.keys()).toEqual([3]);
  // (the stop's: only the keys not ready yet — a compiled one stays, not counted as a compile for nothing)
  q.ask("calibration", 4, 3);
  q.ask("calibration", 5, 3);
  q.frame(4, -1, (k) => k === 4);
  expect(q.dropPending("calibration", 5)).toBe(1);
  expect(q.keys().sort()).toEqual([3, 4]);
  expect(q.report().wasted).toBe(0);
});
