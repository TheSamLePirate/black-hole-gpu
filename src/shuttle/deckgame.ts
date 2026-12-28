// The Shuttle's flight deck answered by the game (docs/PLAN-NAVETTE-HELICOPTERES.md, N8): the controls whose system the game flies — the
// landing gear, the drag chute, the speed brake, the pitch and roll modes, the payload bay doors, the master alarm, the lights, the
// displays and their keys, the keyboards — do it by the same actions as the keyboard, the wheel, __bh and TARS; the game's state shows on
// their switches (deckSync). The others move, their lamps and talkbacks with them, and their tooltip says their system is not simulated.

import type { NasalCall } from "../a320/deckctl";
import type { DeckControl } from "../a320/deck";
import type { Props } from "../a320/rig";
import { lang, t, tf } from "../i18n";

import type { ArmState } from "./armdrive";
import type { AbortMode } from "./aborts";
import { CCTV, type CctvSource, sourceProp } from "./cctv";
import type { DapButton } from "../controller/shuttleprop";
import { DECK_LIGHT } from "./decklights";
import { type DpsPage, edgeOf, keyOf, type MedsPages } from "./du/pages";
import type { Sight, SightMount } from "./sight";
import frDeck from "./fr-deck";
import { type Dap, type Engines, type gaugeOf, type TankId, VALVES } from "./propulsion";
import { BACKUP, outputs, statusMatrix, works } from "./computers";
import {
  alarm,
  apuReady,
  at,
  cryoPress,
  CRYO,
  controlled,
  dpsWorld,
  freonFlow,
  HYD,
  MOMENTARY,
  type OrbiterState,
  type Power,
  smokeLights,
  SWITCHES,
  waterFlow,
} from "./systems";

const S = "fdm/jsbsim/systems/";
export const BAY = `${S}mechanical/pb-door-auto-switch`;
const HATCH = /^sim\/model\/panel\/cover\//;
/** the sight's two switches (panels O1, O19), where it is mounted, its knob */
const SIGHT_SWITCH = new RegExp(`^${S}electrical/hud/coas-pwr-(fwd|aft)-switch$`);
const DISPLAY_POWER = new RegExp(`^${S}electrical/hud/|^${S}light/hud-dim-`);
/** the systems' switches (systems.ts) by their property, the momentary ones by theirs; the gauges' selectors, read here alone */
const SWITCH_OF = Object.keys(SWITCHES).map((k) => [S + k, k] as const);
/** those FlightGear keeps elsewhere */
export const ELSEWHERE: Record<string, string> = {
  "controls/shuttle/srb-separation-mode": "sep/srb-mode",
  "controls/shuttle/et-separation-mode": "sep/et-mode",
  "fdm/jsbsim/fcs/controller-power-cdr": "fcs/controller-power-cdr",
  "fdm/jsbsim/fcs/controller-power-plt": "fcs/controller-power-plt",
  "fdm/jsbsim/fcs/controller-power-aft": "fcs/controller-power-aft",
  "controls/shuttle/ku-antenna-slew-rate": "ku/slew-rate",
  "controls/shuttle/ku-function": "ku/function",
  "controls/shuttle/ku-mode": "ku/mode",
};
/** its extra orbital engines' tanks, carried in the bay on a few flights alone */
const KIT = new RegExp(`^${S}oms-hardware/(helium|tank)-kit-oms-valve-[AB]-status$`);
/** the systems' switch a property is (null: none) */
const switchOf = (prop: string): string | null =>
  ELSEWHERE[prop] ?? (prop.startsWith(S) && prop.slice(S.length) in SWITCHES ? prop.slice(S.length) : null);
/** what the flight displays read of the deck by themselves (du/data.ts, du/meds.ts, du/hud.ts): the ball's, the compass's, the air data's
 *  and the radar altimeter's selectors, each display's brightness, the head-up displays' modes */
const SHOWN = new RegExp(
  `^${S}(adi/(attitude|error-range|rate-range|hsi-source|hsi-unit|hsi-mode|air-data)-select|navigation/rdr-altm|light/hud-bright-(cmd|plt)|dps/crt[lr]-sel)$|^sim/model/shuttle/controls/PFD/mode\\d+$|^controls/shuttle/Hud-cover-(cmd|plt)-show$`,
);
const HUD_MODE = new RegExp(`^${S}hud/mode-switch-(cdr|plt)$`);
/** the lever between the seats' (« SPD BK/THROT »), whose hand it is in; the body flap's switch; the aft station's SENSE */
export const LEVER = "fdm/jsbsim/fcs/throttle-cmd-norm";
const BY_HAND = "controls/shuttle/man-sb-thrust-select";
const FLAP = `${S}fcs/bodyflap-manual-switch`;
const SENSE = `${S}fcs/sense-switch`;
/** the landing system's thumbwheels: a click, one more or one less */
const WHEEL = new RegExp(`^${S}navigation/channel([123])-(up|dn)$`);
/** the lever's notches: a tenth each (FlightGear's list, 0…55, was its angle's) */
export function leverNotches(controls: readonly DeckControl[]) {
  const tenths = Array.from({ length: 11 }, (_, k) => String(k / 10));
  for (const c of controls)
    for (const a of c.actions) for (const b of a.bindings) if (b.property === LEVER && Array.isArray(b.value)) b.value = tenths;
}
const MOMENT_OF = Object.keys(MOMENTARY).map((k) => S + k);
const SELECTOR = new RegExp(`^${S}(eclss|electrical)/gauges/[a-z0-9-]+-(switch|knob)$`);
const FUNCTION = new RegExp(`^${S}dps/idp-function-switch(?:\\[(\\d)\\])?$`);
/** the caution and warning panel's lights the systems and the propulsion do not drive otherwise */
const LIGHTS_CW = [
  ...["main-bus-undervolt", "ac-voltage", "fuel-cell-reac", "fuel-cell-stack-temp", "fuel-cell-pump", "freon-loop", "h2o-loop"],
  ...["hyd-press", "apu-temp", "apu-overspeed", "apu-underspeed", "cabin-atm", "avbay-cabin-air", "mps", "imu-dlma", "air-data"],
  "gpc-hardware-fault",
];
/** « BFC DISENGAGE » (panel F6), sprung back to its middle; what its script does */
const DISENGAGE = `${S}dps/bfs/disengage-switch`;
const SMOKE = [1, 2, 3].flatMap((k) => ["l", "r"].map((s) => `sd-avbay${k}-light-${s}`));
const kelvin = (f: number) => (f - 32) / 1.8 + 273.15;
const nth = (base: string, i: number, rest: string) => `${S}${base}${i ? `[${i}]` : ""}/${rest}`;
/** the climb: panel F6's ABORT MODE (−1 RTLS, 0 OFF, 1 ATO, 2 TAL) and what lights its button; each engine's run command, its shutdown
 *  button's red light at 0 — left, right, upper, against ours: upper, left, right */
