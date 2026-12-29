// The game's exercises for a crew's console (docs/PLAN-CREW-TOUS-APPAREILS.md L5; net/instruments-school.ts, net/crewcmd-school.ts the
// blocks): the one under way, whichever it is — read from the controller's own runs, those of controller/activity.ts, the helicopter's and
// the drone's —, and the lists of those the craft flown has, their bests. In the simulator only.
import type { CameraController } from "../controls";
import { ACTIVITIES } from "../controller/activity";
import { aeroBests } from "../controller/aerobatics";
import { bests as challengeBests, MISS_PENALTY } from "../controller/challenge";
import { heliTaskBests } from "../controller/helitask";
import { campaignDone } from "../controller/spacemission";
import { spaceBests } from "../controller/spacechallenge";
import { droneApi } from "../drone/api";
import { DRONE_COURSES } from "../drone/courses";
import { DRONE_LESSONS } from "../drone/lessons";
import { fleet } from "../fleet";
import { FIGURES, type FigureId } from "../game/aerobatics";
import { AIR_MISSIONS } from "../game/airmissions";
import { CHALLENGES } from "../game/challenges";
import { LESSONS } from "../game/lessons";
import { SCENARIOS } from "../game/scenarios";
import { scoreText, SPACE_CHALLENGES } from "../game/spacechallenges";
import { SPACE_LESSONS, stepsOf } from "../game/spacecourse";
import { chapterOpen, objText, SPACE_MISSIONS } from "../game/spacemissions";
import { VIEWS } from "../game/views";
import { HELI_TASKS } from "../heli/tasks";
import { translateTo } from "../i18n";
import { type SchoolItem, type SchoolList, schoolLists } from "../net/crewcmd-school";
import type { InstrumentExo } from "../net/instruments-school";
import { C_MPS } from "../units";
import { bothWords } from "./crew-alerts";
import { myMissions } from "./missioneditor";

type Both = { fr: string; en: string };
const NONE: Both = { fr: "", en: "" };
const cut = (w: Both, n: number): Both => {
  const c = (s: string) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
  return { fr: c(w.fr), en: c(w.en) };
};
const said = (s: string | null | undefined, n = 80) => (s ? cut(bothWords(s), n) : NONE);
/** a challenge's result — « its title — 118.2 s · GOLD · best » —, its title off (shown above it), each part in both languages */
const resultSaid = (text: string | null | undefined): Both => {
  const w = (text ?? "")
    .slice((text ?? "").indexOf(" — ") + 1)
    .replace(/^— /, "")
    .split(" · ")
    .map(bothWords);
  return cut({ fr: w.map((x) => x.fr).join(" · "), en: w.map((x) => x.en).join(" · ") }, 140);
};
type Goal = InstrumentExo["goals"][number];
const steps = (names: Both[], at: number): Goal[] =>
  names.map((l, i) => ({ l: cut(l, 80), s: i < at ? "done" : i === at ? "now" : "todo", more: false }));
/** at most 12 of them: about the one under way */
const near = (g: Goal[]) => {
  const at = Math.max(
    0,
    g.findIndex((x) => x.s === "now"),
  );
  const from = Math.max(0, Math.min(at - 4, g.length - 12));
  return g.slice(from, from + 12);
};
const EMPTY: Omit<InstrumentExo, "kind" | "id" | "title"> = {
  by: "",
  how: "",
  step: 0,
  steps: 0,
  say: NONE,
  t: null,
  limit: null,
  goals: [],
  rows: [],
  over: false,
  result: NONE,
  marks: null,
};
const some = (x: number | null | undefined, d = 1) => (typeof x === "number" && Number.isFinite(x) ? Number(x.toFixed(d)) : null);

