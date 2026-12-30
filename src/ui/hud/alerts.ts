// The flight's alerts, ranked as a cockpit ranks them: WARNING (red, the master warning sounds until
// acknowledged — a limit reached, a collision), CAUTION (amber — a limit near), ADVISORY (white —
// a state worth knowing). Pure: what is on, from the frame's figures; the HUD shows three at most
// (ui/flighthud.ts, the master caution), the tests read them as they are.

import type { FlightInfo } from "../../controller/telemetry";
import { BODY_NAMES } from "../../targeting";
import { t, tf } from "../../i18n";
import { CHECKLISTS, type FailureKind } from "../../game/systems";
import { MACHINES } from "../../heli/machines";

/** Why each failure shows (its symptoms). */
const SYS_WHY: Record<FailureKind, string> = {
  engine: "The main engine flamed out: no thrust until it is relit.",
  rcsStuck: "A thruster is stuck open: the craft drifts sideways on its own, the thrusters fighting it.",
  gyro: "The inertial platform drifts: what the computer holds slowly turns away.",
  bus: "A short on the main bus: the systems draw three times their power, the battery runs down.",
  o2Leak: "The cabin loses oxygen: the stock empties in hours.",
  scrubber: "The CO₂ scrubbers stopped: the crew's air fouls.",
  fuelCell: "One of the three fuel cells has stopped: its main bus is dead, with the displays and the pumps on it.",
  apu: "An auxiliary power unit ran away and shut itself down: its hydraulic system is gone, two carry the surfaces and the brakes.",
  freon: "A Freon loop has lost its pump: half the cooling, the avionics and the cells warm up.",
  cabinLeak: "The cabin leaks faster than its regulators feed it: under 8 psi the crew cannot stay without its suits.",
  avFire: "Smoke in an avionics bay: past six minutes the fire takes the bay and its alternating bus.",
  gpc: "One of the five computers has stopped: its share of the thrusters is lost, its displays are crossed out; the others carry on.",
  gpcSet: "The four primary computers stopped together: nothing answers the stick nor the guidance until the backup is engaged.",
};
/** The Space Shuttle's caution and warning lights (shuttle/systems.ts): as engraved, why each is on, what to do. */
export const SHUTTLE_LIGHTS: Record<string, [string, string, string]> = {
  "gpc-hardware-fault": [
    "GPC",
    "A computer is lost: voted out by the others, or by itself.",
    "Panel O1: the yellow lamp says which; panel O6: its power off.",
  ],
  "main-bus-undervolt": [
    "MAIN BUS UNDERVOLT",
    "A main bus under 26.4 V.",
    "Panel R1: its fuel cell's valve open, its bus connected; else tie it to another bus.",
  ],
  "ac-voltage": ["AC VOLTAGE", "An alternating bus is dead.", "Panel R1: its inverter's two switches on; its main bus fed."],
  "fuel-cell-reac": ["FUEL CELL REAC", "A fuel cell's reactant valve is shut.", "Panel R1: open it, unless the cell has failed."],
  "fuel-cell-stack-temp": [
    "FUEL CELL STACK TEMP",
    "A fuel cell runs too hot or too cold.",
    "Both Freon loops running; fewer loads on its bus.",
  ],
  "fuel-cell-pump": ["FUEL CELL PUMP", "A fuel cell's coolant pump has no current.", "Panel R1: its alternating bus back."],
  "freon-loop": [
    "FREON LOOP",
    "A Freon loop stopped, or its heat no longer thrown away.",
    "Panel L1: pump B; the evaporator on, or the payload bay doors open and the radiators flowing.",
  ],
  "h2o-loop": ["H2O LOOP", "No water loop runs: the cabin's heat stays aboard.", "Panel L1: a water pump on."],
  "hyd-press": ["HYD PRESS", "A hydraulic system under 2,400 psi.", "Panel R2: its auxiliary power unit started, its pump at NORM."],
  "apu-temp": [
    "APU TEMP",
    "An auxiliary power unit's oil too hot, or its fuel too cold.",
    "Panel R2: its boiler's power and nitrogen on; panel A12: its heaters.",
  ],
  "apu-overspeed": ["APU OVERSPEED", "An auxiliary power unit ran away.", "Panel R2: OPERATE off, its fuel valve shut."],
  "apu-underspeed": [
    "APU UNDERSPEED",
    "An auxiliary power unit asked to run does not turn.",
    "Panel R2: its controller's power, its fuel valve, its fuel.",
  ],
  "cabin-atm": [
    "CABIN ATM",
    "The cabin's pressure, its oxygen or its carbon dioxide out of limits.",
    "Panel L2: the oxygen and nitrogen valves open, the vents shut; a cabin fan on.",
  ],
  "avbay-cabin-air": [
    "AV BAY/CABIN AIR",
    "An avionics bay or the cabin too hot.",
    "Panel L1: the bays' fans and the cabin's on, the water loop running.",
  ],
  mps: ["MPS", "A main engine's helium runs low.", "Watch its isolation valves (panel R2)."],
  "imu-dlma": ["IMU", "No fan blows on the inertial units.", "Panel L1: an IMU fan on."],
  "air-data": ["AIR DATA", "The four air data units are off.", "Panels O14 to O16: their breakers in."],
};