const ABORT_SWITCH = `${S}abort/abort-mode-switch`;
const ABORT_LIT = `${S}abort/abort-mode`;
const ABORT_AT = { rtls: -1, ato: 1, tal: 2 } as const;
const RUN = ["engine[2]", "engine", "engine[1]"].map((e) => `${S}mps/${e}/run-cmd`);
/** the panels' lights' knobs: the cabin's light in the game */
const LIGHTS = new RegExp(`^${S}light/console-eff-norm-panel-left$`);
/** the propulsion's switches: its valves (O7, O8), the orbital engines' arming (C3), the entry's yaw jets (L2) — their property ↔ the
 *  valve (propulsion.ts) */
const VALVE_OF = new Map(VALVES.map((id) => [`${S}${id.replace("/", "-hardware/")}-status`, id]));
const ARM = { left: `${S}oms-hardware/engine-left-arm-cmd`, right: `${S}oms-hardware/engine-right-arm-cmd` } as const;
const ENTRY_MODE = `${S}fcs/entry-mode-switch`;
const GAUGES = `${S}oms-hardware/gauges/`;
const SIDES = ["left", "right"] as const;

export interface ShuttleDeckGame {
  gearDown(): boolean;
  setGear(down: boolean): void;
  /** the autopilot: the entry and its landing — on, off */
  auto(): boolean;
  setAuto(on: boolean): void;
  bay(): boolean;
  setBay(open: boolean): void;
  chuteOut(): boolean;
  chute(): void;
  brake(): number;
  setBrake(v: number): void;
  silence(): void;
  light(): number;
  setLight(v: number): void;
  pages: MedsPages;
  /** its climb (controller/ascent.ts): an engine shut down (0 upper, 1 left, 2 right), the one lost; an abort asked, the one under way */
  climb: {
    shut(engine: number): void;
    lost(): readonly number[];
    abort(mode: "rtls" | "tal" | "ato"): void;
    mode(): AbortMode | null;
    /** « SRB SEP », « ET SEP » */
    separate(what: "boosters" | "tank"): void;
  };
  /** « SPD BK/THROT »: its lever 0…1 as it stands, by hand (null: the computers'); the body flap's switch, by hand (null: its schedule) */
  levers: {
    byHand(): boolean;
    at(): number;
    take(lever: number | null): void;
    flap(): -1 | 0 | 1 | null;
    setFlap(way: -1 | 0 | 1 | null): void;
    /** the aft station's sense now; as set by hand */
    sense(): -1 | 0 | 1;
    setSense(s: -1 | 0 | 1): void;
    /** the attitude now kept for the ball (« ATT REF ») */
    attRef(): void;
  };
  /** its systems (controller/orbiter.ts): as they stand, one of their switches moved, an avionics bay's bottle fired (1…3); how far its
   *  bay's doors are open 0…1; whether the main engines run */
  systems: {
    state(): OrbiterState;
    power(): Power;
    set(id: string, v: number): void;
    discharge(bay: number): void;
    /** the main engines' pipes dumped */
    dump(): void;
    /** the backup computer engaged, disengaged; a display given to a computer */
    backup(on: boolean): void;
    give(gpc: number, crt: number): boolean;
    /** an item of the inertial units' page or the star trackers' */
    align(page: "imu" | "trk", n: number, v?: number): boolean;
    bayAt(): number;
    burning(): boolean;
    /** a main engine's valves held by its lost hydraulics (0 the upper one, 1 the left, 2 the right) */
    locked(engine: number): boolean;
  };
  /** its propulsion (controller/shuttleprop.ts) */
  prop: {
    valve(id: string): boolean;
    setValve(id: string, open: boolean): void;
    arm(side: "left" | "right"): boolean;
    setArm(side: "left" | "right", on: boolean): void;
    setEngines(e: Engines): void;
    /** the forward module emptied before the entry (items 35 to 37) */
    fwd(o: "arm" | "dump" | "off"): void;
    noYaw(): boolean;
    setNoYaw(off: boolean): void;
    dap(): Dap;
    mode(): "auto" | "inrtl" | "lvlh" | "free";
    press(b: DapButton): void;
    gauge(k: TankId): ReturnType<typeof gaugeOf>;
    /** the turns its thrusters are at −1…1: nose up, nose right, roll left */
    turns(): readonly [number, number, number];
  };
  /** its robot arm (controller/arm.ts): as it stands; one of its panel's switches, by its name there (panel A8, `rms/…`) */
  arm: {
    state(): ArmState;
    set(id: string, v: number): void;
    /** an item of its page (SPEC 94) */
    item(n: number, v?: number): boolean;
  };
  /** its television: what each monitor shows (controller/arm.ts) */
  tv: { source(monitor: 0 | 1): CctvSource; select(monitor: 0 | 1, s: CctvSource): void };
  /** its optical alignment sight (sight.ts), the eye brought behind it */
  sight: { state(): Sight; look(at: SightMount): void };
  /** the flight's clock [s]: its event timer's */
  clock(): number;
  /** what is refused, said to the pilot */
  say(what: string): void;
}

