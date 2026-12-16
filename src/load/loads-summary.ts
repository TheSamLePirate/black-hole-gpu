// PLAN-REGLAGES-MACHINES C1 and B4 — the loads as the player and the expert read them, and the one action behind them.
//
// - The summary (`loadsSummary`): the register A1 (load/register.ts — each frame's class I/V/A/B, the works with their dates), the one
//   wait state C1 (load/wait-state.ts) and the calibration's notice B4 (load/calibration.ts), put together for reading: counts and
//   shares by class, the wait now, the works running, the last ones ended, the last episodes. The Labo's « Loads » view shows it
//   (ui/loads-ui.ts), __bh.loads.summary() returns it, TARS's `loads` status says it — one reading, three ways.
// - The action (`LoadsAction`): the summary, the calibration's notice, and its stop — the compile meter's button, __bh.loads
//   .calibrationStop() and TARS's `loads` stop_calibration all call `stopCalibration`, which calls Calibrator.stop: no way in has a
//   path of its own (VERIFICATION-FORMELLE §3.2).
// - The words (`noticeLines`, `CLASS_NAMES`): what the meter's line and the Labo say, in French and in English.
// Pure: no DOM, no GPU — tested under Bun (tests/loads-summary.test.ts).

import type { Text } from "../i18n";
import { clock } from "../loading";
import type { CalibrationNotice, CalibrationStopper } from "./calibration";
import type { LoadClass, LoadReport } from "./register";
import type { WaitState } from "./wait-state";

const CLASSES: readonly LoadClass[] = ["I", "V", "A", "B"];
/** at most so many works running, ended, episodes in the summary */
export const SUMMARY_RUNNING = 6;
export const SUMMARY_RECENT = 6;
export const SUMMARY_EPISODES = 4;

export interface LoadsSummary {
  frames: number;
  /** the class of the last frame, the worst since the reset */
  now: LoadClass;
  worst: LoadClass;
  counts: Record<LoadClass, number>;
  /** each class's share of the frames [%], one decimal */
  share: Record<LoadClass, number>;
  longestFrozenMs: number;
  longestHitchMs: number;
  /** the one wait state now: its kind, what, for how long [s], the time announced [s], what the world shows */
  wait: {
    waiting: boolean;
    kind: WaitState["kind"];
    what: string[];
    forS: number | null;
    etaS: number | null;
    world: WaitState["world"];
    background: number;
  };
  /** the works under way, the longest first, their time so far [s] */
  running: { id: string; s: number }[];
  /** the last works ended, the latest first: how long they ran [s], how long ago they ended [s], the worst class they saw */
  recent: { id: string; worst: LoadClass; s: number; agoS: number }[];
  /** the last episodes V, A or B, the latest first */
  episodes: { cls: LoadClass; why: string; s: number; agoS: number; works: string[] }[];
  calibration: CalibrationNotice;
}

const r1 = (x: number) => Math.round(x * 10) / 10;

/** the summary of the register's report, the works running, the wait state and the calibration's notice, at `now` [ms] */
export function loadsSummary(
  report: LoadReport,
  running: readonly { id: string; ms: number }[],
  wait: WaitState,
  calibration: CalibrationNotice,
  now: number,
): LoadsSummary {
  const share = {} as Record<LoadClass, number>;
  for (const c of CLASSES) share[c] = report.frames ? r1((100 * report.counts[c]) / report.frames) : 0;
  const recent = report.works
    .filter((w): w is typeof w & { end: number } => w.end !== null)
    .sort((a, b) => b.end - a.end)
    .slice(0, SUMMARY_RECENT)
    .map((w) => ({ id: w.id, worst: w.worst, s: r1((w.end - w.start) / 1000), agoS: r1((now - w.end) / 1000) }));
  const episodes = report.episodes
    .slice(-SUMMARY_EPISODES)
    .reverse()
    .map((e) => ({ cls: e.cls, why: e.why, s: r1((e.end - e.start) / 1000), agoS: r1((now - e.end) / 1000), works: [...e.works] }));
  return {
    frames: report.frames,
    now: report.now,
    worst: report.worst,
    counts: { ...report.counts },
    share,
    longestFrozenMs: report.longestFrozenMs,
    longestHitchMs: report.longestHitchMs,
    wait: {
      waiting: wait.waiting,
      kind: wait.kind,
      what: [...wait.what],
      forS: wait.since === null ? null : r1((now - wait.since) / 1000),
      etaS: wait.etaS,
      world: wait.world,
      background: wait.background,
    },
    running: [...running]
      .sort((a, b) => b.ms - a.ms)
      .slice(0, SUMMARY_RUNNING)
      .map((w) => ({ id: w.id, s: r1(w.ms / 1000) })),
    recent,
    episodes,
    calibration: calibration,
  };
}