/** The exercise under way (null: none): one at a time in the game, a part of another (a mission's fight, a lesson's figure) as its whole. */
export function exerciseNow(c: CameraController): InstrumentExo | null {
  const M = c.mission;
  if (M) {
    const R = M.run,
      spec = R.spec;
    const goals = spec.objectives
      .filter((o) => R.state[o.id] !== "waiting")
      .map((o): Goal => {
        const s = R.state[o.id];
        return { l: said(o.text), s: s === "done" ? "done" : s === "failed" ? "failed" : "now", more: !!o.optional };
      });
    const todo = goals.find((g) => g.s === "now" && !g.more) ?? goals.find((g) => g.s === "now");
    return {
      ...EMPTY,
      ...{ kind: "mission", id: spec.id.slice(0, 40), title: said(spec.title), say: todo?.l ?? NONE },
      ...{ step: goals.filter((g) => g.s === "done").length, steps: spec.objectives.length },
      ...{ t: some(R.t, 0), limit: spec.limit ?? null, goals: near(goals) },
      ...{ over: R.status !== "flying", result: said(R.why, 140) },
    };
  }
  const L = c.course;
  if (L) {
    const S = L.run?.steps ?? [];
    const at = L.run?.i ?? 0;
    const l = LESSONS.find((x) => x.id === L.id);
    return {
      ...EMPTY,
      ...{ kind: "lesson", id: L.id, title: said(l?.title ?? L.id), step: S.length ? at + 1 : 0, steps: S.length },
      how: L.mode,
      by: S[at]?.who === "you" || L.mode === "try" ? "you" : "tars",
      say: said(L.said || S[at]?.name, 200),
      ...{
        t: some(L.run?.t, 0),
        goals: near(
          steps(
            S.map((s) => said(s.name)),
            at,
          ),
        ),
      },
    };
  }
  const X = c.chal;
  if (X) {
    const d = X.def;
    const rows =
      d.kind === "gates"
        ? [{ l: { fr: "Portes manquées", en: "Gates missed" }, v: `${X.missed}${X.missed ? ` · +${X.missed * MISS_PENALTY} s` : ""}` }]
        : [];
    return {
      ...EMPTY,
      ...{ kind: "challenge", id: d.id, title: cut(d.title, 80), say: cut(d.brief, 200) },
      ...{ step: Math.min(X.next + 1, X.gates.length), steps: X.gates.length },
      t: some(d.kind === "gates" ? X.t + X.missed * MISS_PENALTY + X.over : X.t),
      ...{ rows, over: X.status !== "run", result: resultSaid(X.result?.text) },
      marks: X.result && d.kind !== "gates" ? some(X.result.score, 0) : null,
    };
  }
  const Q = c.qual;
  if (Q)
    return {
      ...EMPTY,
      ...{ kind: "qual", id: Q.id, title: { fr: "Qualification d'appontage", en: "Carrier qualification" }, by: Q.auto ? "tars" : "you" },
      ...{ step: Math.min(Q.passes.length + 1, Q.need), steps: Q.need, t: some(Q.t, 0) },
      say: { fr: "Une passe notée par l'officier d'appontage", en: "A pass graded by the LSO" },
      goals: Q.passes.slice(-12).map((p): Goal => ({ l: said(p.grade), s: "done", more: false })),
    };
  const F = c.combat;
  if (F && !F.def.mission) {
    const T = F.world.targets;
    const down = T.filter((x) => !x.alive).length;
    return {
      ...EMPTY,
      ...{ kind: "fight", id: F.def.id, title: cut(F.def.title, 80), say: cut(F.def.brief, 200), step: down, steps: T.length },
      ...{ t: some(F.t, 0), limit: some(F.def.limit < 1e6 ? F.def.limit : null, 0) },
      ...{ over: F.status !== "run", result: said(F.result, 140) },
      rows: [{ l: { fr: "Abattus", en: "Down" }, v: `${down}/${T.length}` }],
    };
  }
  const A = c.aero ?? c.aeroPending;
  if (A) {
    const f = FIGURES[A.id as FigureId];
    // (a figure is marked out of 20)
    const marks = c.aero?.result ? c.aero.result.score * 5 : null;
    return {
      ...EMPTY,
      ...{ kind: "figure", id: A.id, title: f ? said(f.name) : { fr: "Programme de voltige", en: "Aerobatic box" } },
      ...{ by: A.mode === "demo" ? "tars" : "you", say: f ? said(f.brief, 200) : NONE, t: some(c.aero?.t) },
      ...{ over: c.aero?.status === "done", marks: some(marks, 0) },
    };
  }
  const P = c.spaceMission;
  if (P) {
    const spent = (c.spent - P.spent0) * C_MPS;
    const B = P.M.budget;
    return {
      ...EMPTY,
      ...{ kind: "mission", id: String(P.M.id).slice(0, 40), title: said(P.M.title), step: P.i + 1, steps: P.M.objectives.length },
      say: said(P.M.objectives[P.i] ? objText(P.M.objectives[P.i]!) : "", 200),
      ...{ t: some(P.t, 0), limit: B?.timeS ?? null },
      goals: near(
        P.M.objectives.map(
          (o, i): Goal => ({
            l: said(objText(o)),
            s: P.results[i] ? (P.results[i].ok ? "done" : "failed") : i === P.i ? "now" : "todo",
            more: false,
          }),
        ),
      ),
      rows: [{ l: { fr: "Δv dépensé", en: "Δv spent" }, v: `${spent.toFixed(0)}${B?.dv ? ` / ${B.dv}` : ""} m/s` }],
    };
  }
  const D = c.spaceChal;
  if (D) {
    const C = D.C;
    const now = C.metric === "time" ? D.t : C.metric === "dv" ? (c.spent - D.spent0) * C_MPS : C.metric === "gmax" ? D.gMax : null;
    return {
      ...EMPTY,
      ...{ kind: "challenge", id: C.id, title: said(C.title), say: said(C.brief, 200), t: some(D.t, 0), limit: C.max },
      rows: [
        ...(now === null ? [] : [{ l: { fr: "Maintenant", en: "Now" }, v: scoreText(C, now) }]),
        { l: { fr: "Or", en: "Gold" }, v: scoreText(C, C.medals[0]) },
        { l: { fr: "Argent", en: "Silver" }, v: scoreText(C, C.medals[1]) },
        { l: { fr: "Bronze", en: "Bronze" }, v: scoreText(C, C.medals[2]) },
      ],
    };
  }
  const O = c.spaceCourse;
  if (O) {
    const S = stepsOf(O.lesson, O.mode);
    const s = S[O.step];
    return {
      ...EMPTY,
      how: O.mode,
      ...{ kind: "lesson", id: O.lesson.id, title: said(O.lesson.title), step: Math.min(O.step + 1, S.length), steps: S.length },
      ...{ by: s?.who === "tars" && O.mode !== "try" ? "tars" : "you", say: said(s?.say, 200), over: O.done },
      goals: near(
        steps(
          S.map((x) => said(x.name)),
          O.step,
        ),
      ),
    };
  }
  return heliExo(c) ?? droneExo(c);
}
function heliExo(c: CameraController): InstrumentExo | null {
  const s = c.flownHeli() ? c.heliTaskState() : null;
  const X = s && c.heliTask?.task;
  if (!s || !X) return null;
  const at = c.heliTask!.run.step;
  return {
    ...EMPTY,
    ...{ kind: X.kind === "rescue" ? "rescue" : "lesson", id: X.id, title: cut(X.title, 80), step: s.step, steps: s.steps },
    ...{
      say: X.steps[at] ? cut(X.steps[at].say, 200) : NONE,
      t: some(s.time, 0),
      goals: near(
        steps(
          X.steps.map((q) => q.say),
          at,
        ),
      ),
    },
    ...{ over: s.state !== "flown", marks: some(s.marks, 0) },
    result: s.state === "failed" ? { fr: "Manqué", en: "Failed" } : s.state === "done" ? { fr: "Réussi", en: "Done" } : NONE,
  };
}
function droneExo(c: CameraController): InstrumentExo | null {
  if (fleet.active !== "drone") return null;
  const s = droneApi(c).state();
  const l = s?.lesson,
    R = s?.race;
  const X = l && DRONE_LESSONS.find((q) => q.id === l.id);
  if (l && X)
    return {
      ...EMPTY,
      ...{ kind: "lesson", id: X.id, title: cut(X.title, 80), step: Math.min(l.step, l.steps), steps: l.steps, over: l.done },
      ...{ say: l.done ? NONE : cut(X.steps[Math.min(l.step, l.steps) - 1]!.say, 200), marks: some(l.marks, 0) },
      goals: near(
        steps(
          X.steps.map((q) => q.say),
          l.done ? X.steps.length : l.step - 1,
        ),
      ),
    };
  const K = R && DRONE_COURSES.find((q) => q.id === R.course);
  if (!R || !K) return null;
  const sec = (x: number | null) => (x === null ? "—" : `${x.toFixed(2)} s`);
  return {
    ...EMPTY,
    ...{
      kind: "race",
      id: K.id,
      title: cut(K.title, 80),
      by: R.demo ? "tars" : "you",
      step: Math.min(R.gate + 1, R.gates),
      steps: R.gates,
    },
    say: R.status === "wait" ? { fr: "Franchissez la ligne : le chrono part", en: "Cross the line: the clock starts" } : NONE,
    ...{ t: some(R.clock, 2), over: R.status === "done" },
    rows: [
      { l: { fr: "Tour", en: "Lap" }, v: `${R.lap}/${R.laps}` },
      { l: { fr: "Dernier", en: "Last" }, v: sec(R.last) },
      { l: { fr: "Meilleur", en: "Best" }, v: sec(R.best) },
    ],
  };
}