export type AlertLevel = "warning" | "caution" | "advisory";

export interface Alert {
  /** stable while the condition holds (an acknowledgement is kept by it) */
  id: string;
  level: AlertLevel;
  text: string;
  /** why it is on, and what to do about it (the HUD's explanation) */
  why: string;
  todo: string;
}

/** Each alert's explanation: why it comes on, what to do (in words for the pilot). */
function helpOf(id: string): { why: string; todo: string } {
  // (a spacecraft's failure — game/systems.ts —: its checklist the « what to do », its last step the action)
  if (id.startsWith("sys-")) {
    const C = CHECKLISTS[id.slice(4) as FailureKind];
    if (C)
      return {
        why: t(SYS_WHY[id.slice(4) as FailureKind]),
        todo: [...C.steps.map((x) => t(x)), `→ ${t(C.action)} (${t("the tablet's Systems page")})`].join(" · "),
      };
  }
  if (id.startsWith("cw-")) {
    const L = SHUTTLE_LIGHTS[id.slice(3)];
    if (L) return { why: t(L[1]), todo: t(L[2]) };
  }
  switch (id) {
    case "horizon":
      return {
        why: t("The predicted path falls into Gargantua's horizon: beyond it nothing comes back, not even light."),
        todo: t("Burn now, prograde or radially out — the earlier, the cheaper; or let an autopilot hold the ship (8: hold position)."),
      };
    case "collision":
      return {
        why: t("The predicted path meets the body's surface."),
        todo: t(
          "Raise the periapsis (prograde at the apoapsis, or radially out); to come down on purpose: land (F7) or entry and landing (⇧G).",
        ),
      };
    case "failure":
      return {
        why: t("A limit was exceeded and a part failed: the load, or the heat on the shield or the hull."),
        todo: t("Ease off at once: less speed, less bank, the shield to the flow — then check what still works."),
      };
    case "shield":
      return {
        why: t("The heat shield nears its temperature limit: the flow heats it as the density times the cube of the speed."),
        todo: t("Stay higher in thinner air (less bank: more lift up), keep the shield to the flow (angle of attack ~40°), or slow down."),
      };
    case "hull":
      return {
        why: t("The hull's skin overheats where the shield does not shade it."),
        todo: t("Turn the shield to the flow (the nose up), lower the speed, avoid steep dives."),
      };
    case "crush":
      return {
        why: t("The air outside nears the pressure the hull gives way to — less as it heats."),
        todo: t("Climb: thrust up, out of the depths."),
      };
    case "load":
      return {
        why: t("The acceleration nears what the structure bears."),
        todo: t("Ease the pull: less angle of attack, less bank, a gentler throttle."),
      };
    case "gear":
      return {
        why: t("The landing gear is not down and locked, the craft low and slow: a landing like this is on the belly."),
        todo: t("Lower the gear (G, the cockpit's GEAR lever) — 8 s to come down — or climb away."),
      };
    case "stall":
      return {
        why: t("The wing is past its stalling angle: its lift collapses."),
        todo: t("Lower the nose, add throttle, level the wings."),
      };
    case "plasma":
      return {
        why: t("At these speeds the shock ionises the air round the ship: the glow, the radio blackout."),
        todo: t("Expected during an entry: nothing to do but watch the heat and the load."),
      };
    case "fuel-empty":
      return {
        why: t("No propellant left: the main engine and the thrusters are out."),
        todo: t("Coast; an orbit lasts. Settings: the sci-fi antigravity, or place the ship (Place)."),
      };
    case "aoa":
      return {
        why: t(
          "Without its flight control computer the F-35's incidence is past 30°: its lift past its peak, its fins blanketed — a departure, a spin, near.",
        ),
        todo: t("Stick forward, the rudder neutral; or back to the normal law (Game › F-35 › Control law)."),
      };
    case "bingo":
      return {
        why: t("The fuel left is what takes you home with its reserve."),
        todo: t("Head home now: cruise at its best height and speed, the afterburner off."),
      };
    case "fuel-low":
      return {
        why: t("Less than a tenth of the propellant is left."),
        todo: t("Check the Δv budget (the flight computer) before the next burn; burn where it pays most — fast, near the periapsis."),
      };
    case "ergo":
      return {
        why: t("Inside the ergosphere space itself turns with the hole: nothing can stay still against the stars."),
        todo: t("No hovering here: orbit, or climb out radially."),
      };
    case "photon":
      return {
        why: t("Below the photon orbit not even light can circle: any path here falls in or flies off."),
        todo: t("Climb out at once (radially out, full throttle)."),
      };
    case "isco":
      return {
        why: t("Below the innermost stable circular orbit, a circle is unstable: a nudge spirals in."),
        todo: t("Climb above the ISCO before circularizing, or hold with thrust (8: hold position)."),
      };
    case "guard-ground":
      return {
        why: t(
          "Coming down faster than the engines can still stop the craft above the ground (90 % of the thrust, the time to turn and spool up).",
        ),
        todo: t(
          "Full throttle with the nose up (retrograde), or 8: hold position. Armed, the protection hovers by itself; the stick or ⇧X take it back.",
        ),
      };
    case "guard-kos":
      return {
        why: t("Closing on the station or a craft inside its 200 m keep-out sphere faster than its limit: 0.05 m/s + 0.5 % of the range."),
        todo: t("Brake on the RCS (the translation keys, away from it), or ⇧8: station keeping. Armed, the protection holds by itself."),
      };
    case "sys-power":
      return {
        why: t("The battery runs down: the generators give less than the systems, the thrusters and the wheels draw."),
        todo: t("Ease off the thrusters, shed loads; flat, only the main engine answers — the systems recharge it slowly."),
      };
    case "sys-trip":
      return {
        why: t("The voyage planned is longer than what the craft carries: it runs out on the way."),
        todo: t("A nearer destination, a faster plan, or a craft made for it: the Endurance."),
      };
    case "sys-dark":
      return {
        why: t("None of the three main buses is alive: no computer, no display, no thruster."),
        todo: t("Panel R1: a fuel cell's reactant valve open, started, its bus connected."),
      };
    case "sys-computers":
      return {
        why: t("No computer flies the orbiter: the stick, the surfaces, the thrusters and the nozzles are all theirs."),
        todo: t("Engage the backup: the button on a hand controller, or the checklist; GPC 5 in RUN, its output in BACKUP (panel O6)."),
      };
    case "sys-o2":
      return {
        why: t("The cabin's oxygen runs low for its crew (0.84 kg a person a day)."),
        todo: t("Dock to the Endurance, land, or close a leak — the tablet's Systems page."),
      };
    case "sys-scrub":
      return { why: t("The CO₂ scrubbers near the end of their life."), todo: t("Fit the spare cartridge, or reach the Endurance.") };
    case "ring":
      return {
        why: t("The Endurance turns about its axis: in its ring's modules the turn's pull is the crew's weight (ω² r, 30 m out)."),
        todo: t(
          "⇧[ ⇧]: its turn a revolution a minute lower or higher — 5 rpm gives 0.84 g; past 7 rpm its structure is strained. To dock at its hub, match its turn.",
        ),
      };
    case "dmg-fire0":
    case "dmg-fire1":
      return {
        why: t("A hit set the engine on fire: it burns on, eating the engine — its thrust falling, failed past three quarters."),
        todo: t(
          "Throttle back, fire the extinguisher (the wheel, or __bh.camera.extinguish()) — an A320: the ECAM's procedure, its agents.",
        ),
      };
    case "dmg-out0":
    case "dmg-out1":
      return {
        why: t("The engine is out: hit, or burnt out."),
        todo: t("Glide: keep the best glide speed, turn towards the nearest field."),
      };
    case "ssme-out":
      return {
        why: t("One of the Shuttle's three main engines has stopped: the two others at 109 percent, the climb is longer."),
        todo: t(
          "The guidance takes the best way left: back to Kennedy, across the Atlantic, a low orbit or your own. The pad's card and panel F6's ABORT MODE choose another.",
        ),
      };
    case "dmg-wing":
      return {
        why: t("A half wing hit has lost its lift: the craft rolls towards it, the ailerons holding it back while they can."),
        todo: t("Keep the speed up — the ailerons stronger —, the bank towards the good wing; land fast and flat."),
      };
    case "dmg-fctl":
      return {
        why: t("The control surfaces, or their hydraulics, are hit: the craft answers slower, less."),
        todo: t("Fly gently, ahead of it."),
      };
    case "dmg-leak":
      return { why: t("A tank is holed: the fuel runs out of it."), todo: t("Head for the nearest field — the fuel will not last.") };
    case "dmg-gear":
      return { why: t("The landing gear is hit: it no longer moves."), todo: t("Up: a belly landing on a long runway, or eject.") };
    case "dmg-g":
      return { why: t("The structure is hit: it bears less load."), todo: t("No hard turns: the load limit is lowered.") };
    case "heli-lost":
      return { why: t("The helicopter struck what it does not bear."), todo: t("⇧X sets it down again where it took off.") };
    case "heli-water":
      return {
        why: t("Water under it, its floats folded: it would go under."),
        todo: t("Arm the floats (their switch, on the panel): they go off as it meets the water; or land elsewhere."),
      };
    case "heli-rotor":
      return {
        why: t("The rotor turns too slowly: the engines give less than its blades take, or none — its lift goes, its blades cone up."),
        todo: t("Lower the lever at once; engines out, keep 120 km/h ahead: the air driven up through the disc turns it."),
      };
    case "heli-ring":
      return {
        why: t("It sinks into its own wash: the air goes round through the rotor, more power only makes it sink faster."),
        todo: t("Stick ahead or aside to fly out of it, the lever down a little; then climb."),
      };
    case "heli-dead":
      return {
        why: t("No engine turns the rotor: only the air going up through it does."),
        todo: t("Lever down, 120 km/h ahead; near the ground raise the nose to slow down, then the lever to cushion the touch."),
      };
    case "heli-fall":
      return {
        why: t("No engine turns the rotor: only the air going up through it does."),
        todo: t("It flies itself down and lands: turn it with the stick towards a clear field, touch nothing else."),
      };
    case "heli-oei":
      return {
        why: t("One engine only: enough to fly level, not to hover this heavy."),
        todo: t("Keep 120 km/h, land on a runway with some speed ahead."),
      };
    case "heli-fire":
      return {
        why: t("An engine burns: it gives up within a minute or so."),
        todo: t("Its emergency switch (the red guard under the glareshield), then a bottle; the other engine carries you: land."),
      };
    case "heli-tail":
      return {
        why: t("Nothing holds the hull against the rotor's torque any more: it turns to the right on itself."),
        todo: t("Lever down, speed up to 120 km/h: the fin holds it; land running on a runway, or cut both engines low over the ground."),
      };
    case "heli-oil":
      return { why: t("The main gearbox runs dry: it is proved for half an hour so."), todo: t("Land as soon as you can.") };
    case "heli-hydraulics":
      return {
        why: t("The blades are moved by your arms alone: they follow slowly."),
        todo: t("Small, early movements; a long flat approach, land running."),
      };
    case "heli-battery":
      return {
        why: t("No generator gives current: some half an hour of battery."),
        todo: t("Shed what you can (the overhead panel), land before it dies: the autopilot goes with it."),
      };
    case "heli-vne":
      return {
        why: t("Faster than it may ever fly: the blade that goes back meets the air too slowly, the rotor shakes, then stalls."),
        todo: t("Nose up a little, the lever eased down, until the speed is out of the red."),
      };
    case "heli-torque":
      return {
        why: t("The engines give more than their gearbox may take for long."),
        todo: t("Ease the lever down until the torque is under its limit."),
      };
    case "heli-fuel":
      return { why: t("The supply tanks are being drawn: some ten minutes left."), todo: t("Land now, anywhere flat.") };
    case "wheels":
      return { why: t("Rolling on the ground."), todo: t("Keep straight; the brakes come once the nose wheel is down.") };
    case "landed":
      return { why: t("Resting on the gear."), todo: t("U: take off to orbit — or Place the ship elsewhere.") };
    case "paused":
      return { why: t("Time is held: the image refines, the ship waits."), todo: t("Space: run the time.") };
    default:
      return { why: "", todo: "" };
  }
}

