// The crew's orders to a helicopter carried out (docs/PLAN-CREW-TOUS-APPAREILS.md L2; net/crewcmd-heli.ts the catalogue): each through the
// game's own tool « helicopter » (TARS's, the wheel's functions), then judged by what the helicopter does now, not by its words: « ✓ »
// only when it is done, else its own refusal. In the simulator only.
import type { Args } from "../ai/tool-schema";
import type { CameraController } from "../controls";
import type { HELI_ACTS } from "../net/crewcmd-heli";
import { heliTaskBests } from "../controller/helitask";
import { translateTo } from "../i18n";
import { nameOf } from "../heli/deck";
import { HELI_TASKS } from "../heli/tasks";
import { hasSwitch, sayOf, SWITCH_IDS, SWITCHES } from "../heli/systems";
import { readResult } from "./crew-answer";
import type { ExecCtx } from "./crew-exec";

type Heli = NonNullable<ReturnType<CameraController["heliNow"]>>;
/** the order run by the game's tool, then what shows it is done (`done`: the helicopter's state after) */
const ask = async (x: ExecCtx, args: Args, done: (h: Heli, c: CameraController) => boolean) => {
  const r = await x.tool("helicopter", args);
  const h = x.camera.heliNow();
  return h && done(h, x.camera) ? r : { ok: false, note: readResult(r).line };
};
const near = (a: number | null | undefined, b: number, by: number) => a !== null && a !== undefined && Math.abs(a - b) <= by;
const turned = (a: number | null | undefined, b: number) =>
  a !== null && a !== undefined && Math.abs(((((a - b) % 360) + 540) % 360) - 180) < 1;
/** its line: from its hook, from its hoist, not let go */
const hangs = (h: Heli, c: CameraController, from: "hook" | "hoist") => h.line?.from === from && !c.flownHeli()?.line?.free;

