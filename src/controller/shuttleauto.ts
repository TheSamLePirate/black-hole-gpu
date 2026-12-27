// The CameraController — the Space Shuttle flown whole by itself, from one choice (docs/PLAN-NAVETTE-HELICOPTERES.md, N35): up to its orbit, up to
// the station's latches, Hubble into the bay, Hubble let go, home to a runway. It flies nothing of its own: it gives, one after the other, the
// orders a crew would — the count, the docking's autopilot, the arm's sequences, the undocking, the entry —, each told by where the flight stands
// (`stageOf`), so that a plan may be asked at any moment and goes on from there. Asked by the wheel, its strip (ui/autostrip.ts), `__bh.game.auto`
// and TARS; let go by Backspace, by a hand on the arm, by a guidance taken back.
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { t, tf } from "../i18n";
import { ALOFT, type Placed } from "../shuttle/payload";
import { atPin, bayFree, loadPlace } from "../shuttle/armdrive";
import type { ArmOrder } from "./arm";

export const AUTO_PLANS = ["orbit", "iss", "hubble", "letgo", "home"] as const;
export type AutoPlan = (typeof AUTO_PLANS)[number];
/** Where a plan stands: which stage of how many it has seen, said how; how long nothing has flown it [s], how often its order was given. */
export interface ShuttleAuto {
  plan: AutoPlan;
  stage: string;
  say: string;
  n: number;
  idle: number;
  tries: number;
  /** its own order being given: another's, on the arm, takes the flight back (controller/arm.ts armOrder) */
  giving?: boolean;
}
/** What is to be done now: its name, what it is told as; under way already, or the order that begins it; the plan done; or why it cannot go on. */
interface Stage {
  id: string;
  say?: string;
  busy?: boolean;
  go?: () => string;
  done?: boolean;
  no?: string;
  /** « no » only once it has lasted: a bounce on the runway, its guidance gone, its wheels off again, is nobody's hand (27 Dec 2026) */
  lasting?: boolean;
}
/** how long a stage may stand with nothing flying it before its order is given again, how often at the most */
const AGAIN = { idle: 8, most: 3, hand: 3 } as const;
/** its count begun this long before the lift-off [s]: the arms still to go, no more */
const COUNT_FROM = 155;
/** Hubble left behind this far before the ship turns [m]; the station too */
const CLEAR = { hubble: 34, station: 25 } as const;

const doneNow = (): Stage => ({ id: "done", done: true });
const inAir = (c: CameraController) => (c.airFlight.last?.out.q ?? 0) > 5;
/** On its wheels, or on its pad, or somewhere on the ground. */
const down = (c: CameraController) => !!(c.ourLanded || c.landed || c.rolling || c.pads.on);

/** From the ground to the end of its climb; null: it is in space. */
function climbs(c: CameraController, station: boolean): Stage | null {
  const P = c.pads;
  if (c.ascent) {
    if (c.ascent.cut === null && c.pilot.auto !== "takeoff") return { id: "climb", no: t("the climb is in your hands") };
    if (c.ascent.abort) return { id: "climb", no: t("the climb is cut short: its guidance takes over") };
    return { id: "climb", say: t("The climb"), busy: true };
  }
  if (P.on) {
    const say = station ? t("The count, on the station's window") : t("The count");
    if (P.count?.running || P.count?.held === "window") return { id: "count", say, busy: true };
    return { id: "count", say, go: () => c.padDo(station ? "station" : "start", { from: COUNT_FROM }) };
  }
  if (down(c))
    return {
      id: "pad",
      say: t("To launch pad 39A"),
      // (set there, the flight is a new one: this order's own kept)
      go() {
        const run = c.shuttleAuto;
        const said = c.padDo("place", { pad: "lc39a" });
        c.shuttleAuto = run;
        return said;
      },
    };
  if (inAir(c)) return { id: "climb", no: t("it glides: no engine takes it up again") };
  return null;
}

/** The arm's part: busy while it moves; else the order `o`. */
function armDoes(c: CameraController, o: ArmOrder, say: string): Stage {
  const A = c.arm;
  if (A.hands) return { id: o, no: t("the arm is in your hands") };
  if (o === "approach") return A.approach ? { id: o, say, busy: true } : { id: o, say, go: () => c.armOrder(o) };
  if (A.state.task) return { id: A.state.task.id, say, busy: true };
  return { id: o, say, go: () => c.armOrder(o) };
}
const aloft = (p: Placed | null) => !!p && Math.hypot(...p.at.map((x, k) => x - ALOFT.at[k]!)) < 0.3;
/** how far Hubble is from where the arm holds it over the bay [m] */
const off = (p: Placed) => Math.hypot(...p.at.map((x, k) => x - ALOFT.at[k]!));