/** The event timer's three switches and its thumbwheels' levers (panel C2); the monitors' and the mission's clock's (A3, O3). */
const TIMER = new RegExp(`^${S}timer/(?:event-tmr-(mode|cntrl|set)|timer([1-4])-(up|dn))$`);
const OURS = /^kerr\/(cctv\/|mission-timer$)/;
/** what the arm's three windows show, their breaker and the quantities' (panels A8, O14; the timers' breakers with them) */
const ARM_WINDOWS = new RegExp(`^${S}(rms/parameter-selection-mode|circuit-breakers/((event|mission)-timer-(aft|fwd)|rms-oms-qty-gauge))$`);
/** The arm's switches the game follows (panel A8; the payload's latches, panel A6). */
const RMS = `${S}rms/`;
const RMS_SWITCHES = new Set([
  "rms-power-switch",
  "shoulder-brace-release-switch",
  "mpm-deploy-switch",
  "mpm-release-switch",
  "rms-brake-switch",
  "rms-save-switch",
  "joint-sel-mode",
  "drive-selection-switch",
  "drive-sel-exe",
  "direct-drive-switch",
  "auto-switch",
  ...[1, 2, 3, 4, 5].map((k) => `retention-release-${k}-switch`),
]);
const rmsOf = (prop: string) => (prop.startsWith(RMS) && RMS_SWITCHES.has(prop.slice(RMS.length)) ? prop.slice(RMS.length) : null);

/** The orbital autopilot's push-buttons (C3, A6): FlightGear's words → the controller's. */
const dapWord = (...a: (number | string)[]) =>
  a
    .map((x) => String(x).toLowerCase())
    .join("-")
    .replace("vrn", "vern") as DapButton;

/** FlightGear's calls the game does (« SpaceShuttle.gear_down »). */
const CALLS: Record<string, (g: ShuttleDeckGame, P: Props, a: (number | string)[]) => void> = {
  "orbital_dap_manager.control_select": (g, _P, [m]) => g.prop.press(dapWord(m!)),
  "orbital_dap_manager.dap_select": (g, _P, [m]) => g.prop.press(dapWord(m!)),
  "orbital_dap_manager.jet_select": (g, _P, [m]) => g.prop.press(dapWord(m!)),
  "orbital_dap_manager.z_mode_select": (g, _P, [m]) => g.prop.press(`${String(m).toLowerCase()}z` as DapButton),
  "orbital_dap_manager.translation_mode_select": (g, _P, [m, axis]) => g.prop.press(dapWord(axis!, m!)),
  "orbital_dap_manager.rot_rate_select": (g, _P, [m, axis]) => g.prop.press(dapWord(axis!, m!)),
  arm_gear: (_g, P) => void (P[`${S}landing/gear-armed`] = 1),
  gear_down: (g, P) => {
    if (g.gearDown()) return;
    if (!Number(P[`${S}landing/gear-armed`])) return g.say(t("Landing gear: ARM first"));
    g.setGear(true);
  },
  arm_drag_chute: (_g, P) => void (P[`${S}landing/chute-armed`] = 1),
  deploy_chute: (g, P) => {
    if (g.chuteOut()) return;
    if (!Number(P[`${S}landing/chute-armed`])) return g.say(t("Drag chute: ARM first"));
    g.chute();
  },
  jettison_drag_chute: (g) => {
    if (g.chuteOut()) g.chute();
    else g.say(t("Drag chute: not out"));
  },
  "master_alarm_mngr.unset_alarm": (g) => g.silence(),
  coas_att_ref: (g) => g.levers.attRef(),
  // (said by their switch itself, or their button — pushed — moved with them)
  "air_data_system.update_adta_status": () => {},
  hud_bright_mode: () => {},
  bodyflap_up: () => {},
  bodyflap_down: () => {},
  force_external_tank_separate: () => {},
  fuel_dump_start: (g) => g.systems.dump(),
  ku_antenna_slew_loop: () => {},
  "antenna_manager.set_quadrant": () => {},
  "antenna_manager.ku_antenna_search_init": () => {},
  "antenna_manager.ku_antenna_search_end": () => {},
  coas_look: (g, _P, [at]) => g.sight.look(at === "aft" ? "aft" : "fwd"),
  "coas_device.toggle_filter": (g) => void (g.sight.state().filter = !g.sight.state().filter),
  "coas_device.increase_brightness": (g) => g.sight.state().dim(0.1),
  "coas_device.decrease_brightness": (g) => g.sight.state().dim(-0.1),
  ssme_cutoff: (g, _P, [k]) => g.climb.shut([1, 2, 0][Number(k)] ?? 0),
  // (« PRESS TO ABORT »: FlightGear's three calls, one abort — the mode's on the knob)
  init_rtls: (g, P) => {
    const at = Number(P[ABORT_SWITCH] ?? 0);
    const mode = (["rtls", "ato", "tal"] as const).find((m) => ABORT_AT[m] === at);
    if (mode) g.climb.abort(mode);
    else g.say(t("Abort: turn the ABORT MODE knob first"));
  },
  "fire_sim.apply_halon": (g, _P, [bay]) => g.systems.discharge(Number(String(bay).slice(-1))),
  bfs_engage: (g) => g.systems.backup(true),
  bfs_disengage: (g) => g.systems.backup(false),
  // (its displays' switches: the state's own)
  bfs_crt: () => {},
  fire_supp_avbay1: () => {},
  // (said by their switch itself, moved with them)
  fuel_cell_purge_manage: () => {},
  "master_alarm_mngr.unlock_smoke_detection": () => {},
  init_ato: () => {},
  update_site_by_index: () => {},
  update_rms_drive_selection_hw: (g, P) => {
    P[`${RMS}drive-selection-actual`] = P[`${RMS}drive-selection-switch`] ?? 10;
    g.arm.set("drive", Number(P[`${RMS}drive-selection-switch`] ?? 10));
  },
};
/** the push-buttons the game does by their name: the modes of the pitch, of the roll and yaw, the speed brake's */
const pushed = (object: string): ((g: ShuttleDeckGame) => void) | null => {
  if (/^button_(pitch|roll-yaw)_auto_(cmd|plt)$/.test(object)) return (g) => !g.auto() && g.setAuto(true);
  if (/^button_(pitch|roll-yaw)_css_(cmd|plt)$/.test(object)) return (g) => g.auto() && g.setAuto(false);
  // (the three master alarm buttons: FlightGear's script on them is not in their bindings — they did nothing until N10)
  if (/^button_master-alarm_(cmd|plt|pbs)$/.test(object)) return (g) => g.silence();
  // (« SPD BK/THROT », « BODY FLAP »: the computers', or by hand — the lever, the switch where they are)
  if (/^button_sb_(cmd|plt)$/.test(object)) return (g) => g.levers.take(g.levers.byHand() ? null : g.levers.at());
  if (/^button_bf_(cmd|plt)$/.test(object)) return (g) => g.levers.setFlap(g.levers.flap() === null ? 0 : null);
  if (object === "button_srb_sep") return (g) => g.climb.separate("boosters");
  if (object === "button_et_sep") return (g) => g.climb.separate("tank");
  return null;
};