/** What the alerts read: the frame's figures (a subset of FlightInfo, and the orbit's status). */
export type AlertInput = Pick<
  FlightInfo,
  "path" | "landed" | "surface" | "air" | "ergo" | "region" | "r" | "photon" | "isco" | "auto" | "target" | "engine"
> &
  Partial<Pick<FlightInfo, "vessel" | "followed" | "left" | "spaceGuard" | "ring" | "systems" | "damage" | "launch" | "heli">> & {
    status?: { soi: string; status: string } | null;
    landedOn?: FlightInfo["landedOn"];
    /** the time running */
    animate: boolean;
    /** the F-35B's STOVL mode (none: not converted) */
    stovl?: FlightInfo["stovl"];
    /** a coordinate time [M] in words (the horizon's countdown) */
    fmtM: (t: number) => string;
    /** a pressure [Pa] in the player's units (none: bars) */
    fPress?: (pa: number) => string;
  };

const fBar = (pa: number) => `${(pa / 1e5).toFixed(0)} bar`;

const RANK: Record<AlertLevel, number> = { warning: 0, caution: 1, advisory: 2 };

type AddAlert = (id: string, level: AlertLevel, text: string, help?: Partial<{ why: string; todo: string }>) => void;
/** A helicopter's (heli/machines.ts, its limits): its rotor slowed, its own ring under it, its torque over its limit, an engine out, its fuel. */
function heliAlerts(h: NonNullable<AlertInput["heli"]>, add: AddAlert) {
  const flying = !h.onGround && !h.lost;
  const LIMITS = MACHINES[h.machine].limits;
  const on = h.engines.filter(Boolean).length;
  const two = h.engines.length > 1;
  if (h.lost) return add("heli-lost", "warning", t("LOST — ⇧X: SET DOWN AGAIN"));
  const T = h.trouble;
  T.fire.forEach((x, k) => {
    if (!x) return;
    if (two) add("heli-fire", "warning", tf("ENGINE {0} FIRE", k + 1));
    else
      add("heli-fire", "warning", t("ENGINE FIRE"), {
        todo: t("Come down at once, lever down; its fuel cut, then the bottle: from there no engine carries you, autorotate."),
      });
  });
  if (flying && T.tail)
    add("heli-tail", "warning", t("TAIL ROTOR LOST"), {
      // (against its rotor: the H145's turns to the left seen from above, the EC130's to the right)
      why:
        MACHINES[h.machine].turn > 0
          ? t("Nothing holds the hull against the rotor's torque any more: it turns to the right on itself.")
          : t("Nothing holds the hull against the rotor's torque any more: it turns to the left on itself."),
      ...(two
        ? {}
        : {
            todo: t("Lever down, speed up to 120 km/h: the fin holds it; land running on a runway, or cut the engine low over the ground."),
          }),
    });
  if (T.oil && h.nr > 0.5) add("heli-oil", "warning", t("GEARBOX OIL PRESSURE"));
  if (flying && T.heavy) add("heli-hydraulics", "warning", t("HYDRAULICS LOST"));
  if (flying && T.generators === 0) add("heli-battery", "caution", t("ON THE BATTERY ALONE"));
  // (its own autorotation spends the rotor's last turns on the touch: no alarm of that)
  if (flying && (!h.fall || h.fall === "glide") && h.nr < (h.driven ? LIMITS.nrMin : LIMITS.nrOffMin))
    add("heli-rotor", "warning", tf("LOW ROTOR {0} %", Math.round(h.nr * 100)));
  if (flying && h.wet && h.agl < 12 && h.climb < 0 && !h.armed && !(h.floats > 0))
    add("heli-water", "caution", t("WATER — FLOATS NOT ARMED"));
  if (flying && h.ring > 0.45) add("heli-ring", "warning", t("VORTEX RING"));
  // (turning at idle, it carries nothing: the same fall, the way out said)
  const idle = on > 0 && !h.driven;
  const back = idle ? { todo: t("The engine back to « flight » (the grip, or its main switch): it carries it again.") } : undefined;
  if (flying && !h.driven && h.fall)
    add(
      ...(["heli-fall", "warning"] as const),
      idle ? t("ENGINE AT IDLE — IT LANDS ITSELF") : two ? t("BOTH ENGINES OUT — IT LANDS ITSELF") : t("ENGINE OUT — IT LANDS ITSELF"),
      back,
    );
  else if (flying && !h.driven)
    add(
      ...(["heli-dead", "warning"] as const),
      idle ? t("ENGINE AT IDLE — AUTOROTATE") : two ? t("BOTH ENGINES OUT — AUTOROTATE") : t("ENGINE OUT — AUTOROTATE"),
      back,
    );
  else if (on === 1 && two) add("heli-oei", "caution", tf("ENGINE {0} OUT", h.engines[0] ? 2 : 1));
  if (flying && h.ias > h.vne + 0.5) add("heli-vne", "warning", t("TOO FAST — VNE"));
  if (flying && h.driven && h.over > 1.04) add("heli-torque", "caution", tf("TORQUE {0} %", Math.round(Math.max(...h.torque) * 100)));
  if (h.fuel < 48) add("heli-fuel", h.fuel <= 0 ? "warning" : "caution", tf("LOW FUEL {0} kg", Math.round(h.fuel)));
}

