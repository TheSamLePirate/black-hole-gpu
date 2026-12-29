import { fleet } from "../fleet";
// The crew's orders carried out aboard (docs/PLAN-CREW-ACTIONS.md): a crew console (crew/) asks, the pilot's game
// does it — never the stick, the throttle or a free key. Heard from a member joined as "instruments" (the roster's
// role, the server's stamp), meant for us, the pilot's lock open (settings.netCrewActions), its family open now, at
// a sender's pace, each order once, its arguments checked against the act's schema and again against the game
// tool's — then done through the very functions TARS's tools are (called directly: no agent, no model), said in a
// toast with who asked, and answered to every screen.
import { LeverGuard } from "../net/lever-guard";
import { GUIDANCE } from "../controller/guidance";
import type { FleetOrder } from "../game/fleetorders";
import { type EcamButton, ecamDo, ecamPress } from "../controller/jsys-acts";
import { type FcuAsk, fcuAct } from "../controller/fcu-acts";
import { FRENCH } from "../i18n";
import { describe } from "../ai/settings-tools";
import { SCHEMA } from "./schema";
import type { WheelItem } from "./wheel";
import { wgs84Inverse } from "../system/ellipsoid";
import { apEngage, apNav, apSelect } from "../controller/jet-ap-acts";
import type { NetClient } from "../net/client";
import {
  ACTS,
  type Act,
  CREW_TOOLS,
  type CrewAck,
  CrewGate,
  type CrewTool,
  crewSetting,
  type Family,
  readCrewCmd,
  sayOf,
  type WheelNode,
} from "../net/crewcmd";
import type { Args, Param } from "../ai/tool-schema";
import { checkArgs } from "../ai/tool-schema";
import type { Tool } from "../ai/agent";
import type { CameraController } from "../controls";
import type { Settings } from "../settings";
import { lang as gameLang, type Lang, tf, tr } from "../i18n";
import { CHECKLISTS, type FailureKind } from "../game/systems";
import { M_SECONDS } from "../units";
import { unitsFor } from "./unitsys";
import { LPD } from "../controller/lowthrust";
import { obc } from "../obc/runtime";
import { readResult, REFUSED, saidIn } from "./crew-answer";
import { crewHeli, HELI_RUN } from "./crew-exec-heli";
import { crewDrone, LOCAL_RUN } from "./crew-exec-local";
import { otherCraft, SCHOOL_RUN } from "./crew-exec-school";
import { crewSchool, ownNamed } from "./crew-school";
import { A320_RUN } from "./crew-a320";
import { crewAlertHelp } from "./crew-alerts";
import type { SchoolList } from "../net/crewcmd-school";
import { crewShuttle, STS_RUN } from "./crew-exec-shuttle";

export interface CrewExecDeps {
  camera: CameraController;
  settings: Settings;
  /** the game's tools (main.ts: TARS's — the same functions, called directly) */
  tools(): Tool[];
  toast(s: string): void;
  nameOf(slot: number): string;
  /** the families open now (ui/crew-feed.ts crewFamilies) */
  families(): Family[];
  /** whether a player rides aboard our craft (PLAN-VAISSEAUX N3: our copilot — his orders as a crew screen's) */
  aboard?(slot: number): boolean;
  /** an order to another pilot's spacecraft (N1 — ui/netsession.ts spaceOrder): what to say */
  spaceOrder?(slot: number, order: "come" | "hold" | "dock"): string;
  /** (W10) the wheel the pilot would open now (main.ts wheelItems): its functions run for the crew as from the wheel */
  wheel?(): WheelItem[];
  /** how long an exercise's scene may take to stand [ms] (a test's: shorter) */
  patience?: number;
}

/** what an act does aboard: the game tool and its arguments, or the controller's own call; its words back */
export interface ExecCtx {
  camera: CameraController;
  /** the room's fleet orders (N1) */
  spaceOrder?(slot: number, order: "come" | "hold" | "dock"): string;
  /** the asking console's language: its own words for a refusal here */
  lang: Lang;
  /** a game tool run with its arguments checked against its own schema; its result (short), or throws */
  tool(name: string, args: Args): Promise<unknown>;
  /** (W10) the pilot's wheel now */
  wheel?(): WheelItem[];
  /** (CK5) who asks: the sender's slot and name; the thrust lever's guard */
  from?: number;
  who?: string;
  lever?: LeverGuard;
  /** the pilot told at once, before an act that takes its time: its success is not said again */
  tell?(s: string): void;
  /** how long an exercise's scene may take to stand [ms] (a test's: shorter) */
  patience?: number;
}
type Run = (a: Args, x: ExecCtx) => unknown | Promise<unknown>;

