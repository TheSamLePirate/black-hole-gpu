// Each craft's on-board computer (docs/PLAN-LINUX-OBC.md, lot OBC-23): the telemetry block that is its own, the orders its programs may give,
// its programs, the screen of its cockpit that shows them. One line a craft, and TypeScript asks for it: a new craft (vessels.ts VesselId)
// does not compile without its computer; tests/obc-craft.test.ts checks what each line promises. Pure.
//
// An order is one of the game's own actions — a tool of TARS's (src/ai/game-tools.ts), its arguments written here, so checked like any other
// asking — never a path of its own. What it may carry is one bounded number; nothing else from the guest reaches the tool.
import type { VesselId } from "../vessels";
import type { ObcTelemetry, ObcTheme } from "./types";

/** the telemetry's blocks of one kind of craft (types.ts ObcTelemetry): null for the others */
export const CRAFT_BLOCKS = ["space", "shuttle", "jet", "airliner", "helicopter", "drone"] as const;
export type CraftBlock = (typeof CRAFT_BLOCKS)[number];

export interface ObcOrder {
  /** what it does, for the guest's menus (English: the computer's own language, as its programs) */
  says: string;
  tool: string;
  args: Record<string, string | number | boolean>;
  /** the argument its number goes to, its bounds; none: it takes none */
  value?: { arg: string; min: number; max: number; unit: string };
}

export interface ObcCraft {
  name: string;
  kind: ObcTelemetry["vessel_kind"];
  block: CraftBlock;
  /** its programs (scripts-catalog.ts ids): its state in a line, its console, its picture on /dev/fb0 */
  cli: string;
  tui: string;
  fb: string;
  /** the screen of its cockpit that shows the computer — its terminal's size there, to be read from the seat —, or why it has none */
  screen: { at: string; term?: readonly [cols: number, rows: number] } | { none: string };
  theme: ObcTheme;
  /** the stick and the throttle taken from the guest (protocol.ts); no: why it refuses them */
  stick: true | string;
  orders: Record<string, ObcOrder>;
}

const o = (says: string, tool: string, args: ObcOrder["args"], value?: ObcOrder["value"]): ObcOrder => ({
  says,
  tool,
  args,
  ...(value ? { value } : {}),
});

/** a spacecraft's: its autopilots, its holds */
const SPACE: Record<string, ObcOrder> = {
  hover: o("Hold this place", "autopilot", { mode: "hover" }),
  circularize: o("Round the orbit", "autopilot", { mode: "circularize" }),
  node: o("Fly the planned burn", "autopilot", { mode: "node" }),
  approach: o("Close on the target", "autopilot", { mode: "approach" }),
  land: o("Land below", "autopilot", { mode: "land" }),
  takeoff: o("Take off to orbit", "autopilot", { mode: "takeoff" }),
  entry: o("Come back down", "autopilot", { mode: "entry" }),
  dock: o("Dock", "autopilot", { mode: "dock" }),
  prograde: o("Nose along the way", "hold", { direction: "prograde" }),
  retrograde: o("Nose against the way", "hold", { direction: "retrograde" }),
  ap_off: o("Autopilot off", "autopilot", { mode: "none" }),
};
const without = (all: Record<string, ObcOrder>, ...drop: string[]) =>
  Object.fromEntries(Object.entries(all).filter(([k]) => !drop.includes(k)));

const SHUTTLE: Record<string, ObcOrder> = {
  count: o("Start the count", "launch_pad", { action: "start" }, { arg: "from", min: 31, max: 540, unit: "s" }),
  count_station: o("The count, on the station's window", "launch_pad", { action: "station" }),
  count_hold: o("Hold the count", "launch_pad", { action: "hold" }),
  count_resume: o("Resume the count", "launch_pad", { action: "resume" }),
  recycle: o("Recycle the count", "launch_pad", { action: "recycle" }),
  abort_rtls: o("Abort: back to the launch site", "launch_pad", { action: "abort-rtls" }),
  abort_tal: o("Abort: across the ocean", "launch_pad", { action: "abort-tal" }),
  auto_orbit: o("Whole flight: to orbit", "shuttle_by_itself", { plan: "orbit" }),
  auto_iss: o("Whole flight: to the station", "shuttle_by_itself", { plan: "iss" }),
  auto_home: o("Whole flight: home", "shuttle_by_itself", { plan: "home" }),
  auto_stop: o("Whole flight: let go", "shuttle_by_itself", { plan: "stop" }),
  entry: o("Entry autopilot", "autopilot", { mode: "entry" }),
  ap_off: o("Autopilot off", "autopilot", { mode: "none" }),
  bay_open: o("Payload bay doors open", "controls", { payloadBay: true }),
  bay_close: o("Payload bay doors closed", "controls", { payloadBay: false }),
  dap_auto: o("Orbital autopilot: AUTO", "controls", { orbitalDap: "auto" }),
  dap_inertial: o("Orbital autopilot: INRTL", "controls", { orbitalDap: "inrtl" }),
  dap_lvlh: o("Orbital autopilot: LVLH", "controls", { orbitalDap: "lvlh" }),
  dap_free: o("Orbital autopilot: FREE", "controls", { orbitalDap: "free" }),
  speedbrake: o(
    "Speed brake and throttle lever (-1: the computers')",
    "controls",
    {},
    { arg: "speedBrakeThrottle", min: -1, max: 1, unit: "" },
  ),
  gear_down: o("Gear down", "controls", { gear: true }),
  chute: o("Drag chute", "controls", { dragChute: true }),
};

