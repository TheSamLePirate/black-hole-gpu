// The crew's orders to the Space Shuttle carried out (docs/PLAN-CREW-TOUS-APPAREILS.md L3; net/crewcmd-shuttle.ts the catalogue): each by the
// controller's own action — its panels', its wheel's, TARS's —, then judged by what the Shuttle does now, not by its words: « ✓ » only
// when it is done or under way, else the game's own refusal. In the simulator only.
import type { Args } from "../ai/tool-schema";
import type { CameraController } from "../controls";
import type { STS_ACTS } from "../net/crewcmd-shuttle";
import type { AbortMode } from "../shuttle/aborts";
import type { ArmOrder } from "../controller/arm";
import { bailOut } from "../controller/bailout";
import { fleet } from "../fleet";
import { t } from "../i18n";
import type { PadDo } from "../controller/launchpad";
import { sightLook } from "../controller/rdvcine";
import { type AutoPlan, autoName } from "../controller/shuttleauto";
import type { DapButton } from "../controller/shuttleprop";
import type { CctvSource } from "../shuttle/cctv";
import type { SightMount } from "../shuttle/sight";
import { at as placeOf, SWITCHES } from "../shuttle/systems";
import type { ExecCtx } from "./crew-exec";

const judge = (done: boolean, said: string) => (done ? said || "✓" : { ok: false, note: said });
const SO = "Already so";
const rotOf = ["pitch", "yaw", "roll"];
const transOf = ["x", "y", "z"];

/** whether a button of the orbital autopilot is lit now */
function dapLit(c: CameraController, b: string): boolean {
  const P = c.shuttlePropInfo();
  if (!P) return false;
  const [axis, how] = b.split("-") as [string, string | undefined];
  if (how) return (rotOf.includes(axis) ? P.dap.rot[rotOf.indexOf(axis)] : P.dap.trans[transOf.indexOf(axis)]) === how;
  if (b === "a" || b === "b") return P.dap.set === b.toUpperCase();
  if (b === "pri" || b === "alt" || b === "vern") return P.dap.jets === b;
  if (b.endsWith("z")) return P.dap.z === b.slice(0, -1);
  return P.mode === b;
}
/** what each order to the pad leaves behind it when it is done */
function padDone(c: CameraController, k: string, a: Args): boolean {
  const n = c.padNow();
  const g = n.on ? c.pads.at[n.on].goal : null;
  const all = (v: number) => !!g && g.rss === v && g.oaa === v && g.hood === v;
  switch (k) {
    case "place":
      return !!n.on && (!a.pad || n.on === a.pad);
    case "start":
      return n.running;
    case "station":
      return !!n.window;
    case "hold":
      return n.t !== null && !n.running;
    case "resume":
      return n.running;
    case "all-clear":
      return all(1);
    case "all-close":
      return all(0);
    case "rss-open":
    case "rss-close":
      return g?.rss === (k === "rss-open" ? 1 : 0);
    case "arm-retract":
    case "arm-extend":
      return g?.oaa === (k === "arm-retract" ? 1 : 0);
    case "hood-retract":
    case "hood-extend":
      return g?.hood === (k === "hood-retract" ? 1 : 0);
    default:
      return n.lights === k.slice(7);
  }
}
/** the arm's orders that flip: whether it is so now */
const FLIPS: Record<string, (c: CameraController) => boolean> = {
  power: (c) => c.arm.state.power,
  brakes: (c) => c.arm.state.brakes,
  snare: (c) => c.arm.state.snareWant === 1,
  hands: (c) => c.arm.hands,
  approach: (c) => !!c.arm.approach && !c.arm.leaving,
  leave: (c) => c.arm.leaving,
};
const ship = () => fleet.active === "shuttle";
const NOT = { ok: false, note: "The Space Shuttle is not the craft flown" };
type Run = (a: Args, x: ExecCtx) => unknown | Promise<unknown>;
const only =
  (f: (a: Args, c: CameraController, x: ExecCtx) => unknown | Promise<unknown>): Run =>
  (a, x) =>
    ship() ? f(a, x.camera, x) : NOT;