/** A crew's contact id as the picture's (RD6): a fight's f:N is cmb:N, the traffic's t:X trf:X — the others the same. */
function picId(v: unknown): string | null {
  const id = typeof v === "string" ? v : "";
  if (!id) return null;
  return id.startsWith("f:") ? `cmb:${id.slice(2)}` : id.startsWith("t:") ? `trf:${id.slice(2)}` : id;
}
/** The name an order names: its track's in the picture now when its id is given (the right one of two of a name). */
function nameOf(a: Args, x: ExecCtx): string | undefined {
  const pid = picId(a.id);
  const T = pid ? x.camera.picture?.byId.get(pid) : undefined;
  return T?.name ?? (typeof a.name === "string" ? a.name : undefined);
}

/** (V8) whether a jet mode asked of the crew is on now — the guidance's owners (controller/guidance.ts), the terrain following's
 *  height —: its answer « ✓ » only when it did */
const owner = (id: string) => (C: CameraController) => !!GUIDANCE.find((g) => g.id === id)?.on(C);
export const MODE_ON: Record<string, ((C: CameraController) => boolean) | undefined> = {
  tanker: owner("aar"),
  orbit: owner("orbit"),
  hold: owner("hold"),
  tf: (C) => C.tfAgl != null,
};

/** (V8) an approach asked: « ✓ » when it is flown (or its airfield's data on the way: flown when they come); else its refusal —
 *  V8's explorer found « Ejected: the jet abandoned flies nothing more » answered « ✓ » to the crew's ILS */
function approachAnswer(r: unknown, C: CameraController) {
  const said = readResult(r).line;
  return C.ilsRun || C.a320App || /coming|arrivent/.test(said) ? r : { ok: false, note: said };
}