export function alertsOf(i: AlertInput): Alert[] {
  const out: Alert[] = [];
  const add: AddAlert = (id, level, text, help) => out.push({ id, level, text, ...helpOf(id), ...help });
  // (another player followed: his figures are not told, ours are not his — « REACTANTS 1 % » over another's Shuttle, 28 Dec 2026)
  if (i.followed) {
    if (i.landed) add("landed", "advisory", i.surface?.pad ? t("ON THE LAUNCH PAD") : i.surface?.afloat ? t("AFLOAT") : t("LANDED"));
    if (!i.animate) add("paused", "advisory", t("PAUSED"));
    return out;
  }
  // (its pilot under his canopy, its crew out by the hatch: « COLLISION COURSE, impact in 0 s » to a man in his raft — 29 Dec 2026)
  if (i.left) {
    if (!i.animate) add("paused", "advisory", t("PAUSED"));
    return out;
  }
  // (a helicopter: its own only — no orbit, no heat shield, no wing)
  if (i.heli) {
    heliAlerts(i.heli, add);
    if (i.heli.onGround && !out.length) add("landed", "advisory", i.heli.on === "water" ? t("AFLOAT") : t("LANDED"));
    if (!i.animate) add("paused", "advisory", t("PAUSED"));
    return out.sort((a, b) => RANK[a.level] - RANK[b.level]);
  }
  const nm = (b: string) => (b === "star" ? t("THE STAR") : ((BODY_NAMES as Record<string, string>)[b] ?? b).toUpperCase());
  const p = i.path;
  if (p?.fate === "horizon") add("horizon", "warning", tf("COLLISION COURSE — HORIZON IN {0}", i.fmtM(p.pts.length * p.dt).toUpperCase()));
  const hit = p?.hit ?? "star";
  const onGround = i.landed || i.surface?.landed;
  // (in a planet's frame the Kerr path ignores the planet's own pull: its status knows better)
  const orbiting =
    i.status?.soi === hit && (i.status.status === "orbit" || i.status.status === "escape" || i.status.status === "hyperbolic");
  // (not while an autopilot flies about that body: it keeps the ship off it)
  const flownAbout = (i.auto === "approach" || i.auto === "orbit" || i.auto === "land" || i.auto === "takeoff") && i.target === hit;
  if (p?.fate === "star" && !onGround && !orbiting && !flownAbout) add("collision", "warning", tf("COLLISION COURSE — {0}", nm(hit)));
  // the air's limits: the shield, the hull, the load
  const air = i.air;
  if (air && (air.inAir || air.margins.shield > 0.6 || air.margins.hull > 0.6 || air.margins.p > 0.6)) {
    const pc = (x: number) => `${Math.round(x * 100)} %`;
    if (air.failure) add("failure", "warning", air.failure.toUpperCase());
    // (the Shuttle's carbon nose lives near its limit: 84 to 88 % of it on every good entry, 1 760 to 1 840 K — called past that)
    if (air.margins.shield > (i.vessel === "shuttle" ? 0.9 : 0.85))
      add(
        "shield",
        air.margins.shield > 0.95 ? "warning" : "caution",
        tf("HEAT SHIELD {0} K · {1}", Math.round(air.shield), pc(air.margins.shield)),
      );
    if (air.margins.hull > 0.8)
      add("hull", air.margins.hull > 0.95 ? "warning" : "caution", tf("HULL {0} K · {1}", Math.round(air.hull), pc(air.margins.hull)));
    // (the outside pressure against what the hull holds — a giant's depths, Venus's floor)
    if (air.margins.p > 0.8)
      add(
        "crush",
        air.margins.p > 0.95 ? "warning" : "caution",
        tf("PRESSURE {0} · HULL {1}", (i.fPress ?? fBar)(air.pressure.p), pc(air.margins.p)),
      );
    if (air.margins.g > 0.75)
      add("load", air.margins.g > 0.92 ? "warning" : "caution", tf("LOAD {0} g · {1}", air.g.toFixed(1), pc(air.margins.g)));
    // (none on the wheels: a craft pushed back or taxiing reads the air from anywhere)
    if (air.stalled && air.mach < 3 && !onGround && !i.surface?.rolling) add("stall", "warning", t("STALL"));
    // (the F-35 without its computer, its incidence past 30°: the departure near)
    if (air.aoaWarn) add("aoa", "warning", t("ANGLE OF ATTACK"));
    if (air.gearWarn) add("gear", "warning", t("GEAR UP · TOO LOW"));
    if (air.heat > 5e4) add("plasma", "advisory", tf("PLASMA · {0} W/cm² · MACH {1}", (air.heat / 1e4).toFixed(0), air.mach.toFixed(1)));
  }
  // the Shuttle climbing with an engine lost
  if (i.launch && i.launch.enginesOut.length > 1 && i.launch.stage !== "coast") add("ssme-two", "warning", t("TWO MAIN ENGINES OUT"));
  else if (i.launch && i.launch.engineOut !== null && i.launch.stage !== "coast")
    add("ssme-out", "warning", [t("UPPER MAIN ENGINE OUT"), t("LEFT MAIN ENGINE OUT"), t("RIGHT MAIN ENGINE OUT")][i.launch.engineOut]!);
  // a spacecraft's protections (controller/spaceguard.ts): foreseen, taken over
  const G = i.spaceGuard;
  if (G?.kind === "ground")
    add(
      "guard-ground",
      G.level === "act" ? "warning" : "caution",
      G.level === "act" && G.armed
        ? tf("AUTO-PROTECTION · GROUND · HOVER · {0} M/S", G.rate.toFixed(0))
        : tf("SINK RATE · {0} M/S · STOP {1} M", G.rate.toFixed(0), Number.isFinite(G.limit) ? Math.round(G.limit) : "∞"),
    );
  else if (G?.kind === "kos")
    add(
      "guard-kos",
      G.level === "act" ? "warning" : "caution",
      G.level === "act" && G.armed
        ? tf("AUTO-PROTECTION · KEEP-OUT · HOLDING · {0} M/S", G.rate.toFixed(1))
        : tf("CLOSING {0} M/S · LIMIT {1} M/S · {2} M", G.rate.toFixed(1), G.limit.toFixed(2), Math.round(G.dist)),
    );
  // a spacecraft's systems (controller/systems.ts): its failures — each its checklist —, its battery, its air
  const Y = i.systems;
  if (Y) {
    for (const f of Y.failures)
      add(
        `sys-${f.kind}`,
        f.fixing ? "caution" : "warning",
        f.fixing ? tf("{0} · FIXING", t(CHECKLISTS[f.kind].title)) : t(CHECKLISTS[f.kind].title),
      );
    const bat = Y.batteryKWh > 0 ? Y.battery / Y.batteryKWh : 1;
    if (Y.shuttle) {
      // (its lights, unless a failure under way already says why)
      if (!Y.failures.length)
        for (const k of Y.shuttle.lights) if (SHUTTLE_LIGHTS[k]) add(`cw-${k}`, "caution", tf("C/W · {0}", t(SHUTTLE_LIGHTS[k][0])));
      if (Y.shuttle.dark) add("sys-dark", "warning", t("NO ELECTRICITY · NO DISPLAYS, NO THRUSTERS"));
      else if (!Y.shuttle.fly) add("sys-computers", "warning", t("NO FLIGHT COMPUTER · ENGAGE THE BACKUP"));
      if (!Y.shuttle.dark && bat < 0.15)
        add("sys-power", "caution", tf("REACTANTS {0} % · {1} DAYS", Math.round(bat * 100), Y.shuttle.days.toFixed(1)));
    } else if (Y.battery <= 0) add("sys-power", "warning", t("BATTERY FLAT · NO THRUSTERS, NO WHEELS"));
    else if (bat < 0.15) add("sys-power", "caution", tf("BATTERY {0} %", Math.round(bat * 100)));
    if (Y.shuttle) {
      // (its oxygen: its cells' — said above)
    } else if (Y.o2Kg <= 0) add("sys-o2", "warning", t("NO OXYGEN LEFT"));
    else if (Y.o2Hours < 2) add("sys-o2", "warning", tf("O₂ {0} MIN LEFT", Math.round(Y.o2Hours * 60)));
    else if (Y.o2Hours < 24) add("sys-o2", "caution", tf("O₂ {0} H LEFT", Math.round(Y.o2Hours)));
    // (a voyage longer than one of its stocks lasts: while there is time to turn back — the Lander for JWST, 59 days on 12 of battery)
    if (Y.short) {
      const { what } = Y.short;
      const [d, trip] = [Y.short.days, Y.short.trip].map((x) => x.toFixed(x < 10 ? 1 : 0)) as [string, string];
      // (nearly out: its own alert says it, and more)
      if (!out.some((x) => x.id === (what === "battery" ? "sys-power" : what === "oxygen" ? "sys-o2" : "sys-scrub")))
        add(
          "sys-trip",
          "caution",
          what === "battery"
            ? tf("BATTERY FOR {0} D · ARRIVAL IN {1} D", d, trip)
            : what === "oxygen"
              ? tf("O₂ FOR {0} D · ARRIVAL IN {1} D", d, trip)
              : tf("SCRUBBERS FOR {0} D · ARRIVAL IN {1} D", d, trip),
        );
    }
    if (Y.scrubDays < 1)
      add("sys-scrub", Y.scrubDays <= 0 ? "warning" : "caution", tf("CO₂ SCRUBBERS {0} H", Math.round(Y.scrubDays * 24)));
  }
  // an aircraft's damage (controller/damage.ts, PLAN-GUERRE-AAA W4): its engines' fire and failure, its surfaces, its tanks, its gear
  const Dg = i.damage;
  if (Dg) {
    const one = Dg.engines.length === 1;
    Dg.engines.forEach((e, k) => {
      const n = one ? t("ENGINE") : tf("ENG {0}", k + 1);
      if (e.fire) add(`dmg-fire${k}`, "warning", tf("{0} FIRE", n));
      else if (e.out) add(`dmg-out${k}`, "warning", tf("{0} FAILED", n));
    });
    const [lL, lR] = Dg.liftLoss;
    if (Math.max(lL, lR) > 0.15)
      add("dmg-wing", Math.max(lL, lR) > 0.45 ? "warning" : "caution", lL >= lR ? t("LEFT WING DAMAGED") : t("RIGHT WING DAMAGED"));
    const worst = Math.min(...Dg.auth);
    if (worst < 0.85) add("dmg-fctl", worst < 0.5 ? "warning" : "caution", tf("FLIGHT CONTROLS {0} %", Math.round(worst * 100)));
    if (Dg.leak > 0.05) add("dmg-leak", "caution", tf("FUEL LEAK {0} KG/MIN", Math.round(Dg.leak * 60)));
    if (Dg.gearJammed) add("dmg-gear", "caution", t("GEAR DAMAGED · JAMMED"));
    if (Dg.gScale < 0.9) add("dmg-g", "caution", tf("STRUCTURE · G LIMIT {0} %", Math.round(Dg.gScale * 100)));
  }
  // the Endurance's ring: its turn, the weight in its modules (a caution past its structure's comfort)
  const Rg = i.ring;
  if (Rg && (Rg.rpm > 0.05 || (Rg.asked ?? 0) > 0))
    add(
      "ring",
      Rg.rpm > 7.05 ? "caution" : "advisory",
      Rg.asked !== null && Math.abs(Rg.rpm - Rg.asked) > 0.05
        ? tf("RING {0} RPM → {1} · {2} G", Rg.rpm.toFixed(1), Rg.asked, Rg.g.toFixed(2))
        : tf("RING {0} RPM · {1} G", Rg.rpm.toFixed(1), Rg.g.toFixed(2)),
    );
  // the tank
  const fuel = i.engine.fuel;
  const sv = i.stovl ?? null;
  if (sv) {
    if (sv.hover && sv.heavy) add("stovl-heavy", "warning", t("TOO HEAVY TO HOVER · BURN FUEL"));
    else if (sv.hover) add("stovl", "advisory", tf("HOVER · VZ {0} M/S", sv.vz.toFixed(1)));
    else if (sv.on && sv.conv < 1) add("stovl", "advisory", tf("STOVL · CONVERTING {0} %", Math.round(sv.conv * 100)));
    else if (sv.on) add("stovl", "advisory", tf("STOVL · NOZZLE {0}°", Math.round(sv.swivel * 95)));
  }
  const je = i.engine.jet;
  if (je) {
    // (an aircraft's fuel: bingo — its flight plan's, the fuel home with its reserve; else a fifth —, the engine out when none)
    if (je.kg <= 0) add("fuel-empty", "warning", t("FLAMEOUT · NO FUEL"));
    else if (je.kg < (je.bingo ?? 0.2 * je.full)) add("bingo", "caution", tf("BINGO FUEL · {0} kg", Math.round(je.kg)));
  } else if (fuel?.empty) add("fuel-empty", "warning", t("PROPELLANT EXHAUSTED"));
  else if (fuel && fuel.fraction < 0.1) add("fuel-low", "caution", tf("PROPELLANT LOW · {0} %", Math.round(fuel.fraction * 100)));
  // the hole
  if (i.ergo) add("ergo", "advisory", t("ERGOSPHERE · NO STATIC OBSERVER · FRAME DRAGGING"));
  else if (i.region === "hole" && i.r < i.photon) add("photon", "caution", t("INSIDE THE PHOTON ORBIT"));
  else if (i.region === "hole" && i.r < i.isco) add("isco", "caution", t("BELOW THE ISCO · NO STABLE ORBIT"));
  // the ground, the time
  if (i.surface?.rolling) add("wheels", "advisory", tf("ON THE WHEELS · {0} · {1} M/S", nm(i.surface.body), Math.round(i.surface.vHor)));
  else if (i.surface?.landed)
    add(
      "landed",
      "advisory",
      i.surface.pad ? t("ON THE LAUNCH PAD") : i.surface.afloat ? t("AFLOAT") : tf("LANDED ON {0}", nm(i.surface.body)),
    );
  else if (i.landed && !i.surface) add("landed", "advisory", tf("LANDED ON {0}", nm(i.landedOn ?? "star")));
  if (!i.animate) add("paused", "advisory", t("TIME PAUSED · SPACE TO FLY"));
  // (the gravest first, in the order found)
  return out
    .map((a, k) => ({ a, k }))
    .sort((x, y) => RANK[x.a.level] - RANK[y.a.level] || x.k - y.k)
    .map((x) => x.a);
}