const medal = (m: string | null | undefined) => (m === "gold" || m === "silver" || m === "bronze" ? { medal: m as "gold" } : {});
/** An order's exercise named by this game, from its id: the console sends the title it shows, in its own language — « lesson: Décoller et
 *  tenir sa place » in an English game, 28 Dec 2026. (Another order: as it came.) */
const EXERCISES: ReadonlySet<string> = new Set(["school.start", "dr.lesson", "dr.race", "heli.task"]);
export function ownNamed<A extends Record<string, unknown>>(c: CameraController, act: string, args: A, lang: "fr" | "en"): A {
  if (!EXERCISES.has(act)) return args;
  const lists = schoolLists(fleet.active).filter((k) => typeof args.list !== "string" || k === args.list);
  for (const k of lists) {
    const x = crewSchool(c, k).find((q) => q.id === args.id);
    if (x) return { ...args, name: x.l[lang] };
  }
  return args;
}
/** One list of the exercises of the craft flown, as its console is told it (`crew-told` « school:<list> »): under a room event's size. */
export function crewSchool(c: CameraController, list: SchoolList): SchoolItem[] {
  if (!schoolLists(fleet.active).includes(list)) return [];
  const item = (id: string, l: Both, about: Both, more: Partial<SchoolItem> = {}): SchoolItem => ({
    ...{ id, l: cut(l, 64), about: cut(about, 110) },
    ...more,
  });
  const words = (id: string, l: string, about: string, more: Partial<SchoolItem> = {}) => item(id, bothWords(l), bothWords(about), more);
  if (fleet.active === "h145" || fleet.active === "ec130") {
    const B = heliTaskBests();
    const hoist = !!c.flownHeli()?.K.hoist;
    return HELI_TASKS.filter((x) => x.kind === list).map((x) =>
      item(x.id, x.title, x.brief, {
        level: x.level,
        ...(B[x.id] !== undefined ? { best: `${B[x.id]}/100` } : {}),
        ...(x.kind === "rescue" && !hoist ? { lock: { fr: "Il faut un treuil : le H145", en: "A hoist is needed: the H145" } } : {}),
      }),
    );
  }
  if (fleet.active === "drone") {
    const D = droneApi(c);
    if (list === "lesson")
      return DRONE_LESSONS.map((x) => {
        const b = D.lessons().find((q) => q.id === x.id)?.best;
        return item(x.id, x.title, x.brief, b == null ? {} : { best: `${b}/100` });
      });
    return DRONE_COURSES.map((x) => {
      const b = D.races().find((q) => q.id === x.id)?.best;
      return item(x.id, x.title, x.place, b == null ? {} : { best: `${b.toFixed(2)} s` });
    });
  }
  if (fleet.active === "f35") {
    if (list === "lesson") {
      const A = aeroBests();
      return LESSONS.map((x) => words(x.id, x.title, x.summary, A[x.id] !== undefined ? { best: `${A[x.id]!.toFixed(1)}/20` } : {}));
    }
    if (list === "challenge") {
      const B = challengeBests();
      return [
        ...CHALLENGES.map((x) => {
          const b = B[x.id];
          return item(
            x.id,
            x.title,
            x.brief,
            b ? { best: x.kind === "gates" ? `${b.score.toFixed(1)} s` : `${Math.round(b.score)}/100`, ...medal(b.medal) } : {},
          );
        }),
        ...SCENARIOS.map((x) => item(x.id, x.title, x.brief)),
      ];
    }
    if (list === "view") return VIEWS.map((x) => words(x.id, x.title, x.challenge));
    // (the pilot's own missions after the game's; the war's theatres among them)
    return [...AIR_MISSIONS.map((x) => x.make()), ...myMissions().slice(0, 12)].map((x) => words(x.id, x.title, x.brief));
  }
  const mine = <T extends { start: { vessel?: string } }>(all: readonly T[]) => all.filter((x) => x.start.vessel === fleet.active);
  if (list === "lesson") return mine(SPACE_LESSONS).map((x) => words(x.id, x.title, x.summary));
  if (list === "challenge") {
    const B = spaceBests();
    return mine(SPACE_CHALLENGES).map((x) => {
      const b = B[x.id];
      return words(x.id, x.title, x.brief, b ? { best: scoreText(x, b.score), ...medal(b.medal) } : {});
    });
  }
  const done = campaignDone();
  return mine(SPACE_MISSIONS).map((x) => words(x.id as string, x.title, x.brief, chapterOpen(x, done) ? {} : { lock: LOCKED }));
}
const LOCK = "Locked: the chapter before it must be flown whole first";
const LOCKED = { fr: translateTo(LOCK, "fr"), en: LOCK };

/** whether an exercise is under way, whichever */
export const exercising = (c: CameraController) =>
  ACTIVITIES.some((a) => a.on(c)) || (!!c.flownHeli() && !!c.heliTask) || (fleet.active === "drone" && (!!c.droneRace || !!droneExo(c)));