export const RUN: Record<Act, Run> = {
  // (a helicopter's: crew-exec-heli.ts)
  ...HELI_RUN,
  // (the Space Shuttle's: crew-exec-shuttle.ts)
  ...STS_RUN,
  // (a drone's, a pilot on foot's: crew-exec-local.ts)
  ...LOCAL_RUN,
  // (the exercises, of any craft: crew-exec-school.ts)
  ...SCHOOL_RUN,
  // (the A320's pedestal: crew-a320.ts)
  ...A320_RUN,
  "cfg.ack": (_a, x) => x.tool("flight_action", { action: "acknowledge" }),
  // (the controls tool for its switches alone)
  "cfg.gear": (a, x) => x.tool("controls", { gear: a.down }),
  "cfg.flaps": (a, x) => x.tool("controls", { flaps: a.pos }),
  "cfg.brake": (a, x) => x.tool("controls", { airBrake: a.on }),
  "cfg.sas": (a, x) => x.tool("controls", { sas: a.on }),
  // (Sam, 28 Dec 2026: the right stays; the pilot is told who, and what it fetches, before it starts)
  "cfg.obc": async (a, x) => {
    const off = !["ready", "booting"].includes(obc.status().phase);
    const who = x.who ?? "Crew";
    if (a.action === "stop") {
      if (!off) x.tell?.(tf("{0} stops the on-board computer", who));
      await obc.stop();
      return "OBC stopped";
    }
    if (off) {
      const mb = Math.round(obc.download() / 1e6);
      x.tell?.(mb ? tf("{0} starts the on-board computer (download: about {1} MB)", who, mb) : tf("{0} starts the on-board computer", who));
    }
    if (a.action === "boot") {
      const st = await obc.boot();
      return st.phase === "ready"
        ? "OBC booted"
        : { ok: false, note: `OBC${x.lang === "fr" ? " : pas démarré" : ": not started"}${st.lastError ? ` — ${st.lastError}` : ""}` };
    }
    const sc = typeof a.script === "string" ? a.script.slice(0, 32) : "diag";
    // (a program of the catalogue alone: runtime.ts)
    if (!(await obc.runScript(sc, "crew")).ok)
      return { ok: false, note: x.lang === "fr" ? `OBC : « ${sc} » n'a pas été lancé` : `OBC: "${sc}" was not started` };
    return `OBC ${sc}`;
  },
  // (the flight plan: its tool's operations; a point changed in place by the controller's own)
  "nav.add": (a, x) =>
    x.tool("flight_plan", {
      action: "add",
      ...(a.query !== undefined ? { query: a.query } : { lat: a.lat, lon: a.lon }),
      ...(a.alt !== undefined ? { altM: a.alt } : {}),
      ...(a.spd !== undefined ? { spdMs: a.spd } : {}),
      ...(a.index !== undefined ? { index: a.index } : {}),
    }),
  "nav.remove": (a, x) => x.tool("flight_plan", { action: "remove", index: a.index }),
  "nav.move": (a, x) => x.camera.routeSetPoint(Number(a.index), { lat: Number(a.lat), lon: Number(a.lon) }),
  "nav.point": (a, x) =>
    x.camera.routeSetPoint(Number(a.index), {
      ...(a.clearAlt ? { alt: null } : a.alt !== undefined ? { alt: Number(a.alt) } : {}),
      ...(a.clearSpd ? { spd: null } : a.spd !== undefined ? { spd: Number(a.spd) } : {}),
    }),
  "nav.clear": (_a, x) => x.tool("flight_plan", { action: "clear" }),
  "nav.cruise": (a, x) =>
    x.tool("flight_plan", {
      action: "cruise",
      ...(a.alt !== undefined ? { altM: a.alt } : {}),
      ...(a.spd !== undefined ? { spdMs: a.spd } : {}),
      ...(a.reserve !== undefined ? { reserveKg: a.reserve } : {}),
    }),
  "nav.direct": (a, x) => x.tool("flight_plan", { action: "direct", index: a.index }),
  "nav.procedures": (_a, x) => x.tool("approach", { action: "procedures" }),
  "nav.target": (a, x) => x.tool("set_target", { name: nameOf(a, x) }),
  // (the aircraft's autopilot: its selectors, its modes, its approaches — never the afterburner or the throttle)
  // (the same actions as TARS's jet_autopilot — controller/jet-ap-acts.ts)
  "ap.set": (a, x) => apSelect(x.camera, a as never),
  "ap.engage": (a, x) => apEngage(x.camera, a),
  "ap.nav": (a, x) => apNav(x.camera, a),
  // (the approach's actions — PLAN-APPROCHES AP6: the simulation's approach state, the same calls as the map's and the MCDU's)
  "app.select": (a, x) =>
    x.camera.approachSelect(
      {
        field: String(a.field),
        ...(a.rwy ? { rwy: String(a.rwy) } : {}),
        ...(a.approach ? { approach: String(a.approach) } : {}),
        ...(a.via ? { via: String(a.via) } : {}),
      },
      "crew",
    ),
  "app.auto": (_a, x) => x.camera.approachSelect({ field: "auto" }, "crew"),
  // (refused — the slope into the relief, no runway, the jet abandoned —: said as a refusal to the crew, not « ✓ »)
  "app.arm": (_a, x) => approachAnswer(x.camera.ilsStart(), x.camera),
  "app.clear": (_a, x) => x.tool("approach", { action: "off" }),
  "app.goAround": (_a, x) => x.tool("flight_action", { action: "go_around" }),
  "app.hold": (a, x) => x.tool("approach", { action: "ils", hold: Number(a.laps) }),
  "ap.ils": async (a, x) => {
    // (its runway or approach: the selection made first, then flown — the old call kept: a field alone)
    if (a.field && (a.rwy || a.approach))
      x.camera.approachSelect(
        { field: String(a.field), ...(a.rwy ? { rwy: String(a.rwy) } : {}), ...(a.approach ? { approach: String(a.approach) } : {}) },
        "crew",
      );
    return approachAnswer(await x.tool("approach", { action: "ils", ...(a.field ? { field: a.field } : {}) }), x.camera);
  },
  "ap.ilsOff": (_a, x) => x.tool("approach", { action: "off" }),
  "ap.mode": async (a, x) => {
    const { mode, ...rest } = a;
    // (the refuelling let go alone — jet_mode's off would drop the orbit and the terrain following with it)
    if (mode === "tankerOff") {
      const C = x.camera;
      if (!C.aar && C.tankerPending == null) return { ok: false, note: "No refuelling engaged" };
      C.tankerPending = null;
      if (C.icpt) C.icptOff();
      C.aarOff();
      return "Refuelling off";
    }
    // (the tanker always asked with its side: jet_mode's tanker alone toggles a refuelling off — a crew's order
    // repeated across the light's delay never undoes itself)
    if (mode === "refuelMode" && !rest.refuelMode) return { ok: false, note: "refuelMode: which way" };
    const r = await x.tool(
      "jet_mode",
      mode === "tanker" ? { action: "tanker", side: rest.side ?? "right", ...rest } : { action: mode, ...rest },
    );
    // (answered by what it did — V8's explorer, tests/verify/crew-explore.test.ts: the arbiter's refusals on the A320 or the
    //  abandoned jet, « Tanker: the F-35's », came back to the console as « ✓ »)
    const on = MODE_ON[String(mode)];
    const want = !(mode === "tf" && !Number(rest.aglM));
    return on && on(x.camera) !== want ? { ok: false, note: readResult(r).line } : r;
  },
  "ap.traffic": (a, x) => {
    const name = nameOf(a, x);
    return x.tool("traffic", { action: a.action, ...(name ? { name } : {}) });
  },
  "ap.goAround": (_a, x) => x.tool("flight_action", { action: "go_around" }),
  // (the A320's FCU — CK2: the same FMGC calls as its cockpit's FCU and TARS's — controller/fcu-acts.ts)
  "ap.fcu": (a, x) => fcuAct(x.camera, a as FcuAsk),
  // (an aircraft's systems — CK3: controller/jsys-acts.ts; the extinguisher, flight_action's)
  "sys.ecam": (a, x) => {
    if (a.button) return ecamPress(x.camera, a.button as EcamButton);
    if (a.line === undefined || typeof a.text !== "string") return { ok: false, note: "ECAM: a line or a button" };
    return ecamDo(x.camera, { line: Number(a.line), text: a.text });
  },
  "fly.lever": (a, x) => {
    const C = x.camera,
      G = x.lever;
    const fr = x.lang === "fr";
    if (!G || x.from === undefined) return { ok: false, note: "No guard" };
    const now = performance.now();
    const v = G.check(x.from, now, C.pilot.throttle);
    if (!v.ok)
      return {
        ok: false,
        note:
          v.why === "pilot"
            ? fr
              ? `Le pilote a la manette (${Math.ceil(v.left / 1000)} s)`
              : `The pilot has the lever (${Math.ceil(v.left / 1000)} s)`
            : fr
              ? `Manette tenue par ${v.by} (${Math.ceil(v.left / 1000)} s)`
              : `Lever held by ${v.by} (${Math.ceil(v.left / 1000)} s)`,
      };
    const said: string[] = [];
    // (the afterburner: the F-35's — its toggle sets the lever full; off: the lever where it is asked, else kept)
    if (a.ab !== undefined) {
      if (fleet.active !== "f35") return { ok: false, note: fr ? "Postcombustion : celle du F-35" : "Afterburner: the F-35's" };
      if (!!a.ab !== C.jetModes.ab) said.push(C.jetToggle("ab"));
    }
    if (a.pos !== undefined) {
      // (a computer's autopilot flying the thrust let go, as the controls tool does; the jet's A/THR drops by itself on the lever moved)
      if (C.pilot.auto !== "none") C.pilot.setAuto(C.pilot.auto);
      if (C.jetModes.ab && Number(a.pos) < 0.99) said.push(C.jetToggle("ab"));
      C.pilot.throttle = Math.min(1, Math.max(0, Number(a.pos)));
      said.push(fr ? `Manette ${Math.round(C.pilot.throttle * 100)} %` : `Throttle ${Math.round(C.pilot.throttle * 100)} %`);
    }
    G.done(x.from, x.who ?? `#${x.from}`, now, C.pilot.throttle);
    return said.join(" — ") || (fr ? "Manette inchangée" : "Throttle as it was");
  },
  "cfg.stovl": (_a, x) => {
    if (fleet.active !== "f35") return { ok: false, note: x.lang === "fr" ? "STOVL : celui du F-35" : "STOVL: the F-35's" };
    // (refused — too fast, not a B —: said as a refusal, judged by the mode unchanged)
    const was = x.camera.stovl.on;
    const said = x.camera.stovlToggle();
    return x.camera.stovl.on === was ? { ok: false, note: said } : said;
  },
  "sys.extinguish": (_a, x) => x.tool("flight_action", { action: "extinguish" }),
  // (the spacecraft's flight computer: its tools, a manoeuvre or a mission previewed (execute: false) or flown)
  "sp.hold": (a, x) => x.tool("hold", { direction: a.direction }),
  "sp.auto": (a, x) => x.tool("autopilot", a),
  "sp.maneuver": (a, x) => x.tool("plan_maneuver", a),
  "sp.mission": (a, x) => x.tool("plan_mission", a),
  "sp.plan": (a, x) => x.tool("manage_plan", { action: a.action }),
  "sp.target": (a, x) => x.tool("set_target", { name: a.name }),
  "sp.release": (_a, x) => x.tool("flight_action", { action: "release" }),
  // (an aircraft's: the same release — controller/release.ts, ⌫'s —, answered by what it let go)
  "ap.release": (_a, x) => x.tool("flight_action", { action: "release" }),
  // (PLAN-VAISSEAUX K6: the controller's own calls — the docking's, the ring's, the plan's burns, the systems')
  "sp.dock": (a, x) => {
    const C = x.camera;
    if (a.action === "undock") return C.docked ? (C.undock(), x.lang === "fr" ? "Désamarré" : "Undocked") : "Not docked";
    if (a.action === "refuel") return C.refuelFromDocked();
    if (a.action === "rcs") return C.rcsModeToggle();
    // (station keeping alone — never the pilot's ⇧8, which undocks a docked craft: docked, refused, said why)
    if (a.action === "keep")
      return (
        C.keepHold() ?? {
          ok: false,
          note:
            x.lang === "fr"
              ? "Amarré : le maintien à poste ne désamarre pas — Désamarrer d'abord"
              : "Docked: station keeping never undocks — Undock first",
        }
      );
    return { ok: false, note: x.lang === "fr" ? "Ordre d'amarrage inconnu" : "Unknown docking order" };
  },
  "sp.ring": (a, x) => (a.dir === 0 ? "No such direction" : x.camera.ringSet(Number(a.dir) > 0 ? 1 : -1)),
  "sp.node": (a, x) => {
    const C = x.camera;
    const i = Number(a.index);
    if (!C.plan.nodes[i]) return "No such burn";
    if (a.action === "delete") {
      C.deleteNode(i);
      return x.lang === "fr" ? "Poussée supprimée" : "Burn removed";
    }
    C.nudgeNode(i, [0, 0, 0], Number(a.dtS ?? 0) / M_SECONDS);
    return x.lang === "fr" ? "Poussée déplacée" : "Burn moved";
  },
  // (the landing point: taken at the landing's next step — only flying the powered landing to a point, under 5 km)
  "sp.lpd": (a, x) => {
    const C = x.camera;
    const L = C.landRun;
    if (C.pilot.auto !== "land" || !L || !(L.q || L.site))
      return {
        ok: false,
        note:
          x.lang === "fr" ? "Le point d'atterrissage : l'atterrissage motorisé d'abord" : "The landing point: the powered landing first",
      };
    const h = C.surfaceInfo()?.alt ?? Number.POSITIVE_INFINITY;
    if (!(h < LPD.below))
      return { ok: false, note: x.lang === "fr" ? "Le point d'atterrissage : sous 5 km" : "The landing point: below 5 km" };
    if (a.lat !== undefined && a.lon !== undefined) C.lpdOrder = { lat: Number(a.lat), lon: Number(a.lon) };
    else C.lpdOrder = { fwd: Number(a.fwd ?? 0), right: Number(a.right ?? 0) };
    return x.lang === "fr" ? "Point d'atterrissage redésigné" : "Landing point redesignated";
  },
  "sp.fleet": (a, x) =>
    x.spaceOrder ? x.spaceOrder(Number(a.slot), a.order as "come" | "hold" | "dock") : { ok: false, note: "Not in a room" },
  // (the refusals said as such, whatever the pilot's language: the console's)
  "sys.step": (a, x) => {
    const k = a.kind as FailureKind;
    if (!x.camera.systemsInfo()?.failures.some((f) => f.kind === k))
      return { ok: false, note: x.lang === "fr" ? "Cette panne n'est pas en cours" : "This failure is not under way" };
    return x.camera.systemsTick(k, Number(a.step), !!a.on);
  },
  "sys.fix": (a, x) => {
    const k = a.kind as FailureKind;
    if (!x.camera.systemsInfo()?.failures.some((f) => f.kind === k))
      return { ok: false, note: x.lang === "fr" ? "Cette panne n'est pas en cours" : "This failure is not under way" };
    if ((x.camera.sysTicks.get(`f:${k}`)?.size ?? 0) < CHECKLISTS[k].steps.length)
      return {
        ok: false,
        note: x.lang === "fr" ? "La checklist d'abord : toutes les étapes cochées" : "The checklist first: every step ticked",
      };
    return x.camera.systemsFixChecked(k);
  },
  // (the F-35's weapons: the backseater's — the weapons tool's actions)
  "wp.radar": (a, x) => x.tool("weapons", { action: "radar", mode: a.mode }),
  "wp.select": (a, x) => x.tool("weapons", { action: "select", weapon: a.weapon }),
  // (by its id first — RD6: the track itself selected, the lock taking the selection —; its name the fallback)
  "wp.lock": (a, x) => {
    const pid = picId(a.id);
    if (pid && x.camera.picture?.byId.has(pid)) x.camera.pictureSelect(pid, "order");
    return x.tool("weapons", { action: "lock", ...(!pid && a.target ? { target: a.target } : {}) });
  },
  // (the crew's ids to the picture's: a fight's f:N is cmb:N, the traffic's t:X trf:X — the others the same)
  "wp.designate": (a, x) => {
    const pid = picId(a.id) ?? "";
    const said = x.camera.pictureSelect(pid || null, "order");
    return { ok: !!x.camera.picture?.byId.has(pid), note: `CREW ▸ ${said}` };
  },
  "wp.fire": (_a, x) => x.tool("weapons", { action: "fire" }),
  "wp.gun": (a, x) => x.tool("weapons", { action: "gun", seconds: a.seconds ?? 1 }),
  "wp.cm": (_a, x) => x.tool("weapons", { action: "countermeasures" }),
  // (W10 — the wheel's function at its place, its label checked: the wheel changed meanwhile — another craft, a sector come or gone —
  // refused, never another function run)
  "wheel.run": (a, x) => {
    const it = wheelAt(x.wheel?.() ?? [], String(a.path));
    if (!it || it.label.en !== a.label)
      return { ok: false, note: x.lang === "fr" ? "La roue a changé : rouvrez-la" : "The wheel has changed: open it again" };
    if (!it.run) return { ok: false, note: x.lang === "fr" ? "Un menu, pas une fonction" : "A menu, not a function" };
    it.run();
    return `${x.lang === "fr" ? it.label.fr : it.label.en} ✓`;
  },
  // (an aircraft's setting — W10 —: the F-35's, the A320's, the flight's — through the settings' own tool, its value checked there)
  "set.aircraft": async (a, x) => {
    const key = String(a.key);
    if (!crewSetting(key)) return { ok: false, note: x.lang === "fr" ? "Pas un réglage d'appareil" : "Not a craft's setting" };
    if (!crewSetting(key, fleet.active))
      return { ok: false, note: x.lang === "fr" ? "Le réglage d'un autre appareil" : "Another craft's setting" };
    const r = (await x.tool("set_settings", { changes: [{ key, value: String(a.value) }] })) as {
      errors?: string[];
      set?: Record<string, unknown>;
    };
    const e = (r as { result?: { errors?: string[] } }).result?.errors ?? r.errors;
    if (e?.length) return { ok: false, note: e[0] };
    return `${key} = ${String(a.value)}`;
  },
  // (W10 — « tout sauf le manche »: one of the game's tools by its name, its arguments its own schema's — checked there)
  "tool.run": (a, x) => {
    const name = String(a.name);
    if (!(CREW_TOOLS as readonly string[]).includes(name)) return { ok: false, note: `not a crew's tool: ${name}` };
    let args: Args;
    try {
      const o = JSON.parse(typeof a.args === "string" && a.args ? a.args : "{}") as unknown;
      if (!o || typeof o !== "object" || Array.isArray(o)) throw new Error("not an object");
      args = o as Args;
    } catch {
      return { ok: false, note: x.lang === "fr" ? "Arguments illisibles" : "Unreadable arguments" };
    }
    // (a spacecraft's exercise begun as a tool: in its own craft only, as from the School view)
    const other = (name === "lesson" || name === "mission") && typeof args.id === "string" && LAUNCHES.has(String(args.action));
    const no = other ? otherCraft(String(args.id), x.lang) : null;
    return no ? { ok: false, note: no } : x.tool(name, args);
  },
};
/** a lesson's, a mission's actions that set the flight up anew */
const LAUNCHES = new Set(["guided", "demo", "try", "fly"]);