/**
 * The master caution's memory: the warnings and cautions seen, which were acknowledged. A new one
 * (or one back after it cleared) is unacknowledged again.
 */
export class MasterCaution {
  private acked = new Set<string>();
  private seen = new Set<string>();

  /** The frame's alerts: returns what the lamp shows and whether the master warning sounds. */
  update(alerts: (Pick<Alert, "id" | "level"> & Partial<Alert>)[]): {
    lamp: "warning" | "caution" | null;
    sound: boolean;
    unacked: Set<string>;
  } {
    const now = new Set(alerts.filter((a) => a.level !== "advisory").map((a) => a.id));
    // (cleared: forgotten, so its return calls again)
    for (const id of this.acked) if (!now.has(id)) this.acked.delete(id);
    this.seen = now;
    const unacked = new Set([...now].filter((id) => !this.acked.has(id)));
    const lvl = (id: string) => alerts.find((a) => a.id === id)?.level;
    const lamp = [...unacked].some((id) => lvl(id) === "warning") ? "warning" : unacked.size ? "caution" : null;
    return { lamp, sound: lamp === "warning", unacked };
  }

  /** Acknowledged: the lamp out, the sound off, the lines steady (while the conditions hold). */
  acknowledge() {
    for (const id of this.seen) this.acked.add(id);
  }
}
