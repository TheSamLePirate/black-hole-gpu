// Figures for a page looked at with no such craft flown: the settings' preview, the plates of the documentation, the tests. They move, slowly,
// so that a page shows what it does; they are invented, and nothing here reaches the game.
import { emptyTelemetry } from "../obc/protocol";
import type { ObcTelemetry } from "../obc/types";
import type { VesselId } from "../vessels";
import { type Extras, NO_EXTRAS, type PupitreMode, type View } from "./view";

const wave = (t: number, period: number, a: number, b: number) => a + (b - a) * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / period));

function demoExtras(now: number, mode: PupitreMode): Extras {
  const s = Math.floor(now / 2) % 7;
  switch (mode) {
    case "combat":
      return {
        ...NO_EXTRAS,
        threats: [
          { deg: 40 + 10 * Math.sin(now / 2), mode: now % 12 > 7 ? "launch" : "track" },
          { deg: 210, mode: "search" },
        ],
      };
    case "refuel":
      return {
        ...NO_EXTRAS,
        basket: { right: wave(now, 7, -2, 1), up: wave(now, 9, -1, 1.5), ahead: wave(now, 12, 0, 12), contact: now % 16 > 11, given: 0 },
      };
    case "docking":
      return {
        ...NO_EXTRAS,
        port: {
          right: wave(now, 8, -2, 1),
          up: wave(now, 11, -1, 1),
          range: wave(now, 14, 0.2, 60),
          closing: 0.2,
          angle: 2,
          docked: now % 20 > 17,
        },
      };
    case "aerobatics":
      return { ...NO_EXTRAS, figure: { on: now % 12 < 9, mark: now % 12 < 9 ? null : 16 } };
    case "foot": {
      const m = wave(now, 12, 1, 60);
      return { ...NO_EXTRAS, craft: { deg: (now * 20) % 360, m, reach: m < 3 } };
    }
    case "room":
      return { ...NO_EXTRAS, players: 3 + (Math.floor(now / 3) % 3) };
    case "race":
      return { ...NO_EXTRAS, goal: { step: s, steps: 6, state: "on" }, delta: wave(now, 6, -1.5, 1.5) };
    case "school":
    case "challenge":
    case "rescue":
      return { ...NO_EXTRAS, goal: { step: Math.min(s, 6), steps: 6, state: s === 6 ? "won" : "on" } };
  }
  return NO_EXTRAS;
}