/** The wheel's function at a place (« 3/1 »: its fourth sector's second — from 0), or null. */
export function wheelAt(items: WheelItem[], path: string): WheelItem | null {
  let list: WheelItem[] | undefined = items;
  let it: WheelItem | null = null;
  for (const s of path.split("/")) {
    const i = Number(s);
    if (!list || !Number.isInteger(i) || i < 0 || i >= list.length) return null;
    it = list[i]!;
    list = it.sub;
  }
  return it;
}

/** The pilot's wheel as the console is told it (`crew-wheel`): three levels, 40 functions a level at most. */
export function wheelTree(items: WheelItem[], depth = 0): WheelNode[] {
  return items.slice(0, 40).map((it) => ({
    l: { fr: it.label.fr.slice(0, 60), en: it.label.en.slice(0, 60) },
    ...(it.hint ? { h: { fr: it.hint.fr.slice(0, 120), en: it.hint.en.slice(0, 120) } } : {}),
    ...(it.key ? { k: it.key.slice(0, 8) } : {}),
    ...(it.on ? { on: 1 as const } : {}),
    ...(it.run ? { run: 1 as const } : {}),
    ...(it.sub?.length && depth < 2 ? { s: wheelTree(it.sub, depth + 1) } : {}),
  }));
}

/** A fleet order's shape on a map: the points it flies to or about (an orbit's or a hold's centre, a goto's end, a route's points, the
 *  field it lands on), an orbit's radius [m]. */