/** an aircraft's autopilot: its selectors, the two aircraft's alike */
const AIRPLANE: Record<string, ObcOrder> = {
  ap_on: o("Autopilot on", "jet_autopilot", { ap: true }),
  ap_off: o("Autopilot off", "jet_autopilot", { ap: false }),
  athr_on: o("Autothrottle on", "jet_autopilot", { athr: true }),
  athr_off: o("Autothrottle off", "jet_autopilot", { athr: false }),
  alt: o("Altitude selected", "jet_autopilot", {}, { arg: "alt", min: 0, max: 15_000, unit: "m" }),
  hdg: o("Heading selected", "jet_autopilot", {}, { arg: "hdgDeg", min: 0, max: 360, unit: "deg" }),
  spd: o("Speed selected", "jet_autopilot", {}, { arg: "spd", min: 60, max: 600, unit: "m/s" }),
  lnav: o("Follow the flight plan", "jet_autopilot", { lnav: true }),
  ils: o("Approach: engage", "approach", { action: "ils" }),
  ils_off: o("Approach: let go", "approach", { action: "off" }),
  go_around: o("Go around", "approach", { action: "goaround" }),
  gear_down: o("Gear down", "controls", { gear: true }),
  gear_up: o("Gear up", "controls", { gear: false }),
};
const F35: Record<string, ObcOrder> = {
  ...AIRPLANE,
  orbit: o("Circle here", "jet_mode", { action: "orbit" }),
  tf: o("Follow the terrain", "jet_mode", { action: "tf" }, { arg: "aglM", min: 60, max: 1000, unit: "m" }),
  mode_off: o("Modes off", "jet_mode", { action: "off" }),
  radar_rws: o("Radar: search", "weapons", { action: "radar", mode: "RWS" }),
  radar_tws: o("Radar: track while scan", "weapons", { action: "radar", mode: "TWS" }),
  radar_stt: o("Radar: single target", "weapons", { action: "radar", mode: "STT" }),
  lock: o("Lock the next track", "weapons", { action: "lock" }),
  aim120: o("Select AIM-120", "weapons", { action: "select", weapon: "aim120" }),
  aim9x: o("Select AIM-9X", "weapons", { action: "select", weapon: "aim9x" }),
  jdam: o("Select JDAM", "weapons", { action: "select", weapon: "jdam" }),
  jsm: o("Select JSM", "weapons", { action: "select", weapon: "jsm" }),
  countermeasures: o("Flares and chaff", "weapons", { action: "countermeasures" }),
};

const heli = (says: string, action: string, more: ObcOrder["args"] = {}, value?: ObcOrder["value"]) =>
  o(says, "helicopter", { action, ...more }, value);