/** A snare opened by hand: waited for, then the hand backed away from the pin — nothing else moves before —; null: neither. */
function clears(c: CameraController): Stage | null {
  const S = c.arm.state;
  const say = t("Hubble let go");
  if (S.task) return null;
  if (S.load === "arm" && S.snareWant === 0) return { id: "open", say, busy: true };
  return !c.arm.kept && atPin(S, c.arm.seen) ? armDoes(c, "release", say) : null;
}
/** Hubble taken: under it, the arm out, its pin, its berth. */
function takes(c: CameraController): Stage {
  const S = c.arm.state;
  if (S.load === "berth" || (S.load === "arm" && S.latch === 1 && !S.task)) return doneNow();
  if (S.load === "none") return { id: "none", no: t("Hubble is not here: the scene « The Space Shuttle and Hubble » begins beside it") };
  const first = clears(c);
  if (first) return first;
  if (S.load === "arm") return armDoes(c, "berth", t("Hubble into the bay"));
  if (S.out < 1 || S.cradle < 1) return armDoes(c, "deploy", t("The arm out"));
  if (!c.arm.kept && !S.task) return armDoes(c, "approach", t("Under Hubble"));
  return armDoes(c, "grapple", t("Hubble's pin"));
}
/** Hubble let go: raised, released, left behind, the arm stowed; null: neither Hubble near nor the arm out. */
function leaves(c: CameraController): Stage | null {
  const A = c.arm;
  const S = A.state;
  if (S.gone) return null;
  if (S.load === "berth") {
    if (S.out < 1 || S.cradle < 1) return armDoes(c, "deploy", t("The arm out"));
    return armDoes(c, "grapple", t("Hubble's pin"));
  }
  const first = clears(c);
  if (first) return first;
  if (S.load === "arm") {
    if (S.task) return armDoes(c, "raise", S.task.id === "release" ? t("Hubble let go") : t("Hubble up out of the bay"));
    return S.latch === 0 && aloft(loadPlace(S))
      ? armDoes(c, "release", t("Hubble let go"))
      : armDoes(c, "raise", t("Hubble up out of the bay"));
  }
  if (S.load === "free" && A.seen && (S.task?.id === "release" || off(A.seen) < CLEAR.hubble)) {
    if (S.task) return armDoes(c, "release", t("Hubble let go"));
    return A.leaving
      ? { id: "leave", say: t("Away from Hubble"), busy: true }
      : { id: "leave", say: t("Away from Hubble"), go: () => c.armOrder("leave") };
  }
  if (!bayFree(S)) return armDoes(c, "stow", t("The arm back in its cradles"));
  return null;
}

/** Where the plan stands now, told by the flight itself. */
export function stageOf(c: CameraController, plan: AutoPlan): Stage {
  const P = c.pilot;
  if (c.airFlight.failure || c.ejection) return { id: "lost", no: t("the Shuttle is lost") };
  const flies = P.auto !== "none";
  if (plan === "orbit" || plan === "iss") {
    const up = climbs(c, plan === "iss");
    if (up) return up;
  } else if (plan !== "home" && (down(c) || c.ascent || inAir(c))) return { id: "none", no: t("in orbit only") };
  if (plan === "orbit") {
    // (the coast, then its orbital engines round the orbit)
    return flies ? { id: "round", say: t("The orbit made round"), busy: true } : doneNow();
  }
  if (plan === "iss") {
    if (c.docked) return doneNow();
    if (c.toStation) return { id: "round", say: t("The orbit made round"), busy: true };
    if (c.arm.state.load !== "berth" && !bayFree(c.arm.state)) {
      const first = leaves(c);
      if (first) return first;
    }
    const say = t("To the ISS, then its docking port");
    if (flies) return { id: "meet", say, busy: true };
    return {
      id: "meet",
      say,
      go() {
        c.s.target = "iss";
        return c.pilotAutoCmd("dock").said;
      },
    };
  }
  if (plan === "hubble") return takes(c);
  if (plan === "letgo") {
    if (c.arm.state.load === "none")
      return { id: "none", no: t("Hubble is not here: the scene « The Space Shuttle and Hubble » begins beside it") };
    return leaves(c) ?? doneNow();
  }
  // ---- home
  if (c.pads.on) return { id: "none", no: t("it has not left its pad") };
  if (c.ourLanded || c.rolling) {
    if (c.shuttleAuto && c.shuttleAuto.n === 0) return { id: "none", no: t("it is on the ground already") };
    return c.rolling ? { id: "entry", say: t("The entry, then the runway"), busy: true } : doneNow();
  }
  if (c.ascent) return { id: "none", no: t("in orbit only") };
  if (!inAir(c)) {
    const first = leaves(c);
    if (first) return first;
    if (c.docked)
      return {
        id: "undock",
        say: t("Undocked, backing away"),
        go: () => c.keepKey(),
      };
    const g = c.dockGeometry();
    if (P.auto === "keep" && g && g.range < CLEAR.station) return { id: "undock", say: t("Undocked, backing away"), busy: true };
  }
  const say = t("The entry, then the runway");
  if (P.auto === "entry") return { id: "entry", say, busy: true };
  // (its guidance taken back in flight: the pilot's)
  if (c.shuttleAuto?.stage === "entry" && c.shuttleAuto.tries > 0 && inAir(c))
    return { id: "entry", no: t("it is in your hands"), lasting: true };
  return {
    id: "entry",
    say,
    go() {
      // (the view about it, left wherever the climb or the station had it: gently back behind it, for the way down)
      if (c.shuttleAuto?.tries === 1 && c.outsideView() === "around" && c.lastPose) {
        const from = c.lastPose;
        c.viewReset();
        c.mountAnim = { from, t: 0 };
      }
      return c.pilotAutoCmd("entry").said;
    },
  };
}

