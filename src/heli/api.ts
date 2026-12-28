import type { CameraController } from "../controls";
import type { TourAsk } from "../controller/heliaids";
import { HELI_MODES, type HeliAsk } from "../controller/heliflight";
import { heliTasks } from "../controller/helitask";
import { type HeliTaskId, heliTaskOf } from "./tasks";
import { fleet } from "../fleet";
import { type HeliId, isHeli } from "../vessels";
import { CARRIER, type CarrierId } from "../game/carrier";
import { t, tf } from "../i18n";
import { AFCS_MODES, type AfcsMode } from "./afcs";
import { nameOf } from "./deck";
import {
  FAIL_IDS,
  type FailId,
  FAILURES,
  hasFailure,
  hasSwitch,
  type HeliSystems,
  type Lamp,
  LAMPS,
  lampsOf,
  placeOf,
  sayOf,
  SWITCH_IDS,
  SWITCHES,
  type SwitchId,
} from "./systems";

// The flown helicopter's handle (docs/PLAN-NAVETTE-HELICOPTERES.md, H2): `__bh.heli` and TARS's helicopter tool. Its actions are the
// controller's own (controller/heliflight.ts), the ones the keys and the craft's choice call: no second path.

export interface HeliApi {
  /** how it flies now — null: no helicopter flown —: its place (WGS84 °, m), its height over the ground, its speeds [m/s], its attitude [°],
   *  its system's mode and what it holds, its rotor's speed and its engines' torque (1: 100 %), its fuel, its doors, how it was lost */
  state(): ReturnType<CameraController["heliNow"]>;
  /** taken — the H145, the EC130; none given: the one flown, else the H145 —: on the nearest airfield's runway (null: done; else why not) */
  fly(kind?: HeliId): string | null;
  /** its control system's way: gtc (hands-on hover), att, sas, off; the next one when not given */
  mode(m?: AfcsMode): string;
  /** its sliding doors open or shut; flipped when not given */
  doors(open?: boolean): string;
  /** an engine (1, 2) running or shut down; flipped when not given */
  engine(n: 1 | 2, on?: boolean): string;
  /** its autopilot, each on its own axis: a heading [°], an airspeed [m/s], a height over the sea [m], a climb [m/s], a height over the
   *  ground [m] (one of the last three); null lets that one go; nothing: what it has now held, or all let go */
  ap(ask?: HeliAsk): string;
  /** its autopilot and its flight to a place let go: what they held, the hover's own control system keeps */
  apOff(): string;
  /** it flies itself to a place [°] over the relief, to a hover over it, or down on it */
  go(to: { lat: number; lon: number; name?: string; land?: boolean; hover?: number }): string;
  /** up to a hover where it stands; down where it is; along the flight plan */
  takeoff(): string;
  land(): string;
  plan(): string;
  /** a switch of its cockpit (heli/systems.ts SWITCHES) to a place, or to the next; every one of them: its name, its place, its places */
  switch(id: SwitchId, v?: number): string;
  switches(): { id: SwitchId; name: string; at: number; says: string; min: number; max: number }[];
  /** an engine's (1, 2) emergency switch: its fuel and its air cut, or open again; `bottle`: a fire bottle into it */
  fire(n: 1 | 2, bottle?: boolean): string;
  /** its current, its tanks, its engines' gas, its oils, its hydraulics, the lamps of its warning unit — null: not flown */
  systems(): (Omit<HeliSystems, "sw"> & { lamps: Lamp[] }) | null;
  /** something breaks (`on` false: mended); every one that can, its name, whether it has */
  fail(id: FailId, on?: boolean): string;
  failures(): { id: FailId; name: string; on: boolean }[];
  /** the belly hook: a load taken under it (crate 600 kg, bucket 900 kg, or the one lying there), let go */
  hook(kind?: "crate" | "bucket"): string;
  drop(): string;
  /** the hoist: the rescuer down on its cable, up again, stopped where it is, its cable cut */
  hoist(what: "out" | "in" | "stop" | "cut"): string;
  /** its searchlight lit or not (flipped when not given): it looks where the pilot looks, or at what hangs */
  search(on?: boolean): string;
  /** its emergency floats out: armed first (switch « floats »), under 150 km/h; armed, they go off by themselves on the water */
  floats(): string;
  /** it flies itself onto a carrier at sea (`__bh.carrier`) — the one asked, else the nearest —, its deck moving under it */
  ship(kind?: CarrierId): string;
  /** the lessons and the rescues (heli/tasks.ts): what they are, their best marks; one begun — taken to its start, its hour —, let go (null) */
  tasks(): ReturnType<typeof heliTasks>;
  task(id: HeliTaskId | null): string;
  /** steadied: from any attitude, level, slowed to a still hover where it can stop, 30 m up at the least */
  recover(): string;
  /** it flies itself back where it took off (its ship included), to the nearest airfield, and lands */
  home(): string;
  field(): string;
  /** round a place, on and on: `lat`, `lon` [°] (none: beside it), `r` how far [m], `dir` 1 clockwise, −1 not, `facing` its nose to it, slowly,
   *  `over` how high over the ground there [m]; null: let go */
  tour(ask?: TourAsk | null): string;
  /** its protections on or off (flipped when not given): the ground ahead cleared, its autorotation flown by itself */
  protect(on?: boolean): string;
  /** set down again where it took off — on its ship, where that now is —, both engines running */
  relaunch(): string;
  /** in the air at a place [°], `h` over the ellipsoid [m], heading [°], speed ahead [m/s] (null: done; else why it cannot) */
  air(at: { lat: number; lon: number; h: number; hdg?: number; speed?: number }): string | null;
  /** its ways of flying: their names, what they do */
  modes(): { id: AfcsMode; name: string; says: string }[];
}