/** what the action reads and does (main.ts: the register, the wait tracker, the calibrator over the renderer) */
export interface LoadsSources {
  now(): number;
  report(): LoadReport;
  running(now: number): { id: string; ms: number }[];
  wait(): WaitState;
  notice(now: number): CalibrationNotice;
  /** Calibrator.stop over the renderer: the keys dropped */
  stop(now: number, by: CalibrationStopper): number;
}

/** The loads' one action: the summary, the calibration's notice and its stop, for the meter, the Labo, __bh and TARS alike. */
export class LoadsAction {
  constructor(private src: LoadsSources) {}

  summary(): LoadsSummary {
    const now = this.src.now();
    return loadsSummary(this.src.report(), this.src.running(now), this.src.wait(), this.src.notice(now), now);
  }

  notice(): CalibrationNotice {
    return this.src.notice(this.src.now());
  }

  /** the calibration stopped by `by`: the keys dropped (0: none was running) */
  stopCalibration(by: CalibrationStopper): { stopped: number } {
    return { stopped: this.src.stop(this.src.now(), by) };
  }
}

/** the classes' names (the Labo's legend) */
export const CLASS_NAMES: Record<LoadClass, Text> = {
  I: { fr: "invisible", en: "invisible" },
  V: { fr: "visible, jouable", en: "visible, playable" },
  A: { fr: "aveugle", en: "blind" },
  B: { fr: "injouable", en: "unplayable" },
};

/** the wait's kinds as said */
export const WAIT_NAMES: Record<WaitState["kind"], Text> = {
  none: { fr: "aucune", en: "none" },
  gpu: { fr: "reprise du GPU", en: "GPU recovery" },
  veil: { fr: "voile d'entrée", en: "entry veil" },
  compile: { fr: "compilation", en: "compiling" },
  data: { fr: "données", en: "data" },
};

/** what the world shows meanwhile */
export const WORLD_NAMES: Record<WaitState["world"], Text> = {
  full: { fr: "tout", en: "all of it" },
  partial: { fr: "en partie", en: "part of it" },
  stage0: { fr: "étage 0", en: "stage 0" },
  held: { fr: "image retenue", en: "image held" },
};

/** the meter's line for a notice: its title and its detail (keys done of total, the time announced), in both languages */
export function noticeLines(n: CalibrationNotice): { title: Text; detail: Text } {
  if (n.phase === "done")
    return {
      title: { fr: "Shaders prêts", en: "Shaders ready" },
      detail: { fr: `${n.total} préparés d'avance`, en: `${n.total} prepared ahead` },
    };
  const eta = n.etaS !== null && n.etaS > 0 ? ` · ~${clock(n.etaS)}` : "";
  const why: Text =
    n.reason === "changed"
      ? { fr: "jeu mis à jour · ", en: "game updated · " }
      : n.reason === "first"
        ? { fr: "premier lancement · ", en: "first launch · " }
        : { fr: "", en: "" };
  return {
    title: { fr: "Préparation des shaders", en: "Preparing shaders" },
    detail: {
      fr: `${why.fr}${n.ready} sur ${n.total}${eta}`,
      en: `${why.en}${n.ready} of ${n.total}${eta}`,
    },
  };
}

/** said once the player stopped it (the toast) */
export const STOPPED_TEXT: Text = {
  fr: "Préparation des shaders arrêtée — elle reprendra au prochain lancement",
  en: "Shader preparation stopped — it resumes at the next launch",
};