export function orderPath(o: FleetOrder | null): { path?: { kind: string; pts: [number, number][]; r?: number } } {
  const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
  const P = (ll: { lat: number; lon: number }): [number, number] => [r4(ll.lat), r4(ll.lon)];
  if (!o) return {};
  if (o.kind === "hold") return { path: { kind: "hold", pts: [P(o.fix)] } };
  if (o.kind === "orbit") return { path: { kind: "orbit", pts: [P(o.fix)], r: Math.round(o.radius) } };
  if (o.kind === "goto") return { path: { kind: "goto", pts: [P(o.to)] } };
  if (o.kind === "route") return { path: { kind: "route", pts: o.plan.wps.slice(0, 12).map(P) } };
  if (o.kind === "land") return { path: { kind: "land", pts: [P(o.field)] } };
  return {};
}

/** The pilot's air fleet as the console is told it (`crew-fleet`, W10): each member's place, name, type, role, order, phase, height,
 *  speed, distance, its worst damage [%] and an engine burning, the tanker; the pilot first. */
export function crewFleet(c: CameraController) {
  const all = c.fleetMembers();
  const me = all.find((m) => m.you);
  return all.map((m) => {
    const w = c.wing?.list.find((x) => x.k === m.k);
    const hp = w?.dmg?.hp;
    return {
      ...m,
      // (its distance on the ellipsoid from the pilot — a member on its own order is not measured by the formation: « 0.0 km » shown)
      dist:
        me && !m.you && Number.isFinite(m.lat) && Number.isFinite(me.lat)
          ? Math.round(wgs84Inverse(me.lat, me.lon, m.lat, m.lon).d)
          : m.dist,
      lat: Math.round(m.lat * 1e4) / 1e4,
      lon: Math.round(m.lon * 1e4) / 1e4,
      dmg: hp ? Math.round(100 * Math.max(...Object.values(hp))) : 0,
      fire: !!w?.dmg?.eng.some((e) => e.fire !== null),
      tk: !!w?.texaco,
      ty: w?.airliner?.type ?? null,
      // (CK4 — its order drawn on the crew's map: the points it flies to or about, an orbit's radius; its target given)
      ...(m.you ? {} : orderPath(w?.order ?? null)),
      ...((t) => (t ? { tgt: { name: t.name, lat: Math.round(t.lat * 1e4) / 1e4, lon: Math.round(t.lon * 1e4) / 1e4 } } : {}))(
        m.you ? null : c.assigns?.get(`wng:${m.k}`),
      ),
    };
  });
}