/** `taken`: the page told the craft changed (its panels, its URL — main.ts); `hour`: the game's date set (an exercise's) */
export function heliApi(c: CameraController, taken: () => void = () => {}, hour: (iso: string) => void = () => {}): HeliApi {
  return {
    state: () => c.heliNow(),
    fly(kind = isHeli(fleet.active) ? fleet.active : "h145") {
      if (c.flownHeli()?.K.id === kind) return null;
      if (!c.piloting) return t("A craft must be flown first");
      const why = c.switchVessel(kind);
      if (why) return why;
      c.s.vessel = fleet.active;
      taken();
      return null;
    },
    mode(m) {
      if (m !== undefined && !AFCS_MODES.includes(m)) return tf("No such mode: {0}", String(m));
      return c.heliHelp(m);
    },
    doors(open) {
      const R = c.flownHeli() ? c.heliRun! : null;
      if (R && open !== undefined && R.asked[2]! > 0.5 === open) return open ? t("Sliding doors opening") : t("Sliding doors closing");
      return c.heliSystem("doors");
    },
    engine(n, on) {
      const F = c.flownHeli();
      if (n !== 1 && (n !== 2 || F?.K.engines === 1)) return tf("No such engine: {0}", String(n));
      if (F && on !== undefined && F.state.engines[n - 1] === on) return on ? tf("Engine {0} running", n) : tf("Engine {0} shut down", n);
      return c.heliSystem(n === 1 ? "engine1" : "engine2");
    },
    ap: (ask) => c.heliAp(ask),
    apOff() {
      if (!c.flownHeli()) return t("No helicopter flown");
      c.heliApOff();
      return t("Autopilot off");
    },
    go(to) {
      const D = Math.PI / 180;
      const name = to.name ?? `${to.lat.toFixed(3)}, ${to.lon.toFixed(3)}`;
      return c.heliGo([{ lat: to.lat * D, lon: to.lon * D, name, land: to.land, hover: to.hover }]);
    },
    takeoff: () => c.heliSystem("takeoff"),
    land: () => c.heliSystem("land"),
    plan: () => c.heliSystem("plan"),
    switch: (id, v) => c.heliSwitch(id, v),
    switches() {
      const S = c.flownHeli() && c.heliRun?.sys;
      if (!S) return [];
      return SWITCH_IDS.filter((id) => hasSwitch(S, id)).map((id) => ({
        ...{ id, name: nameOf(sayOf(S, id)[0]), at: S.sw[id], says: placeOf(S, id), min: SWITCHES[id].min, max: SWITCHES[id].max },
      }));
    },
    fire: (n, bottle) => c.heliFire((n - 1) as 0 | 1, bottle),
    systems() {
      const F = c.flownHeli();
      const S = F && c.heliRun?.sys;
      if (!S) return null;
      const { sw: _, ...rest } = S;
      const L = lampsOf(S, { engines: F.state.engines, nr: F.out?.nr ?? 1, onGround: F.onGround, held: F.afcs.mode !== "off" });
      return { ...structuredClone(rest), lamps: LAMPS.filter((k) => L[k]) };
    },
    fail: (id, on) => c.heliFail(id, on),
    failures() {
      const S = c.flownHeli() && c.heliRun?.sys;
      return S ? FAIL_IDS.filter((id) => hasFailure(S, id)).map((id) => ({ id, name: t(FAILURES[id]), on: S.failed[id] })) : [];
    },
    hook: (kind) => c.heliLine("hook", kind),
    drop: () => c.heliLine("drop"),
    hoist: (what) => (["out", "in", "stop", "cut"].includes(what) ? c.heliLine(what) : tf("No such order: {0}", String(what))),
    search(on) {
      const R = c.flownHeli() ? c.heliRun! : null;
      if (R && on !== undefined && R.search === on)
        return on ? t("Searchlight on: it looks where you look, or at what hangs") : t("Searchlight off");
      return c.heliSystem("search");
    },
    floats: () => c.heliSystem("floats"),
    ship: (kind) => (kind !== undefined && !(kind in CARRIER) ? tf("No such ship: {0}", String(kind)) : c.heliShip(kind)),
    tasks: heliTasks,
    task(id) {
      if (id === null) return c.heliTaskStop();
      const X = heliTaskOf(id);
      if (X?.start && c.flownHeli()) hour(X.start.date);
      return c.heliTaskStart(id);
    },
    recover: () => c.heliSystem("recover"),
    home: () => c.heliSystem("home"),
    field: () => c.heliSystem("field"),
    tour: (ask = {}) => (ask !== null ? c.heliTour(ask) : c.heliRun?.tour || !c.flownHeli() ? c.heliTour() : t("Autopilot off")),
    protect: (on) => (c.flownHeli() ? c.heliGuard(on) : t("No helicopter flown")),
    relaunch: () => c.heliSystem("relaunch"),
    air: (at) => (c.flownHeli() ? c.heliAir(at) : t("No helicopter flown")),
    modes: () => AFCS_MODES.map((id) => ({ id, name: t(HELI_MODES[id].name), says: t(HELI_MODES[id].says) })),
  };
}