const EC130: Record<string, ObcOrder> = {
  takeoff: heli("Take off to a hover", "takeoff"),
  land: heli("Land here", "land"),
  plan: heli("Fly the flight plan", "plan"),
  home: heli("Back where it took off", "home"),
  field: heli("To the nearest airfield", "field"),
  recover: heli("Steady: level, to a hover", "recover"),
  tour: heli("Circle this place", "tour"),
  mode_gtc: heli("Hands-on hover (GTC)", "mode", { mode: "gtc" }),
  mode_att: heli("Attitude hold (ATT)", "mode", { mode: "att" }),
  mode_sas: heli("Damping only (SAS)", "mode", { mode: "sas" }),
  ap_off: heli("Autopilot off", "ap", { release: true }),
  hdg: heli("Hold a heading", "ap", {}, { arg: "hdg", min: 0, max: 360, unit: "deg" }),
  ias: heli("Hold an airspeed", "ap", {}, { arg: "ias", min: 0, max: 80, unit: "m/s" }),
  alt: heli("Hold an altitude over the sea", "ap", {}, { arg: "alt", min: 0, max: 6000, unit: "m" }),
  crht: heli("Hold a height over the ground", "ap", {}, { arg: "crht", min: 5, max: 600, unit: "m" }),
  searchlight: heli("Searchlight on", "search", { on: true }),
  searchlight_off: heli("Searchlight off", "search", { on: false }),
  hook_crate: heli("Take a crate on the hook", "hook", { load: "crate" }),
  hook_bucket: heli("Take the water bucket", "hook", { load: "bucket" }),
  drop: heli("Let the load go", "drop"),
};
const H145: Record<string, ObcOrder> = {
  ...EC130,
  doors_open: heli("Sliding doors open", "doors", { on: true }),
  doors_close: heli("Sliding doors closed", "doors", { on: false }),
  hoist_out: heli("Hoist down", "hoist", { order: "out" }),
  hoist_in: heli("Hoist up", "hoist", { order: "in" }),
  hoist_stop: heli("Hoist stopped", "hoist", { order: "stop" }),
};

const fly = (says: string, action: string, more: ObcOrder["args"] = {}, value?: ObcOrder["value"]) =>
  o(says, "drone", { action, ...more }, value);
const DRONE: Record<string, ObcOrder> = {
  arm: fly("Arm", "arm", { on: true }),
  disarm: fly("Disarm", "disarm"),
  angle: fly("Angle mode", "mode", { mode: "angle" }),
  horizon: fly("Horizon mode", "mode", { mode: "horizon" }),
  acro: fly("Acro mode", "mode", { mode: "acro" }),
  althold: fly("Altitude hold on", "althold", { on: true }),
  althold_off: fly("Altitude hold off", "althold", { on: false }),
  turtle: fly("Turtle on", "turtle", { on: true }),
  turtle_off: fly("Turtle off", "turtle", { on: false }),
  gimbal: fly("Gimbal tilt (photo drone)", "gimbal", {}, { arg: "deg", min: -90, max: 60, unit: "deg" }),
  slow: fly("Slow (photo drone)", "mode", { mode: "slow" }),
  normal: fly("Normal (photo drone)", "mode", { mode: "normal" }),
  sport: fly("Sport (photo drone)", "mode", { mode: "sport" }),
  relaunch: fly("Set down again, a fresh pack", "relaunch"),
};

const CABIN = { at: "any of the cabin's displays, page OBC" } as const;

export const OBC_CRAFT: Record<VesselId, ObcCraft> = {
  ranger: {
    ...{ name: "Ranger", kind: "spacecraft", block: "space", theme: "interstellar", stick: true, screen: CABIN },
    ...{ cli: "craft", tui: "mission-tui", fb: "radar-fb", orders: SPACE },
  },
  lander: {
    ...{ name: "Lander", kind: "spacecraft", block: "space", theme: "interstellar", stick: true, screen: CABIN },
    ...{ cli: "craft", tui: "mission-tui", fb: "radar-fb", orders: SPACE },
  },
  // (the Endurance never lands)
  endurance: {
    ...{ name: "Endurance", kind: "spacecraft", block: "space", theme: "interstellar", stick: true, screen: CABIN },
    ...{ cli: "craft", tui: "mission-tui", fb: "radar-fb", orders: without(SPACE, "land", "takeoff", "entry") },
  },
  shuttle: {
    ...{ name: "Space Shuttle", kind: "spacecraft", block: "shuttle", theme: "interstellar", stick: true },
    ...{ screen: { at: "any of its eleven displays: edge key 1 to the main menu, then OBC", term: [84, 36] as const } },
    ...{ cli: "craft", tui: "craft-tui", fb: "craft-fb", orders: SHUTTLE },
  },
  f35: {
    ...{
      name: "F-35B/C",
      kind: "aircraft",
      block: "jet",
      theme: "f35",
      stick: true,
      screen: { at: "any portal of the panoramic display, page OBC" },
    },
    ...{ cli: "craft", tui: "f35-tui", fb: "f35-fb", orders: F35 },
  },
  a320: {
    ...{
      name: "A320",
      kind: "aircraft",
      block: "airliner",
      theme: "a320",
      stick: true,
      screen: { at: "the lower ECAM, the MCDU's OBC LINK, the tablet" },
    },
    ...{ cli: "craft", tui: "a320-tui", fb: "a320-fb", orders: AIRPLANE },
  },
  h145: {
    ...{ name: "H145", kind: "helicopter", block: "helicopter", theme: "a320" },
    screen: { at: "any of its three tall displays, key OBC", term: [60, 38] },
    stick: "a helicopter is not flown by the computer's stick: give it an order (hdg, ias, alt, crht, takeoff, land…)",
    ...{ cli: "craft", tui: "craft-tui", fb: "craft-fb", orders: H145 },
  },
  ec130: {
    ...{ name: "EC130", kind: "helicopter", block: "helicopter", theme: "a320" },
    screen: { at: "its navigator, page OBC", term: [60, 23] },
    stick: "a helicopter is not flown by the computer's stick: give it an order (hdg, ias, alt, crht, takeoff, land…)",
    ...{ cli: "craft", tui: "craft-tui", fb: "craft-fb", orders: EC130 },
  },
  drone: {
    ...{ name: "Drone", kind: "drone", block: "drone", theme: "amber" },
    screen: {
      none: "a drone has no cockpit: its pilot is on the ground, the computer his ground station (the console, the crew's screen)",
    },
    // (PLAN-DRONE-SIM-AAA DS-S9: the pilot flies it)
    stick: "a drone's sticks are its pilot's: give it an order (arm, angle, althold…)",
    ...{ cli: "craft", tui: "craft-tui", fb: "craft-fb", orders: DRONE },
  },
};