export type DemoCraft = VesselId | "photo-drone";
export function demoView(craft: DemoCraft, now: number, mode: PupitreMode = "cruise"): View {
  const vessel: VesselId = craft === "photo-drone" ? "drone" : craft;
  const E = emptyTelemetry();
  const plane = vessel === "f35" || vessel === "a320";
  const heli = vessel === "h145" || vessel === "ec130";
  const space = vessel === "ranger" || vessel === "lander" || vessel === "endurance";
  const t: ObcTelemetry = {
    ...E,
    vessel_id: vessel,
    vessel_kind: plane ? "aircraft" : heli ? "helicopter" : vessel === "drone" ? "drone" : "spacecraft",
    activity: "flight",
    commands: true,
    position: { ...E.position, altitude_msl_m: 900, height_over_ground_m: wave(now, 16, 12, 400) },
    attitude: { heading_deg: 84, pitch_deg: wave(now, 9, -6, 12), roll_deg: wave(now, 11, -35, 35) },
    flight: {
      ...E.flight,
      true_airspeed_mps: plane ? 150 : 30,
      ground_speed_mps: wave(now, 10, 3, 18),
      vertical_speed_mps: wave(now, 12, -6, 6),
      alpha_deg: wave(now, 7, 3, 34),
      g_load: wave(now, 7, 1, 7.5),
      dynamic_pressure_pa: 12_000,
      hull_temp_k: wave(now, 14, 700, 1700),
    },
    orbit: {
      ...{ body: "earth", apoapsis_m: 420_000, periapsis_m: 180_000, semi_major_m: 6_678_000, eccentricity: 0.018 },
      ...{ inclination_deg: 51.6, period_s: 5400, speed_mps: 7700, altitude_m: wave(now, 20, 180_000, 420_000) },
    },
    systems: { ...E.systems, throttle: wave(now, 8, 0.15, 1), fuel_frac: 0.62, gear: 1, flaps: 0.5, sas: true, hold: "prograde" },
    nav: {
      target: null,
      runway: { ident: "05", name: "LFTH", dist_m: 6000, loc_deg: wave(now, 9, -2, 1.2), gs_deg: wave(now, 13, -0.8, 0.8), elev_m: 4 },
    },
  };
  if (space)
    t.space = {
      ...{ battery_frac: 0.8, battery_kw: 2, oxygen_h: 60, scrubber_days: 20, crew: 4, engine_health: 1, thruster_health: 1, failures: "" },
      ...{ docked_to: null, ring_rpm: vessel === "endurance" ? 5.6 : null, ring_g: vessel === "endurance" ? 1 : null },
    };
  if (vessel === "shuttle")
    t.shuttle = {
      ...{ phase: mode === "launch" ? "pad" : mode === "entry" ? "entry" : "orbit", clock_s: -wave(now, 20, 5, 300), count_running: true },
      ...{
        count_held: null,
        next_event: null,
        next_event_s: null,
        stage: null,
        engine_power_pct: wave(now, 9, 67, 104),
        tank_frac: wave(now, 15, 0.05, 1),
      },
      ...{
        cutoff_s: null,
        engines_out: 0,
        abort: null,
        ascent_apoapsis_m: null,
        ascent_periapsis_m: null,
        oms_dv_mps: 200,
        oms_left_frac: 0.7,
      },
      ...{
        oms_right_frac: 0.6,
        rcs_fwd_frac: 0.9,
        dap: "auto",
        bay_doors_open: true,
        arm: null,
        drag_chute: "stowed",
        speed_brake_frac: 0.4,
      },
      ...{ computers_fly: true, fuel_cells_kw: 14, reactants_days: 9, hydraulics: 3, lights: "", plan: null, plan_stage: null },
    };
  if (vessel === "f35")
    t.jet = {
      ...{ variant: "B", thrust_n: 120_000, afterburner: t.systems.throttle > 0.7 ? 1 : 0, fuel_flow_kgps: 1, bingo_kg: null, g_limit: 7 },
      ...{ stovl: null, ap_alt_m: 900, ap_heading_deg: 120, ap_speed_mps: 200, nav_lateral: false, nav_vertical: false, radar_mode: "TWS" },
      ...{ lock: now % 12 > 6 ? "bandit" : null, weapon: "aim120", armed: true, stores: "aim120:4", damage: 0 },
    };
  if (vessel === "a320")
    t.airliner = {
      ...{ ap: "AP1", autothrust: true, speed_mps: 128, mach: null, speed_managed: true, heading_deg: 60, heading_managed: false },
      ...{ altitude_m: 1500, vertical_mps: null, fma_thrust: "SPEED", fma_vertical: "ALT", fma_vertical_armed: "", fma_lateral: "HDG" },
      ...{ fma_lateral_armed: "", flight_phase: "approach", flap_lever: 3, speed_brake_frac: wave(now, 8, 0, 1), parking_brake: false },
    };
  if (heli)
    t.helicopter = {
      ...{ mode: "gtc", hold_place: false, hold_height: true, hold_heading: true, rotor_frac: 1, torque_1: wave(now, 8, 0.4, 1.02) },
      ...{ torque_2: vessel === "ec130" ? null : wave(now + 1, 8, 0.4, 0.98), torque_over: 0, engines_running: 1, engines: 1 },
      ...{ radio_altitude_m: wave(now, 12, 3, 200), ahead_mps: wave(now, 9, -3, 8), right_mps: wave(now, 6, -5, 5), vortex_ring: 0 },
      ...{ mass_kg: 3000, ap_heading_deg: null, ap_airspeed_mps: null, ap_altitude_m: null, ap_climb_mps: null, ap_height_m: null },
      ...{ going_to: null, going_phase: null, going_m: null, load: "crate", load_from: "hook", load_pull_n: wave(now, 5, 4000, 8200) },
      ...{ cable_m: 24, doors: 0, searchlight: false, floats: "", lamps: "", lost: null, task: null },
    };
  if (vessel === "drone")
    t.drone = {
      ...{ airframe: "5in", armed: true, mode: "acro", flying: "acro", arming_disabled: "", battery_v: 23, cell_v: 3.9, used_mah: 500 },
      ...{ capacity_mah: 1300, armed_s: 60, motor_1_rpm: wave(now, 5, 8000, 26_000), motor_2_rpm: wave(now, 7, 8000, 26_000) },
      ...{ motor_3_rpm: wave(now, 6, 8000, 26_000), motor_4_rpm: wave(now, 8, 8000, 26_000), worst_prop: 1, strikes: 0 },
      ...{ height_over_home_m: 40, home_m: 180, home_bearing_deg: (now * 25) % 360, altitude_hold: false },
      ...{
        gimbal_deg: craft === "photo-drone" ? wave(now, 10, -80, 10) : null,
        photo: craft === "photo-drone",
        race: "bourget",
        lesson: null,
      },
    };
  return {
    now,
    t,
    mode,
    alarm: { level: null, fresh: false },
    lights: true,
    airBrake: 0,
    mount: "cockpit",
    law: "plane",
    x: demoExtras(now, mode),
  };
}