export const HELI_RUN: Record<keyof typeof HELI_ACTS, (a: Args, x: ExecCtx) => unknown | Promise<unknown>> = {
  "heli.mode": (a, x) => ask(x, { action: "mode", mode: a.mode }, (h) => h.mode === a.mode),
  "heli.guard": (a, x) => ask(x, { action: "protect", on: a.on }, (h) => h.guard === a.on),
  "heli.ap": (a, x) => {
    const h = x.camera.heliNow();
    if (a.now) {
      // (what it has now: never a flip — an order given twice holds twice)
      const alt = x.camera.geoNow()?.alt;
      if (!h || alt === undefined) return { ok: false, note: "No helicopter flown" };
      const heading = ((h.heading % 360) + 360) % 360;
      return ask(x, { action: "ap", hdg: heading, alt, ...(h.air > 15 ? { ias: h.air } : {}) }, (n) => !!n.ap && near(n.ap.alt, alt, 5));
    }
    if (a.free) {
      const k = a.free as keyof NonNullable<Heli["ap"]>;
      // (the tool lets every axis go at once; one alone: the controller's own call, the wheel's)
      const said = x.camera.heliAp({ [k]: null });
      return x.camera.heliNow()?.ap?.[k] == null ? said : { ok: false, note: said };
    }
    const { hdg, ias, alt, vs, crht } = a as Record<string, number | undefined>;
    if ([hdg, ias, alt, vs, crht].every((v) => v === undefined)) return { ok: false, note: "The autopilot: a number is needed" };
    return ask(
      x,
      { action: "ap", ...a },
      ({ ap }) =>
        !!ap &&
        (hdg === undefined || turned(ap.hdg, hdg)) &&
        // (a speed over its own limit is held at the limit)
        (ias === undefined || ap.ias !== null) &&
        (alt === undefined || near(ap.alt, alt, 2)) &&
        (vs === undefined || ap.vs !== null) &&
        (crht === undefined || near(ap.crht, crht, 1)),
    );
  },
  "heli.fly": (a, x) => {
    if (a.to === "stop") return ask(x, { action: "ap", release: true }, (h) => !h.go && !h.tour && !h.ap);
    return ask(x, { action: a.to }, (h) => !!h.go);
  },
  "heli.go": async (a, x) => {
    const cos = Math.max(0.05, Math.cos((Number(a.lat) * Math.PI) / 180));
    const there = (h: Heli) =>
      !!h.go && !!h.to?.some((p) => Math.abs(p.lat - Number(a.lat)) < 0.01 && Math.abs(p.lon - Number(a.lon)) < 0.01 / cos);
    const r = await ask(x, { action: "go", lat: a.lat, lon: a.lon, land: a.land === true, ...(a.name ? { name: a.name } : {}) }, there);
    // (its place is in the order's own words already)
    return there(x.camera.heliNow()!) ? (x.lang === "fr" ? "En route" : "On its way") : r;
  },
  "heli.tour": (a, x) => {
    if (a.off) return ask(x, { action: "tour", release: true }, (h) => !h.tour);
    const { off: _off, ...rest } = a;
    return ask(x, { action: "tour", ...rest }, (h) => !!h.tour && h.tour.facing === (a.facing === true));
  },
  "heli.line": (a, x) => {
    const k = String(a.do);
    if (k === "crate" || k === "bucket") return ask(x, { action: "hook", load: k }, (h, c) => hangs(h, c, "hook"));
    if (k === "drop") return ask(x, { action: "drop" }, (h, c) => !hangs(h, c, "hook"));
    const L0 = x.camera.heliNow()?.line;
    return ask(x, { action: "hoist", order: k }, (h, c) =>
      k === "cut"
        ? L0?.from === "hoist" && !hangs(h, c, "hoist")
        : k === "out"
          ? hangs(h, c, "hoist") && h.line!.asked > h.line!.length - 0.01
          : k === "in"
            ? L0?.from === "hoist" && (!h.line || h.line.asked <= h.line.length)
            : hangs(h, c, "hoist") && Math.abs(h.line!.asked - h.line!.length) < 0.05,
    );
  },
  "heli.light": (a, x) => ask(x, { action: "search", on: a.on }, (h) => h.search === a.on),
  "heli.doors": (a, x) => ask(x, { action: "doors", on: a.open }, (_h, c) => c.heliRun!.asked[2]! > 0.5 === a.open),
  "heli.floats": (a, x) =>
    a.do === "out"
      ? ask(x, { action: "floats" }, (h, c) => h.floats > 0 || !!c.heliRun?.swelling)
      : ask(x, { action: "switch", id: "floats", at: a.do === "arm" ? 1 : 0 }, (h) => h.armed === (a.do === "arm")),
  "heli.engine": (a, x) => {
    const k = Number(a.n) - 1;
    return ask(
      x,
      { action: "engine", engine: a.n, on: a.on },
      (h, c) => (h.engines[k] || !!c.heliRun?.sys.cranking[k]) === a.on && k < h.engines.length,
    );
  },
  "heli.fire": (a, x) => {
    const k = (Number(a.n) - 1) as 0 | 1;
    const S = x.camera.heliRun?.sys;
    if (!S || (k === 1 && S.one)) return { ok: false, note: "No such engine" };
    const bottles = S.bottles;
    if (a.do === "bottle") return ask(x, { action: "fire", engine: a.n, on: true }, () => S.bottles < bottles);
    // (the switch flips: pressed only when it is not already so)
    if (S.emer[k] === (a.do === "cut")) return "Already so";
    return ask(x, { action: "fire", engine: a.n }, () => S.emer[k] === (a.do === "cut"));
  },
  "heli.switch": (a, x) =>
    ask(x, { action: "switch", id: a.id, at: a.at }, (_h, c) => near(c.heliRun?.sys.sw[a.id as "battery"], Number(a.at), 1e-6)),
  // (the exercises' words are pairs, not the dictionaries': said in the console's language here)
  "heli.task": async (a, x) => {
    const r = await ask(x, { action: "task", task: a.id }, (h) => h.task?.id === a.id);
    const T = x.camera.heliNow()?.task?.id === a.id ? HELI_TASKS.find((q) => q.id === a.id) : null;
    return T ? `${T.title[x.lang]} — ${T.steps[0]!.say[x.lang]}` : r;
  },
  "heli.taskStop": async (_a, x) => {
    const was = x.camera.heliNow()?.task?.id;
    const r = await ask(x, { action: "task_stop" }, (h) => !h.task);
    const T = was && !x.camera.heliNow()?.task ? HELI_TASKS.find((q) => q.id === was) : null;
    return T ? T.title[x.lang] : r;
  },
  "heli.relaunch": (_a, x) => ask(x, { action: "relaunch" }, (h) => !h.lost),
  "heli.release": (_a, x) => x.tool("flight_action", { action: "release" }),
};

/** What a console asks once (its panel « Machine », its school): the helicopter's switches, its lessons and rescues, in both languages. */
export function crewHeli(c: CameraController) {
  const S = c.flownHeli() && c.heliRun?.sys;
  const bests = heliTaskBests();
  const both = (s: string) => ({ fr: translateTo(s, "fr"), en: translateTo(s, "en") });
  return {
    switches: S
      ? SWITCH_IDS.filter((id) => hasSwitch(S, id)).map((id) => {
          const [, ...places] = sayOf(S, id);
          return { id, l: both(nameOf(sayOf(S, id)[0])), at: S.sw[id], min: SWITCHES[id].min, max: SWITCHES[id].max, places };
        })
      : [],
    tasks: HELI_TASKS.map((x) => ({ id: x.id, kind: x.kind, l: x.title, about: x.brief, level: x.level, best: bests[x.id] ?? null })),
  };
}