/** A control pressed (its object): the displays' keys, the keyboards, the push-buttons. True: the game did it. */
export function shuttlePress(g: ShuttleDeckGame, P: Props, c: DeckControl): boolean {
  for (const o of c.objects) {
    const e = edgeOf(o);
    if (e) return g.pages.edge(e.name, e.key);
    const k = keyOf(o);
    if (k) {
      // (the left keyboard on CRT 1 or 3, the right one on 2 or 3, by the centre panel's switches; the aft one on 4)
      const idp =
        k.board === 2 ? 4 : k.board === 0 ? (Number(P[`${S}dps/crtl-sel`] ?? 1) ? 1 : 3) : Number(P[`${S}dps/crtr-sel`] ?? 0) ? 3 : 2;
      g.pages.key(idp, k.key);
      return true;
    }
    const f = pushed(o);
    if (f) {
      f(g);
      return true;
    }
  }
  return false;
}

/** A call of a control's binding: true when the game does it. */
export function shuttleCall(g: ShuttleDeckGame, P: Props, c: NasalCall): boolean {
  const f = CALLS[c.fn.replace(/^SpaceShuttle\./, "")];
  if (!f) return false;
  f(g, P, c.args);
  return true;
}

/** « ITEM n EXEC » on the computers' page of the phase: the deorbit's engines (1 both, 2 left, 3 right, 4 the thrusters), the forward module emptied (35 armed, 36, 37 off); on orbit the
 *  manoeuvre started, the track (18, 19), cancelled (21). False: an illegal entry. */
export function shuttleItem(g: ShuttleDeckGame, mode: number, n: number, page: DpsPage = "main", v?: number): boolean {
  if (page === "pdrs") return g.arm.item(n, v);
  if (page === "trk" && (n === 26 || n === 27)) {
    g.sight.look(n === 26 ? "fwd" : "aft");
    return true;
  }
  if (page === "imu" || page === "trk") return g.systems.align(page, n, v);
  if ((page !== "main" && page !== "horiz") || v !== undefined) return false;
  if (mode >= 301 && mode <= 303) {
    const e = (["both", "left", "right", "rcs"] as const)[n - 1];
    const f = (["arm", "dump", "off"] as const)[n - 35];
    if (e) g.prop.setEngines(e);
    else if (f) g.prop.fwd(f);
    return !!(e || f);
  }
  if (mode >= 200 && mode < 300 && (n === 18 || n === 19 || n === 21)) {
    g.prop.press(n === 21 ? "inrtl" : "auto");
    return true;
  }
  return false;
}