/** The aircraft's settings as the console is told them (`crew-settings`): each its key, words in both languages, group, type, value,
 *  range or choices. */
export function crewSettings(s: Settings, craft: string = fleet.active) {
  const fr = (en: string) => FRENCH.get(en) ?? en;
  return SCHEMA.filter((d) => crewSetting(d.key, craft) && d.type !== "color").map((d) => {
    const D = describe(d, s) as ReturnType<typeof describe> & { options?: { value: unknown; label: string }[] };
    return {
      key: d.key,
      l: { fr: fr(d.label), en: d.label },
      g: { fr: fr(d.group), en: d.group },
      type: D.type,
      value: D.value,
      // (its unit, its notches: the slider's)
      ...("min" in D ? { min: D.min, max: D.max } : {}),
      ...("step" in d && d.step ? { step: d.step } : {}),
      ...("unit" in D && D.unit ? { u: D.unit } : {}),
      ...(D.options ? { options: D.options.map((o) => ({ v: o.value, l: { fr: fr(o.label), en: o.label } })) } : {}),
    };
  });
}

/**
 * The tools a crew may run as its console is told them (W10 — `crew-tools`): each its name, its description's first sentence, its
 * arguments' schemas (their own descriptions left out: the event stays small).
 */
export function crewTools(tools: Tool[]): CrewTool[] {
  const strip = (p: Param): Param =>
    p.type === "array"
      ? { type: "array", items: strip(p.items), ...(p.maxItems !== undefined ? { maxItems: p.maxItems } : {}) }
      : p.type === "object"
        ? {
            type: "object",
            properties: Object.fromEntries(Object.entries(p.properties).map(([k, q]) => [k, strip(q)])),
            ...(p.required ? { required: p.required } : {}),
          }
        : (() => {
            const { description: _d, ...rest } = p;
            return rest as Param;
          })();
  return tools
    .filter((t) => (CREW_TOOLS as readonly string[]).includes(t.name))
    .map((t) => ({
      name: t.name,
      about: (t.description.match(/^[^.:]*[.:]/)?.[0] ?? t.description).slice(0, 220),
      params: Object.fromEntries(Object.entries(t.params ?? {}).map(([k, q]) => [k, strip(q)])),
      required: [...(t.required ?? [])],
    }));
}

