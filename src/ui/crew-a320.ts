// The A320's pedestal at the crew's (docs/PLAN-CREW-TOUS-APPAREILS.md L5; net/crewcmd-a320.ts the orders, net/instruments-a320.ts the block): its
// levers read, and set as its cockpit and its wheel set them. In the simulator only.
import type { Args } from "../ai/tool-schema";
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import type { A320_ACTS } from "../net/crewcmd-a320";
import type { InstrumentA320 } from "../net/instruments-a320";
import type { ExecCtx } from "./crew-exec";

export function a320Pedestal(c: CameraController): InstrumentA320 | null {
  if (fleet.active !== "a320") return null;
  return {
    flaps: Math.round((c.airFlight.cfg.flaps ?? 0) * 4),
    brake: Math.min(Math.max(c.airBrake, 0), 1),
    armed: c.a320Splr !== "off",
    auto: c.a320?.autobrake ?? 0,
    park: !!c.a320Park,
    reverse: (c.a320Reverse ?? 0) > 0,
    ground: !!(c.rolling || c.ourLanded),
  };
}
const judge = (done: boolean, note: string) => (done ? note || "✓" : { ok: false, note: note || "Refused by the game" });
const only =
  (f: (a: Args, c: CameraController, x: ExecCtx) => unknown | Promise<unknown>) =>
  (a: Args, x: ExecCtx): unknown | Promise<unknown> =>
    fleet.active === "a320"
      ? f(a, x.camera, x)
      : { ok: false, note: x.lang === "fr" ? "L'A320 n'est pas l'appareil piloté" : "The A320 is not the craft flown" };

export const A320_RUN: Record<keyof typeof A320_ACTS, (a: Args, x: ExecCtx) => unknown | Promise<unknown>> = {
  "a32.flaps": only(async (a, c, x) => {
    await x.tool("controls", { flaps: Number(a.lever) / 4 });
    return judge(Math.round((c.airFlight.cfg.flaps ?? 0) * 4) === a.lever, "");
  }),
  "a32.speedBrake": only((a, c) => {
    c.airBrake = Number(a.pos);
    return "✓";
  }),
  "a32.spoilers": only(async (a, c, x) => {
    await x.tool("controls", { groundSpoilers: a.arm });
    return judge((c.a320Splr !== "off") === a.arm, "");
  }),
  "a32.autobrake": only(async (a, c, x) => {
    const said = (fr: string, en: string) => (x.lang === "fr" ? fr : en);
    if (!c.a320) return judge(false, said("Son train n'est pas encore prêt", "Its brakes are not ready yet"));
    // (the cockpit's rule: MAX is the rejected take-off's, armed on the ground — controller/a320.ts)
    if (a.at === 3 && !c.rolling && !c.ourLanded)
      return judge(false, said("MAX : au sol seulement, avant un décollage", "MAX: on the ground only, before a take-off"));
    await x.tool("controls", { autobrake: a.at });
    return judge(c.a320.autobrake === a.at, "");
  }),
  "a32.park": only(async (a, c, x) => {
    await x.tool("controls", { parkBrake: a.on });
    return judge(c.a320Park === a.on, "");
  }),
  "a32.reverse": only((a, c) => {
    const out = () => (c.a320Reverse ?? 0) > 0;
    if (out() === a.on) return "Already so";
    const said = c.a320ReverseToggle();
    return judge(out() === a.on, said);
  }),
};