/** A switch moved: true when the game follows it. */
export function shuttleChanged(g: ShuttleDeckGame, prop: string, v: number): boolean {
  if (prop === BAY) {
    // (its places: −1 CLOSE, 0 STOP, 1 OPEN)
    if (v !== 0 && v > 0 !== g.bay()) g.setBay(v > 0);
    return true;
  }
  if (LIGHTS.test(prop)) {
    g.setLight(Math.min(Math.max(v, 0), 1));
    return true;
  }
  // (the systems': a momentary lever pushed turns its relay over, and springs back — the state's frame)
  const key = prop.slice(S.length);
  const relay = prop.startsWith(S) ? MOMENTARY[key] : undefined;
  if (relay) {
    // (their relays take their electricity from the control buses)
    if (!controlled(g.systems.state(), g.systems.power()) && !/cont-bus/.test(relay)) {
      g.say(t("No control bus: its relay does not move (panel R1)"));
      return true;
    }
    g.systems.set(relay, at(g.systems.state(), relay) ? 0 : 1);
    return true;
  }
  const sw = switchOf(prop);
  if (sw) {
    g.systems.set(sw, v);
    return true;
  }
  if (prop === LEVER || prop === BY_HAND) {
    // (the lever moved takes it, as its takeover button does)
    g.levers.take(prop === LEVER ? v : v ? g.levers.at() : null);
    return true;
  }
  if (prop === FLAP) {
    g.levers.setFlap(Math.sign(v) as -1 | 0 | 1);
    return true;
  }
  if (prop === SENSE) {
    g.levers.setSense(Math.sign(v) as -1 | 0 | 1);
    return true;
  }
  const wheel = WHEEL.exec(prop);
  if (wheel) {
    const id = `navigation/mls-channel-set-pos${wheel[1]}`;
    g.systems.set(id, (at(g.systems.state(), id) + (wheel[2] === "up" ? 1 : 9)) % 10);
    return true;
  }
  if (HUD_MODE.test(prop)) return true;
  if (SHOWN.test(prop) || DECK_LIGHT.test(prop) || HATCH.test(prop)) return true;
  for (const m of [0, 1] as const)
    if (prop === sourceProp(m)) {
      g.tv.select(m, CCTV[v] ?? "auto");
      return true;
    }
  if (SELECTOR.test(prop) || OURS.test(prop) || ARM_WINDOWS.test(prop)) return true;
  const timer = TIMER.exec(prop);
  if (timer) {
    const T = g.pages.timer;
    if (timer[1]) T.turn(({ mode: "mode", cntrl: "control", set: "timer" } as const)[timer[1] as "mode"], v, g.clock());
    // (a lever: it springs back — the sync's)
    else if (v) T.wheel(Number(timer[2]) - 1, timer[3] === "up");
    return true;
  }
  const rms = rmsOf(prop);
  if (rms) {
    g.arm.set(rms, v);
    return true;
  }
  // (a computer display's « MAJ FUNC »: its guidance's pages, or the systems')
  const idp = FUNCTION.exec(prop);
  if (idp) {
    g.pages.dps[Number(idp[1] ?? 0)]!.page = v === 2 ? "sm" : "main";
    return true;
  }
  const mount = SIGHT_SWITCH.exec(prop)?.[1] as SightMount | undefined;
  if (mount) {
    g.sight.state().set(mount, v > 0);
    return true;
  }
  const valve = VALVE_OF.get(prop);
  if (valve) {
    g.prop.setValve(valve, v > 0);
    return true;
  }
  for (const side of SIDES)
    if (prop === ARM[side]) {
      if (v > 0 !== g.prop.arm(side)) g.prop.setArm(side, v > 0);
      return true;
    }
  if (prop === ENTRY_MODE) {
    // (AUTO, LO GAIN — the game's gains are one —, NO Y JET)
    if ((v === 2) !== g.prop.noYaw()) g.prop.setNoYaw(v === 2);
    return true;
  }
  if (prop === `${GAUGES}pressure-selector-switch` || prop === `${GAUGES}tank-selector-switch` || prop === ABORT_SWITCH) return true;
  return DISPLAY_POWER.test(prop);
}

/** The systems on the deck: their switches, their talkbacks, the caution and warning lights, the gauges by their selectors. */
function systemsSync(g: ShuttleDeckGame, P: Props) {
  const X = g.systems.state(),
    W = g.systems.power();
  for (const [prop, k] of SWITCH_OF) P[prop] = at(X, k);
  for (const prop in ELSEWHERE) P[prop] = at(X, ELSEWHERE[prop]!);
  for (const prop of MOMENT_OF) P[prop] = 0.5;
  const dark = W.main.every((v) => v < 20);
  P[`${S}electrical/total-available-power-kW`] = dark ? 0 : 21;
  for (const i of [0, 1, 2]) {
    P[nth("electrical/bus", i, "voltage")] = W.main[i]!;
    P[nth("electrical/fc", i, "fc-ready-for-load")] = X.cells[i]!.on ? 1 : 0;
    P[nth("apu/apu", i, "apu-ready-to-start")] = apuReady(X, i) ? 1 : 0;
    P[`${S}fire-suppression/avbay-${i + 1}-discharge`] = X.bays[i]!.halon ? 1 : 0;
  }
  P[`${S}apu/number-systems-pressurized`] = X.hyd.filter((h) => h.psi > HYD.ok).length;
  // ---- the computers: their talkbacks (panel O6), the status matrix (O1), the backup's light (F2, F4) — steady, it flies; blinking, it
  // runs without the primaries' programme to follow
  const D5 = X.dps,
    dps = dpsWorld(X, W);
  const M = statusMatrix(D5, dps);
  for (const g of [1, 2, 3, 4, 5]) {
    P[`${S}dps/gpc${g}-mode-talkback`] = works(D5, dps, g) ? 1 : 0;
    P[`${S}dps/gpc${g}-bus-talkback`] = outputs(D5, dps, g) ? 1 : 0;
    for (const j of [1, 2, 3, 4, 5]) P[`${S}dps/cam/cam-${g}-${j}`] = M[g - 1]![j - 1] ? 1 : 0;
  }
  const alone = works(D5, dps, BACKUP) && X.phase === "orbit" && g.clock() % 1 < 0.5;
  P[`${S}dps/bfs/bfc-light-status`] = !dark && (D5.engaged || alone) ? 1 : 0;
  P[DISENGAGE] = 0;
  // ---- the lights: in « ACK » only while the alarm waits for its button
  const rings = alarm(X);
  const shown = !dark && (at(X, "cws/cw-mode") !== -1 || rings);
  for (const k of LIGHTS_CW) P[`${S}cws/${k}`] = shown && X.lit.includes(k) ? 1 : 0;
  for (const k of ["cdr", "plt", "aft"]) P[`${S}cws/master-alarm-${k}-on`] = rings && !dark ? 1 : 0;
  const smoke = dark ? [] : smokeLights(X);
  for (const k of SMOKE) P[`${S}fire-suppression/${k}`] = smoke.includes(k) ? 1 : 0;
  // ---- the belly's, the star trackers', the antenna's talkbacks, the bay's
  const D = X.doors;
  for (const [k, v] of [
    ["et-door-left-pos", D.left],
    ["et-door-right-pos", D.right],
    ["et-door-left-latch-pos", D.leftLatch],
    ["et-door-right-latch-pos", D.rightLatch],
    ["et-door-cl-latch-pos", D.centre],
    ["star-tracker-door-y-pos", D.y],
    ["star-tracker-door-z-pos", D.z],
    ["ku-antenna-pos", D.ku],
    ["pb-door-indicator", g.systems.bayAt()],
  ] as const)
    P[`${S}mechanical/${k}`] = v;
  // ---- the gauges (F9 the electricity, O1 the cabin, O2 the cryogenics), each by its selector
  const sel = (k: string) => Number(P[`${S}${k}`] ?? 0);
  const dc = sel("electrical/gauges/dc-selector-knob");
  const volts = dc < 3 ? W.ess[dc] : dc < 6 ? W.main[dc - 3] : W.volts[dc - 6];
  P[`${S}electrical/gauges/dc-volts-needle-deg`] = Math.max((volts ?? 0) - 20, 0) * -9.8522;
  P[`${S}electrical/gauges/dc-amps-displayed`] = dc >= 6 ? (W.amps[dc - 6] ?? 0) : 0;
  P[`${S}electrical/gauges/ac-volts-needle-deg`] =
    Math.max((W.ac[Math.floor(sel("electrical/gauges/ac-selector-knob") / 3)] ?? 0) - 90, 0) * -5.926;
  P[`${S}electrical/gauges/fc-stack-T-display-K`] = kelvin(X.cells[sel("electrical/gauges/fc-stack-selector-switch")]?.stack ?? 70);
  const C = X.cabin;
  P[`${S}eclss/cabin/air-pressure-psi`] = C.o2 + C.n2;
  P[`${S}eclss/cabin/ppo2-psi`] = C.o2;
  // (its scale's four marks: 0.1 psi a minute each)
  P[`${S}eclss/cabin/air-pressure-change-psi_s`] = Math.min(Math.max(C.rate * 10, -4), 4);
  const air = sel("eclss/gauges/air-temp-switch");
  P[`${S}eclss/gauges/air-temp-display-K`] = kelvin(air > 2 ? C.temp : X.bays[air]!.temp);
  const loop = sel("eclss/gauges/freon-loop-switch") ? 1 : 0;
  P[`${S}eclss/gauges/evap-out-T-display-K`] = kelvin(X.freon[loop]!.out);
  P[`${S}eclss/gauges/freon-flow-display`] = freonFlow(X, W, loop);
  P[`${S}eclss/gauges/h2o-press-out-display`] = waterFlow(X, W, sel("eclss/gauges/h2o-loop-switch") ? 1 : 0) ? 62 : 22;
  const flow = sel("eclss/gauges/flow-meter-switch");
  P[`${S}eclss/gauges/gas-flow-display`] = flow % 2 ? C.inN2 : C.inO2;
  const tank = Math.min(Math.max(Math.round(sel("eclss/gauges/cryo-tank-switch")), 0), CRYO.sets - 1);
  P[`${S}eclss/gauges/cryo-o2-press-display`] = cryoPress(X, "o2", tank) / 100;
  P[`${S}eclss/gauges/cryo-h2-press-display`] = cryoPress(X, "h2", tank) / 10;
  P[`${S}eclss/gauges/cryo-o2-qty-display`] = (10 * X.o2[tank]!) / CRYO.o2;
  P[`${S}eclss/gauges/cryo-h2-qty-display`] = (10 * X.h2[tank]!) / CRYO.h2;
  P[`${S}eclss/gauges/cryo-o2-htr-assy-display`] = -1.8;
  // ---- the main engines' status lights (F7): data, their run
  for (const e of ["engine", "engine[1]", "engine[2]"]) {
    P[`${S}mps/${e}/data-path`] = 1;
    P[`${S}mps/${e}/engine-operational`] = Number(P[`${S}mps/${e}/run-cmd`] ?? 1);
    P[`${S}mps/${e}/engine-running-redline`] = g.systems.burning() ? 1 : 0;
    // (the deck's engines: left, right, centre)
    P[`${S}mps/${e}/lockup`] = g.systems.locked(e === "engine" ? 1 : e === "engine[1]" ? 2 : 0) ? 1 : 0;
  }
}