export class CrewExec {
  private gate = new CrewGate(4);
  /** (CK1) the crew's orders carried out one at a time: the last one's turn */
  /** (CK5) the thrust lever's guard: one post at a time, the pilot first */
  readonly lever = new LeverGuard();
  private queue: Promise<void> = Promise.resolve();
  constructor(private d: CrewExecDeps) {}

  /** (W10) the console asks what it may run — our game's tools, our wheel, our aircraft's settings, our fleet now —: sent to it alone */
  tools(net: NetClient, from: number, what = "tools") {
    if (net.room?.role !== "pilot") return;
    const m = net.room.members.find((x) => x.slot === from);
    if (m?.role !== "instruments" && !this.d.aboard?.(from)) return;
    if (what === "wheel") net.event({ kind: "crew-wheel", to: from, tree: wheelTree(this.d.wheel?.() ?? []) });
    else if (what === "settings") net.event({ kind: "crew-settings", to: from, list: crewSettings(this.d.settings) });
    else if (what === "heli") net.event({ kind: "crew-told", to: from, what, data: crewHeli(this.d.camera) });
    else if (what === "shuttle") net.event({ kind: "crew-told", to: from, what, data: crewShuttle(this.d.camera) });
    else if (what === "drone") net.event({ kind: "crew-told", to: from, what, data: crewDrone(this.d.camera) });
    // (an exercises' list — « school:mission » —; why each alert is on and what to do)
    else if (what.startsWith("school:"))
      net.event({ kind: "crew-told", to: from, what, data: crewSchool(this.d.camera, what.slice(7) as SchoolList) });
    else if (what === "alerts") net.event({ kind: "crew-told", to: from, what, data: crewAlertHelp(this.d.camera) });
    else if (what === "fleet") net.event({ kind: "crew-fleet", to: from, list: crewFleet(this.d.camera) });
    else net.event({ kind: "crew-tools", to: from, list: crewTools(this.d.tools()) });
  }

  /** an order from a ground station behind the wormhole: no live link — refused, said why in the console's language */
  refuseCut(net: NetClient, from: number, raw: unknown) {
    const r = raw as { id?: unknown; act?: unknown; to?: unknown; lang?: unknown };
    if (r.to !== net.room?.slot || typeof r.id !== "string") return;
    const lang = r.lang === "en" ? "en" : "fr";
    net.event({
      kind: "crew-ack",
      v: 1,
      id: r.id.slice(0, 40),
      to: from,
      act: String(r.act ?? "").slice(0, 32),
      ok: false,
      msg: lang === "fr" ? "Liaison coupée (trou de ver) : enregistrez un message" : "Link cut (wormhole): record a message",
      what: String(r.act ?? "").slice(0, 32),
    } satisfies CrewAck & { kind: string });
  }