export const STS_RUN: Record<keyof typeof STS_ACTS, Run> = {
  "sts.self": only((a, c) => {
    const now = c.shuttleAutoNow()?.plan ?? null;
    if (a.plan === "stop") return now ? judge(true, c.shuttleAutoSet(null)) : { ok: false, note: c.shuttleAutoSet(null) };
    // (asked again, the plan under way would be let go: never by an order that asks for it)
    if (now === a.plan) return SO;
    const said = c.shuttleAutoSet(a.plan as AutoPlan);
    return judge(c.shuttleAutoNow()?.plan === a.plan, said || autoName(a.plan as AutoPlan));
  }),
  "sts.pad": only((a, c) => {
    const k = String(a.do);
    if (k !== "place" && !c.pads.on) return { ok: false, note: "The Shuttle is not on a launch pad" };
    const counted = c.padNow().t !== null;
    const said = c.padDo(k as PadDo, {
      ...(a.pad ? { pad: String(a.pad) } : {}),
      ...(a.from !== undefined ? { from: Number(a.from) } : {}),
    });
    return judge(k === "recycle" ? counted && c.padNow().t === null : padDone(c, k, a), said);
  }),
  "sts.climb": only((a, c) => {
    const A = c.ascent;
    if (a.do === "auto") return judge(!!A && (c.ascentFly(true), c.pilot.auto === "takeoff"), A ? "" : c.ascentFly(true));
    if (a.do === "engineOut") {
      const was = c.ascentNow()?.enginesOut.length ?? 0;
      const said = c.ascentOut();
      return judge((c.ascentNow()?.enginesOut.length ?? 0) > was || (!!A && was === 2 && A.cut !== null), said);
    }
    const what = a.do === "srb" ? "boosters" : "tank";
    const said = c.ascentSeparate(what);
    return judge(!!A && A.sep === what, said);
  }),
  "sts.abort": only((a, c) => {
    const said = c.ascentAbort(a.mode as AbortMode);
    return judge(c.ascentNow()?.abort?.mode === a.mode, said);
  }),
  "sts.engines": only((a, c) => {
    const said = c.shuttleEngines(a.use as "both");
    return judge(c.shuttlePropInfo()?.engines === a.use, said);
  }),
  "sts.oms": only((a, c) => {
    const side = a.side as "left" | "right";
    const said = c.shuttleArm(side, a.on === true);
    return judge(c.shuttlePropInfo()?.arm[side] === a.on, said);
  }),
  "sts.dap": only((a, c) => {
    const said = c.shuttleDap(a.b as DapButton);
    return judge(dapLit(c, String(a.b)), said);
  }),
  "sts.fwd": only((a, c) => {
    const F = c.shuttleProp.fwd;
    if (a.do === "arm" && F.arm) return SO;
    const said = c.shuttleFwd(a.do as "arm");
    return judge(a.do === "arm" ? F.arm : a.do === "dump" ? F.dump : !F.arm && !F.dump, said);
  }),
  "sts.bay": only((a, c) => {
    const said = c.shuttleBaySet(a.open === true);
    return judge(c.shuttleBay === a.open, said);
  }),
  "sts.chute": only((_a, c) => {
    const was = c.shuttle.chute;
    const said = c.shuttleChuteToggle();
    return judge(c.shuttle.chute !== was, said);
  }),
  "sts.lever": only((a, c) => {
    const said = c.shuttleThrottle(a.at === undefined ? null : Number(a.at));
    return judge(a.at === undefined ? !c.shuttle.byHand : c.shuttle.byHand && Math.abs(c.shuttle.lever - Number(a.at)) < 1e-6, said);
  }),
  "sts.entryJets": only((a, c) => {
    const said = c.shuttleNoYaw(a.on === false);
    return judge(c.shuttleProp.noYaw === !a.on, said);
  }),
  "sts.rms": only((a, c) => {
    const k = String(a.do);
    const lit = FLIPS[k];
    if (lit) {
      const want = a.on !== false;
      if (lit(c) === want) return SO;
      const said = c.armOrder(k as ArmOrder);
      return judge(lit(c) === want, said);
    }
    if (k === "halt") {
      const said = c.armOrder("halt");
      // (on its pad, on the ground: the arm has none to stop)
      return judge(!c.arm.state.task && !c.arm.approach && said === t("Arm: stopped"), said);
    }
    const end = ["x", "y", "z", "rp", "ry", "rr"].map((i) => a[i]);
    if (k === "point" && end.some((v) => typeof v !== "number"))
      return { ok: false, note: "Six figures are needed: X, Y, Z, pitch, yaw, roll" };
    const said = k === "point" ? c.armGo(end as number[]) : c.armOrder(k as ArmOrder);
    return judge(c.arm.state.task?.id === (k === "point" ? "opr" : k), said);
  }),
  "sts.tv": only((a, c) => {
    const n = Number(a.n);
    const said = c.tvSelect(n, a.cam as CctvSource);
    return judge(c.arm.tv[n - 1] === a.cam, said);
  }),
  "sts.sight": only((a, c) => {
    const S = c.arm.sight;
    const said = sightLook(c, a.at as SightMount | "off");
    return judge(a.at === "off" ? !S.on : S.on && S.mount === a.at, said);
  }),
  "sts.align": only((a, c) => {
    const busy = () => c.orbiter.aligning || (c.orbiter.state.align?.turning ?? 0) > 0;
    if (busy() === a.on) return SO;
    const said = c.orbiterAlign();
    return judge(busy() === a.on, said);
  }),
  "sts.engineer": only(async (a, c, x) => {
    await x.tool("set_settings", { changes: [{ key: "shuttleEngineer", value: String(a.on === true) }] });
    return judge((c.s.shuttleEngineer !== false) === a.on, "");
  }),
  "sts.switch": only((a, c) => {
    const id = String(a.id);
    const said = c.orbiterSwitch(id, Number(a.at));
    return judge(Object.hasOwn(SWITCHES, id) && placeOf(c.orbiter.state, id) === Number(a.at), said);
  }),
  "sts.halon": only((a, c) => {
    const B = c.orbiter.state.bays[Number(a.bay) - 1];
    const was = !!B?.halon;
    // (armed then fired: the panel's two gestures, one order)
    if (!was) c.orbiterSwitch(`fire-suppression/avbay-${Number(a.bay)}-arm-switch`, 1);
    const said = c.orbiterDischarge(Number(a.bay));
    return judge(!was && !!B?.halon, said);
  }),
  "sts.backup": only((a, c) => {
    const said = c.orbiterBackup(a.on === true);
    return judge(!!c.orbiter.state.dps.engaged === a.on, said);
  }),
  "sts.bail": only((a, c) => {
    if (a.confirm !== true) return { ok: false, note: "The bailout must be confirmed" };
    const no = bailOut(c);
    return no ? { ok: false, note: no } : "✓";
  }),
};

/** The switches a console's engineer panel offers (each its place now), asked when it is open. */
export const STS_SWITCHES = [
  ...["", "[1]", "[2]"].flatMap((k) => [
    `apu/apu${k}/boiler-power-status`,
    `apu/apu${k}/apu-controller-power`,
    `apu/apu${k}/fuel-valve-status`,
    `apu/apu${k}/apu-operate`,
    `apu/apu${k}/hyd-pump-pressure-select`,
  ]),
  ...["", "[1]", "[2]"].flatMap((k) => [
    `electrical/fc${k}/reactant-valve-status`,
    `electrical/fc${k}/bus-connector-status`,
    `electrical/bus${k}/tie-switch`,
  ]),
  ...["atcs/freon-pump-1-status", "atcs/freon-pump-2-status"],
  ...["navigation/air-data-deploy-left-switch", "navigation/air-data-deploy-right-switch"],
] as const;
export function crewShuttle(c: CameraController) {
  if (!ship()) return { sw: {} };
  const X = c.orbiter.state;
  return { sw: Object.fromEntries(STS_SWITCHES.filter((k) => Object.hasOwn(SWITCHES, k)).map((k) => [k, placeOf(X, k)])) };
}