/** The arm on its panel: its switches where the state has them, its talkbacks. */
function armSync(g: ShuttleDeckGame, P: Props) {
  const A = g.arm.state();
  const set = (k: string, v: number) => void (P[`${RMS}${k}`] = v);
  const was = Number(P[`${RMS}rms-power-switch`] ?? 0);
  set("rms-power-switch", A.power ? was || 1 : 0);
  set("mpm-deploy-switch", A.outWant);
  set("mpm-release-switch", 1 - A.cradleWant);
  set("rms-brake-switch", A.brakes ? 1 : 0);
  set("shoulder-brace-pos", A.brace ? 1 : 0);
  set("mpm-deploy-pos", A.out);
  set("mpm-latch-pos", 1 - A.cradle);
  set("ready-to-latch", A.q.every((x) => Math.abs(x) < 0.01) ? 1 : 0);
  set("soft-stop", A.stop ? 1 : 0);
  set("payload-ready-to-latch", A.load === "berth" || A.latch === 1 ? 1 : 0);
  for (const k of [1, 2, 3, 4, 5]) {
    set(`retention-release-${k}-switch`, 1 - A.latchWant);
    set(`retention-latch-${k}-pos`, 1 - A.latch);
  }
}

/** The event timer on panel C2: its thumbwheels' figures, its levers sprung back, its switches where the launch has put it. */
function timerSync(g: ShuttleDeckGame, P: Props) {
  const T = g.pages.timer;
  T.wheels.forEach((n, k) => {
    P[`${S}timer/timer-set-pos${k + 1}`] = n;
    P[`${S}timer/timer${k + 1}-up`] = P[`${S}timer/timer${k + 1}-dn`] = 0;
  });
  // (SET and RESET spring back to their middle)
  P[`${S}timer/event-tmr-set`] = 1;
  if (T.byHand) return;
  P[`${S}timer/event-tmr-mode`] = T.mode === "down" ? 1 : 2;
  P[`${S}timer/event-tmr-cntrl`] = T.running ? 2 : 1;
}