  /** an order heard in the room (from: the server's stamp) */
  async handle(net: NetClient, from: number, raw: unknown) {
    const room = net.room;
    if (room?.role !== "pilot") return;
    const p = readCrewCmd(raw);
    // (meant for another pilot: not ours to answer)
    const to = (raw as { to?: unknown })?.to;
    if (to !== room.slot) return;
    const id = p.ok ? p.cmd.id : (p.id ?? "");
    const act = p.ok ? p.cmd.act : String((raw as { act?: unknown })?.act ?? "").slice(0, 32);
    // (the asking console's language — an older one's none: French —, its answer all in it: what was asked, the
    // gates' refusals, the game's own words through its dictionaries)
    const lang: Lang = (raw as { lang?: unknown })?.lang === "en" ? "en" : "fr";
    const say = (fr: string, en: string) => (lang === "fr" ? fr : en);
    const answer = (ok: boolean, msg: string, data?: CrewAck["data"]) => {
      const what = p.ok ? sayOf(p.cmd.act, p.cmd.args)[lang] : act;
      // (the arguments: every other screen says it again in its own language and units)
      const args: CrewAck["args"] = {};
      if (p.ok)
        for (const [k, v] of Object.entries(p.cmd.args).slice(0, 12))
          if (typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) args[k] = v;
      if (id)
        net.event({
          kind: "crew-ack",
          v: 1,
          id,
          to: from,
          act,
          ok,
          msg: saidIn(msg, lang).slice(0, 200),
          what,
          ...(data ? { data } : {}),
          ...(p.ok ? { args } : {}),
        } satisfies CrewAck & { kind: string });
    };
    const sender = room.members.find((m) => m.slot === from);
    if (sender?.role !== "instruments" && !this.d.aboard?.(from))
      return answer(false, say("Seul un écran d'équipage donne des ordres", "Only a crew screen gives orders"));
    if (this.d.settings.netCrewActions === false)
      return answer(false, say("Le pilote a verrouillé les actions de l'équipage", "The pilot has locked the crew's actions"));
    if (!p.ok) return answer(false, p.error);
    const pace = this.gate.pass(from, p.cmd.id, performance.now());
    if (pace === "again") return;
    if (pace === "rate") return answer(false, say("Trop d'ordres — un à la fois", "Too many orders — one at a time"));
    const fam = ACTS[p.cmd.act].fam;
    if (!this.d.families().includes(fam))
      return answer(false, say("Indisponible sur cet appareil ou dans ce mode", "Unavailable on this craft or in this mode"));
    let told = false;
    const ctx: ExecCtx = {
      camera: this.d.camera,
      from,
      who: this.d.nameOf(from),
      lever: this.lever,
      ...(this.d.wheel ? { wheel: this.d.wheel } : {}),
      ...(this.d.spaceOrder ? { spaceOrder: this.d.spaceOrder } : {}),
      tell: (s) => {
        told = true;
        this.d.toast(s);
      },
      lang,
      ...(this.d.patience !== undefined ? { patience: this.d.patience } : {}),
      tool: async (name, args) => {
        const tool = this.d.tools().find((x) => x.name === name);
        if (!tool) throw new Error(`no tool ${name}`);
        const chk = checkArgs(tool, args);
        if (!chk.ok) throw new Error(chk.error);
        return tool.run(chk.args, new AbortController().signal);
      },
    };
    // (PLAN-CREW-COCKPIT CK1 — several tablets ordering at once: their orders carried out one at a time, in the order they came — a tool's
    // run gathers what the game says meanwhile, and another order's words came back as its answer)
    const run = async () => {
      let ok = true,
        msg = "",
        data: CrewAck["data"];
      // (before it is carried out: the craft it is for)
      const named = ownNamed(this.d.camera, p.cmd.act, p.cmd.args, gameLang);
      try {
        const r = readResult(await RUN[p.cmd.act](p.cmd.args, ctx));
        msg = r.line;
        data = r.data;
        if (r.refused || REFUSED.test(msg)) ok = false;
      } catch (e) {
        ok = false;
        msg = (e instanceof Error ? e.message : String(e)).slice(0, 160);
      }
      const who = this.d.nameOf(from);
      const what = tr(sayOf(p.cmd.act, named, unitsFor(this.d.settings)));
      if (!ok || !told) this.d.toast(ok ? tf("{0} (crew): {1}", who, what) : tf("{0} (crew): {1} — refused: {2}", who, what, msg));
      answer(ok, msg, data);
    };
    const turn = this.queue.then(run, run);
    this.queue = turn.catch(() => {});
    await turn;
  }
}