const NAMES: Record<AutoPlan, () => string> = {
  orbit: () => t("Up to its orbit"),
  iss: () => t("To the ISS, docked"),
  hubble: () => t("Hubble into the bay"),
  letgo: () => t("Hubble let go"),
  home: () => t("Home, on a runway"),
};
export const autoName = (p: AutoPlan) => NAMES[p]();

/** One of its plans begun — asked again: let go —, or the one under way let go (null). What to say. */
function shuttleAutoSet(this: CameraController, plan: AutoPlan | null): string {
  if (fleet.active !== "shuttle") return t("By itself: the Space Shuttle's");
  if (plan !== null && !AUTO_PLANS.includes(plan)) return tf("No such plan: {0}", String(plan));
  const was = this.shuttleAuto;
  if (plan === null || was?.plan === plan) {
    this.shuttleAuto = null;
    return was
      ? this.pilot.auto !== "none" || this.ascent || this.pads.count?.running
        ? tf("By itself: let go — {0}; what flies it now goes on, ⌫ stops it", NAMES[was.plan]())
        : tf("By itself: let go — {0}", NAMES[was.plan]())
      : t("By itself: nothing under way");
  }
  this.shuttleAuto = { plan, stage: "", say: "", n: 0, idle: 0, tries: 0 };
  const S = stageOf(this, plan);
  if (S.no || S.done) {
    this.shuttleAuto = null;
    return tf("{0}: {1}", NAMES[plan](), S.no ?? t("it is done already"));
  }
  // (what flew it otherwise let go: the count or the climb under way are its own)
  if (S.go && this.pilot.auto !== "none") this.pilot.setAuto(this.pilot.auto);
  this.shuttleAutoStep(0);
  return tf("By itself: {0}", NAMES[plan]());
}

/** The plan's frame: `sec` seconds of the player's. */
function shuttleAutoStep(this: CameraController, sec: number) {
  const R = this.shuttleAuto;
  if (!R) return;
  const tell = (x: string) => this.onPilotMessage?.(x);
  const stop = (why?: string) => {
    this.shuttleAuto = null;
    tell(why ? tf("By itself: stopped — {0}", why) : tf("By itself: done — {0}", NAMES[R.plan]()));
  };
  if (fleet.active !== "shuttle") return void (this.shuttleAuto = null);
  const S = stageOf(this, R.plan);
  if (S.done) return stop();
  if (S.no && S.lasting && (R.idle += sec) < AGAIN.hand) return;
  if (S.no) return stop(S.no);
  const anew = S.id !== R.stage;
  if (anew) Object.assign(R, { stage: S.id, say: S.say ?? "", n: R.n + 1, idle: 0, tries: 0 });
  if (S.busy) {
    R.idle = 0;
    // (seen under way: its order needs no other try)
    if (!R.tries) R.tries = 1;
    return;
  }
  R.idle += sec;
  if (!anew && R.idle < AGAIN.idle) return;
  if (R.tries >= AGAIN.most) return stop(tf("« {0} » does not go on", R.say));
  R.tries++;
  R.idle = 0;
  R.giving = true;
  const said = S.go!();
  R.giving = false;
  if (said) tell(said);
}

/** What it does, for its strip, `__bh` and TARS. */
function shuttleAutoNow(this: CameraController) {
  const R = this.shuttleAuto;
  return R && fleet.active === "shuttle" ? { plan: R.plan, name: NAMES[R.plan](), stage: R.stage, say: R.say, n: R.n } : null;
}
/** The plans that make sense where it stands: the wheel's. */
export function autoPlans(c: CameraController): AutoPlan[] {
  if (down(c) || c.ascent) return c.ascent?.abort ? [] : ["orbit", "iss"];
  if (inAir(c)) return ["home"];
  const load = c.arm.state.load;
  return [
    ...(c.docked ? [] : (["iss"] as const)),
    ...(load === "free" || (load === "arm" && c.arm.state.latch < 1) ? (["hubble"] as const) : []),
    ...(load === "arm" || load === "berth" ? (["letgo"] as const) : []),
    "home",
  ];
}
declare module "../controls" {
  interface CameraController {
    shuttleAutoSet: typeof shuttleAutoSet;
    shuttleAutoStep: typeof shuttleAutoStep;
    shuttleAutoNow: typeof shuttleAutoNow;
  }
}
export function installShuttleAuto(C: { prototype: CameraController }) {
  Object.assign(C.prototype, { shuttleAutoSet, shuttleAutoStep, shuttleAutoNow });
}