/** The levers, the flap, the separations' buttons, the thumbwheels' springs, the head-up displays' declutter. */
function leversSync(g: ShuttleDeckGame, P: Props) {
  const L = g.levers,
    X = g.systems.state();
  P[LEVER] = Math.round(L.at() * 10) / 10;
  P[BY_HAND] = L.byHand() ? 1 : 0;
  P[`${S}ap/automatic-sb-control`] = L.byHand() ? 0 : 1;
  const f = L.flap();
  P[FLAP] = f ?? 0;
  P["controls/shuttle/button_bf_mode"] = f === null ? 0 : 1;
  P[SENSE] = L.sense();
  P["controls/shuttle/srb-separation"] = P["controls/shuttle/et-separation"] = 0;
  for (const k of [1, 2, 3]) P[`${S}navigation/channel${k}-up`] = P[`${S}navigation/channel${k}-dn`] = 0;
  // (its battery of probes: under way, the displays' own reading — du/data.ts)
  P[`${S}navigation/air-data-left-pos`] = X.nav.probes[0];
  P[`${S}navigation/air-data-right-pos`] = X.nav.probes[1];
  // (« DCLT » springs back to NORM, one level more each time, then all of it again)
  for (const k of ["cdr", "plt"]) {
    const p = `${S}hud/mode-switch-${k}`,
      n = `kerr/hud-declutter-${k}`;
    if (Number(P[p] ?? 1) !== 0) continue;
    P[p] = 1;
    P[n] = (Number(P[n] ?? 0) + 1) % 4;
  }
}

/** The game's state on the deck's switches and lamps: once a frame. */
/** The optical sight on the deck: on its mount, its switches, its light (ship.ts reads how bright), its filter. */
function sightSync(X: Sight, P: Props) {
  for (const at of ["fwd", "aft"] as const) P[`${S}electrical/hud/coas-pwr-${at}-switch`] = X.on && X.mount === at ? 1 : 0;
  P["sim/config/shuttle/show-coas-for"] = X.mount === "fwd" ? 1 : 0;
  P["sim/config/shuttle/show-coas-aft"] = X.mount === "aft" ? 1 : 0;
  // (FlightGear's knob: 2 out, 1 full)
  P[`${S}light/hud-dim-coas-out`] = 2 - X.bright;
  const [f, a] = X.lit(Number(P[`${S}electrical/total-available-power-kW`] ?? 0) > 0);
  P["kerr/coas-fwd"] = f;
  P["kerr/coas-aft"] = a;
  P["kerr/coas-filter"] = X.filter ? 1 : 0;
}

export function shuttleDeckSync(g: ShuttleDeckGame, P: Props) {
  const down = g.gearDown();
  const out = g.chuteOut();
  // (up again, the chute gone — a new flight, from a runway to an orbit —: no longer armed)
  if (down) P[`${S}landing/gear-armed`] = 1;
  else if (Number(P[`${S}landing/gear-down-command`] ?? 0)) P[`${S}landing/gear-armed`] = 0;
  if (out) P[`${S}landing/chute-armed`] = 1;
  else if (P["kerr/chute-out"]) P[`${S}landing/chute-armed`] = 0;
  P["kerr/chute-out"] = out ? 1 : 0;
  P[`${S}landing/gear-down-command`] = down ? 1 : 0;
  P[BAY] = g.bay() ? 1 : Number(P[BAY] ?? 0) > 0 ? 0 : (P[BAY] ?? 0);
  P[`${S}ap/automatic-pitch-control`] = P[`${S}ap/automatic-roll-control`] = g.auto() ? 1 : 0;
  P[`${S}ap/css-pitch-control`] = P[`${S}ap/css-roll-control`] = g.auto() ? 0 : 1;

  P[`${S}light/console-eff-norm-panel-left`] = Math.round(g.light() * 10) / 10;
  // (an abort begun elsewhere — the card, TARS, the guidance: its place on the knob)
  const mode0 = g.climb.mode();
  if (mode0 && mode0 !== "contingency" && !Number(P[ABORT_LIT] ?? 0)) P[ABORT_SWITCH] = ABORT_AT[mode0 === "aoa" ? "ato" : mode0];
  P[ABORT_LIT] = mode0 ? 2 : 0;
  RUN.forEach((p, k) => void (P[p] = g.climb.lost().includes(k) ? 0 : 1));
  systemsSync(g, P);
  sightSync(g.sight.state(), P);
  armSync(g, P);
  timerSync(g, P);
  leversSync(g, P);
  for (const m of [0, 1] as const) P[sourceProp(m)] = CCTV.indexOf(g.tv.source(m));
  g.pages.give ??= (gpc, crt) => g.systems.give(gpc, crt);
  g.pages.item ??= (n, page, v) => shuttleItem(g, Number(P[`${S}dps/major-mode`] ?? 0), n, page, v);
  // ---- the propulsion: its valves and their talkbacks, its engines' arming (ARM, or ARM/PRESS as the crew left it), its autopilot's lamps
  const G = g.prop;
  for (const [prop, id] of VALVE_OF) P[prop] = G.valve(id) ? 1 : 0;
  for (const side of SIDES) P[ARM[side]] = G.arm(side) ? Number(P[ARM[side]] ?? 0) || 2 : 0;
  if (G.noYaw()) P[ENTRY_MODE] = 2;
  else if (Number(P[ENTRY_MODE] ?? 0) === 2) P[ENTRY_MODE] = 0;
  const mm = Number(P[`${S}dps/major-mode`] ?? 0);
  const orbit = mm >= 200 && mm < 304;
  const A = G.dap(),
    mode = G.mode();
  const lamp = (k: string, on: boolean) => void (P[`${S}ap/orbital-dap-${k}`] = orbit && on ? 1 : 0);
  for (const [k, m] of [
    ["auto", "auto"],
    ["inertial", "inrtl"],
    ["lvlh", "lvlh"],
    ["free", "free"],
  ] as const)
    lamp(k, mode === m);
  const b = (k: string, on: boolean) => lamp(`buttons/${k}`, on);
  b("dap-a-select", A.set === "A");
  b("dap-b-select", A.set === "B");
  b("pri-select", A.jets === "pri");
  b("alt-select", A.jets === "alt");
  b("vrn-select", A.jets === "vern");
  b("zlow-select", A.z === "low");
  b("zhigh-select", A.z === "high");
  (["p", "y", "r"] as const).forEach((k, i) => {
    b(`rot-${k}-disc`, A.rot[i] === "disc");
    b(`rot-${k}-pulse`, A.rot[i] === "pulse");
  });
  (["x", "y", "z"] as const).forEach((k, i) => {
    b(`trans-${k}-norm`, A.trans[i] === "norm");
    b(`trans-${k}-pulse`, A.trans[i] === "pulse");
  });
  // (the « RCS COMMAND » lights, panels F6 and F8, as FlightGear's conditions read them: the jets each turn fires)
  const [up, right, left] = G.turns();
  for (const [k, on] of [
    ["nose-down-raw-pitch", up > 0],
    ["nose-up-raw-pitch", up < 0],
    ["nose-left-raw-yaw", right > 0],
    ["nose-left--raw-yaw", right > 0],
    ["pod2-up-raw-yaw", right > 0],
    ["nose-right-raw-yaw", right < 0],
    ["pod2-down-raw-yaw", right < 0],
    ["nose-right-raw-roll", left > 0],
    ["nose-left-raw-roll", left < 0],
  ] as const)
    P[`${S}rcs/${k}`] = on ? 1 : 0;
  // (panel O3's needles [psi]: the thrusters' helium a tenth, their propellant, the orbital engines' — none forward)
  const sel = Number(P[`${GAUGES}pressure-selector-switch`] ?? 0);
  for (const [k, rcs, oms] of [
    ["fwd", "rcsF", null],
    ["left", "rcsL", "omsL"],
    ["right", "rcsR", "omsR"],
  ] as const) {
    const q = sel === 2 ? (oms ? G.gauge(oms) : null) : G.gauge(rcs);
    P[`${GAUGES}display-press-${k}-oxid`] = P[`${GAUGES}display-press-${k}-fuel`] = q ? (sel === 0 ? q.he / 10 : q.psi) : 0;
    // (the caution lights: a tenth left, or no pressure)
    const low = (id: TankId) => {
      const x = G.gauge(id);
      return x.share < 0.1 || x.psi < 200 ? 1 : 0;
    };
    P[`${S}cws/${k}-rcs`] = low(rcs);
    if (oms) P[`${S}cws/${k}-oms`] = low(oms);
  }
}