export const craftOf = (vessel: string): ObcCraft | null => (Object.hasOwn(OBC_CRAFT, vessel) ? OBC_CRAFT[vessel as VesselId] : null);

/** What the guest reads of the flown craft (`/obc/craft.json`): its name, its programs, its orders. */
export function craftSheet(vessel: string) {
  const C = craftOf(vessel);
  if (!C) return { vessel, name: vessel, block: null, stick: false, programs: null, orders: [] };
  return {
    ...{ vessel, name: C.name, block: C.block, stick: C.stick === true },
    programs: { tui: C.tui, fb: C.fb },
    orders: Object.entries(C.orders).map(([id, x]) => ({
      ...{ id, says: x.says },
      ...(x.value ? { value: { min: x.value.min, max: x.value.max, unit: x.value.unit } } : {}),
    })),
  };
}

/** An order as its tool is asked it; a string: why not. */
export function orderCall(vessel: string, id: string, value?: number): { tool: string; args: ObcOrder["args"] } | string {
  const C = craftOf(vessel);
  if (!C) return `no on-board computer for ${vessel}`;
  const x = Object.hasOwn(C.orders, id) ? C.orders[id] : undefined;
  if (!x) return `${C.name}: no order "${id}"`;
  if (!x.value) return { tool: x.tool, args: { ...x.args } };
  if (value === undefined || !Number.isFinite(value)) {
    // (the count's start has its own usual one)
    return id === "count" || id === "tf"
      ? { tool: x.tool, args: { ...x.args } }
      : `"${id}" needs a number (${x.value.min} to ${x.value.max} ${x.value.unit})`;
  }
  if (value < x.value.min || value > x.value.max) return `"${id}": ${x.value.min} to ${x.value.max} ${x.value.unit}`;
  return { tool: x.tool, args: { ...x.args, [x.value.arg]: value } };
}

/** The protocol's older words (`{"kind":"autopilot","mode":"ils"}`…) as this craft's orders. */
const AS_ORDER: Record<string, readonly string[]> = {
  none: ["ap_off", "althold_off"],
  off: ["ap_off", "althold_off"],
  ap: ["ap_on"],
  goAround: ["go_around"],
};
const SPACE_AUTOS = ["orbit", "transfer", "burns", "keep"];

/** An autopilot or a hold asked by the protocol's older words: the tool asked for it, or why not. Asked twice, it stays on. */
export function modeCall(vessel: string, kind: "autopilot" | "hold", mode: string): { tool: string; args: ObcOrder["args"] } | string {
  const C = craftOf(vessel);
  if (!C) return `no on-board computer for ${vessel}`;
  const space = C.kind === "spacecraft";
  const off = mode === "off" || mode === "none";
  if (kind === "hold") {
    if (space) return { tool: "hold", args: { direction: off ? "none" : mode } };
    return `${C.name}: no attitude to hold in space`;
  }
  const id = [mode, ...(Object.hasOwn(AS_ORDER, mode) ? AS_ORDER[mode]! : [])].find((x) => Object.hasOwn(C.orders, x));
  if (id) return orderCall(vessel, id);
  if (space && SPACE_AUTOS.includes(mode)) return { tool: "autopilot", args: { mode } };
  return `${C.name}: no autopilot "${mode}" (its orders: ${Object.keys(C.orders).join(", ")})`;
}