/** whether the game does something of a control */
export function shuttleWired(c: DeckControl): boolean {
  return (
    c.objects.some((o) => edgeOf(o) || keyOf(o) || pushed(o)) ||
    c.actions.some((a) =>
      a.bindings.some(
        (b) =>
          (b.property &&
            (b.property === BAY ||
              b.property === ENTRY_MODE ||
              b.property === ABORT_SWITCH ||
              b.property === `${GAUGES}pressure-selector-switch` ||
              b.property === `${GAUGES}tank-selector-switch` ||
              b.property === ARM.left ||
              b.property === ARM.right ||
              VALVE_OF.has(b.property) ||
              rmsOf(b.property) !== null ||
              switchOf(b.property) !== null ||
              (b.property.startsWith(S) && b.property.slice(S.length) in MOMENTARY) ||
              [LEVER, BY_HAND, FLAP, SENSE].includes(b.property) ||
              WHEEL.test(b.property) ||
              HUD_MODE.test(b.property) ||
              SHOWN.test(b.property) ||
              DECK_LIGHT.test(b.property) ||
              HATCH.test(b.property) ||
              SELECTOR.test(b.property) ||
              TIMER.test(b.property) ||
              OURS.test(b.property) ||
              ARM_WINDOWS.test(b.property) ||
              FUNCTION.test(b.property) ||
              LIGHTS.test(b.property) ||
              DISPLAY_POWER.test(b.property))) ||
          CALLS[/SpaceShuttle\.([\w.]+)/.exec(b.script ?? "")?.[1] ?? ""] !== undefined,
      ),
    )
  );
}

/** a control's name in English, without its format */
export const shuttleName = (c: DeckControl) => (c.label ?? c.objects[0] ?? "").replace(/\s*:?\s*%.*$/, "");

/** What the tooltip says: the control's name, where it stands (its place as engraved on the panel), and that its system is not
 *  simulated when it is not. */
export function shuttleTip(c: DeckControl, P: Props): { name: string; state: string; key: string | null } {
  const o = c.objects[0] ?? "";
  const e = edgeOf(o);
  const k = keyOf(o);
  if (e) return { name: tf("Display {0}: key {1}", e.name, e.key), state: t("Turns its page"), key: null };
  if (k) return { name: k.key.length === 1 ? tf("Key {0}", k.key) : k.key, state: t("Computers' keyboard"), key: null };
  const en = shuttleName(c);
  const name = lang === "fr" ? (frDeck[en] ?? en) : en;
  const prop = c.actions[0]?.bindings.find((b) => b.property)?.property ?? "";
  // (a momentary lever: where its relay stands, not the lever sprung back to its middle)
  const v = Number(P[(prop.startsWith(S) && prop.slice(S.length) in MOMENTARY && c.labelProp) || prop] ?? 0);
  const at = c.states?.[String(Math.round(v * 1000) / 1000)];
  const place = at ?? (c.type === "knob" ? String(Math.round(v * 100) / 100) : "");
  if (HATCH.test(prop)) return { name, state: t("Click: open or shut"), key: null };
  const key = /gear_down/i.test(o) || /gear_down/.test(c.actions[0]?.bindings.map((b) => b.script ?? "").join() ?? "") ? "G" : null;
  const none = KIT.test(prop) ? t("Not fitted: no extra tanks in the bay") : t("Its system is not simulated yet");
  return { name, state: [place, shuttleWired(c) ? "" : none].filter(Boolean).join(" · "), key };
}
