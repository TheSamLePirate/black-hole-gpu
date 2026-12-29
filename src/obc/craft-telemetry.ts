// The telemetry's block of the craft flown (types.ts ObcTelemetry: space, shuttle, jet, airliner, helicopter, drone): the figures that are its
// own, read from the game's own answers — what its displays, `__bh` and TARS read —, in SI. The other craft's blocks are null.
import type { CameraController } from "../controls";
import { fcuState } from "../controller/fcu-acts";
import { droneApi, type DroneApi } from "../drone/api";
import { avionicsData } from "../f35/cockpit";
import { fleet } from "../fleet";
import { lampsOf, LAMPS } from "../heli/systems";
import { VESSELS, type VesselId } from "../vessels";
import { craftOf, type CraftBlock } from "./craft";
import type { ObcTelemetry } from "./types";

type Blocks = Pick<ObcTelemetry, CraftBlock>;
export const NO_BLOCKS: Blocks = { space: null, shuttle: null, jet: null, airliner: null, helicopter: null, drone: null };

const KT = 1852 / 3600;
const FT = 0.3048;
const fin = (x: unknown, d = 0): number => (typeof x === "number" && Number.isFinite(x) ? x : d);
const orNull = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);

/** what the drone's and the helicopter's own flight give instead of the camera's (telemetry's common fields) */
export type OwnFlight = {
  position?: { lat: number; lon: number; h: number; agl: number | null };
  attitude?: { heading: number; pitch: number; roll: number };
  speeds?: { air: number; ground: number; climb: number };
  onGround?: boolean;
  throttle?: number;
  fuel?: { frac: number; kg: number };
  autopilot?: string;
};

export class CraftTelemetry {
  private drone: DroneApi | null = null;
  constructor(private c: CameraController) {}

  sample(vessel: VesselId): { blocks: Blocks; own: OwnFlight } {
    const block = craftOf(vessel)?.block;
    const none = { blocks: NO_BLOCKS, own: {} };
    switch (block) {
      case "space":
        return { blocks: { ...NO_BLOCKS, space: this.space(vessel) }, own: {} };
      case "shuttle":
        return { blocks: { ...NO_BLOCKS, shuttle: this.shuttle() }, own: {} };
      case "jet":
        return { blocks: { ...NO_BLOCKS, jet: this.jet() }, own: {} };
      case "airliner":
        return { blocks: { ...NO_BLOCKS, airliner: this.airliner() }, own: {} };
      case "helicopter":
        return this.helicopter() ?? none;
      case "drone":
        return this.flownDrone() ?? none;
    }
    return none;
  }

  private space(v: VesselId): ObcTelemetry["space"] {
    const c = this.c;
    const S = c.systemsInfo();
    const link = fleet.links.find((l) => l.a === v || l.b === v);
    const ring = VESSELS[v].ring ? c.ringInfo() : null;
    return {
      battery_frac: S ? fin(S.battery / S.batteryKWh) : 1,
      battery_kw: S ? fin(S.balanceKW) : 0,
      // (an endless supply — its scrubber makes it — is said null, as JSON would)
      oxygen_h: S ? orNull(S.o2Hours) : null,
      scrubber_days: S ? fin(S.scrubDays) : 0,
      crew: S?.crew ?? 0,
      engine_health: S?.engine ?? 1,
      thruster_health: S?.rcs ?? 1,
      failures: S?.failures.map((f) => f.kind).join(",") ?? "",
      docked_to: link ? (link.a === v ? link.b : link.a) : c.docked ? "station" : null,
      ring_rpm: ring?.rpm ?? null,
      ring_g: ring?.g ?? null,
    };
  }

  private shuttle(): ObcTelemetry["shuttle"] {
    const c = this.c;
    const pad = c.padNow();
    const A = pad.ascent;
    const P = c.shuttlePropInfo();
    const I = c.orbiterInfo();
    const auto = c.shuttleAutoNow();
    const F = c.shuttle;
    const arm = c.armInfo();
    const E = c.entryRun;
    const down = !!(c.rolling || c.landed || c.ourLanded);
    const q = c.airFlight.last?.out.q ?? 0;
    const phase = A
      ? A.abort
        ? "abort"
        : "climb"
      : pad.on
        ? "pad"
        : c.rolling
          ? "rollout"
          : down
            ? "landed"
            : E?.taem || (E && q > 5000)
              ? "glide"
              : E || q > 5
                ? "entry"
                : "orbit";
    return {
      phase,
      clock_s: A ? A.t : pad.t,
      count_running: pad.running,
      count_held: pad.held,
      next_event: pad.next?.say ?? null,
      next_event_s: pad.next?.in ?? null,
      stage: A?.stage ?? null,
      engine_power_pct: A ? fin(A.power) : 0,
      tank_frac: A ? fin(A.tank) : 0,
      cutoff_s: A ? orNull(A.left) : null,
      engines_out: A?.enginesOut?.length ?? 0,
      abort: A?.abort?.mode ?? null,
      ascent_apoapsis_m: A ? orNull(A.apoapsis) : null,
      ascent_periapsis_m: A ? orNull(A.periapsis) : null,
      oms_dv_mps: fin(P?.dv),
      oms_left_frac: fin(P?.share.omsL),
      oms_right_frac: fin(P?.share.omsR),
      rcs_fwd_frac: fin(P?.share.rcsF),
      dap: P?.mode ?? "auto",
      bay_doors_open: c.shuttleBay,
      arm: arm ? (arm.stowed ? "stowed" : (arm.task ?? arm.load)) : null,
      drag_chute: F.chute,
      speed_brake_frac: fin(c.airBrake),
      computers_fly: I?.computers.fly ?? true,
      fuel_cells_kw: fin(I?.kW),
      reactants_days: fin(I?.daysLeft),
      hydraulics: fin(I?.hydraulics),
      lights: I?.lights.join(",") ?? "",
      plan: auto?.plan ?? null,
      plan_stage: auto?.say || null,
    };
  }

  private jet(): ObcTelemetry["jet"] {
    const c = this.c;
    const A = avionicsData(c, c.s);
    const m = c.jetModes;
    const W = c.combat?.world;

    return {
      variant: c.s.f35Variant,
      thrust_n: fin(A.thrustKn) * 1000,
      afterburner: fin(A.ab),
      fuel_flow_kgps: fin(A.flow),
      bingo_kg: orNull(A.bingo),
      g_limit: fin(A.gLimit, 9),
      stovl: A.stovl,
      ap_alt_m: orNull(m.alt),
      ap_heading_deg: m.hdg === null ? null : ((fin(m.hdg) * 180) / Math.PI + 360) % 360,
      ap_speed_mps: orNull(m.spd),
      nav_lateral: A.ap.lnav,
      nav_vertical: A.ap.vnav,
      radar_mode: c.radar.mode,
      lock: c.radar.lock,
      weapon: c.combat?.weapon ?? null,
      armed: c.combat?.status === "run",
      stores: W
        ? Object.entries(W.stores)
            .map(([k, n]) => `${k}:${n}`)
            .join(",")
        : "",
      damage: fin(A.damage),
    };
  }

  private airliner(): ObcTelemetry["airliner"] {
    const c = this.c;
    const F = fcuState(c);
    return {
      ap: F ? [F.ap1 && "AP1", F.ap2 && "AP2"].filter(Boolean).join("+") : "",
      autothrust: F?.athr ?? false,
      speed_mps: F && !F.machMode ? orNull(F.spd === null ? null : F.spd * KT) : null,
      mach: F?.machMode ? orNull(F.mach) : null,
      speed_managed: F?.spdManaged ?? false,
      heading_deg: orNull(F?.hdg),
      heading_managed: F?.hdgManaged ?? false,
      altitude_m: F ? orNull(F.alt * FT) : null,
      vertical_mps: F && F.vs !== null && !F.trkFpa ? orNull((F.vs * FT) / 60) : null,
      fma_thrust: F?.thrust || "",
      fma_vertical: F?.vert || "",
      fma_vertical_armed: F?.vertArmed || "",
      fma_lateral: F?.lat || "",
      fma_lateral_armed: F?.latArmed || "",
      flight_phase: String(F?.phase ?? ""),
      flap_lever: Math.round(4 * fin(c.airFlight.cfg.flaps)),
      speed_brake_frac: fin(c.airBrake),
      parking_brake: c.a320Park,
    };
  }

  private helicopter() {
    const c = this.c;
    const H = c.heliNow();
    const R = c.heliRun;
    if (!H || !R) return null;
    const L = lampsOf(R.sys, { engines: H.engines, nr: H.nr, onGround: H.onGround, held: H.mode !== "off" });
    const K = R.flight.K;
    const block: ObcTelemetry["helicopter"] = {
      mode: H.mode,
      hold_place: H.holds.place,
      hold_height: H.holds.height,
      hold_heading: H.holds.heading,
      rotor_frac: fin(H.nr),
      torque_1: fin(H.torque[0]),
      torque_2: H.engines.length > 1 ? fin(H.torque[1]) : null,
      torque_over: fin(H.over),
      engines_running: H.engines.filter(Boolean).length,
      engines: H.engines.length,
      radio_altitude_m: orNull(H.radar),
      ahead_mps: fin(H.ahead),
      right_mps: fin(H.right),
      vortex_ring: fin(H.ring),
      mass_kg: fin(H.mass),
      ap_heading_deg: orNull(H.ap?.hdg),
      ap_airspeed_mps: orNull(H.ap?.ias),
      ap_altitude_m: orNull(H.ap?.alt),
      ap_climb_mps: orNull(H.ap?.vs),
      ap_height_m: orNull(H.ap?.crht),
      going_to: H.go?.name ?? null,
      going_phase: H.go?.phase ?? null,
      going_m: orNull(H.go?.dist),
      load: H.line?.kind ?? null,
      load_from: H.line?.from ?? null,
      load_pull_n: fin(H.line?.pull),
      cable_m: fin(H.line?.length),
      doors: Math.max(0, ...H.doors.map((x) => fin(x))),
      searchlight: !!H.search,
      floats: String(H.floats ?? ""),
      lamps: LAMPS.filter((k) => L[k]).join(","),
      lost: H.lost ? String(H.struck ?? H.lost) : null,
      task: H.task ? String((H.task as { title?: string; id?: string }).title ?? (H.task as { id?: string }).id ?? "") : null,
    };
    const own: OwnFlight = {
      position: { lat: H.lat, lon: H.lon, h: H.h, agl: orNull(H.agl) },
      attitude: { heading: H.heading, pitch: H.pitch, roll: H.bank },
      speeds: { air: fin(H.air), ground: Math.hypot(H.ahead, H.right), climb: fin(H.climb) },
      onGround: H.onGround,
      throttle: fin(H.blades.collective),
      fuel: { frac: K.tank > 0 ? fin(H.fuel / K.tank) : 0, kg: fin(H.fuel) },
      autopilot: H.go || H.tour ? "go" : H.ap ? "ap" : H.mode,
    };
    return { blocks: { ...NO_BLOCKS, helicopter: block }, own };
  }

  private flownDrone() {
    this.drone ??= droneApi(this.c);
    const D = this.drone.state();
    if (!D?.flown) return null;
    const left = D.battery.capacityMah > 0 ? Math.max(0, 1 - D.battery.usedMah / D.battery.capacityMah) : 0;
    const block: ObcTelemetry["drone"] = {
      airframe: D.airframe.id,
      armed: D.armed,
      mode: D.photo ? D.photo.mode : D.mode,
      flying: D.flying,
      arming_disabled: D.armingDisabled.join(","),
      battery_v: fin(D.battery.voltage),
      cell_v: fin(D.battery.cellV),
      used_mah: fin(D.battery.usedMah),
      capacity_mah: fin(D.battery.capacityMah),
      armed_s: fin(D.armedS),
      motor_1_rpm: fin(D.motorsRpm[0]),
      motor_2_rpm: fin(D.motorsRpm[1]),
      motor_3_rpm: fin(D.motorsRpm[2]),
      motor_4_rpm: fin(D.motorsRpm[3]),
      worst_prop: Math.min(1, ...D.props.map((x) => fin(x, 1))),
      strikes: D.hits.count,
      height_over_home_m: fin(D.heightOverHomeM),
      home_m: orNull(D.home?.distM ?? D.photo?.homeM),
      home_bearing_deg: orNull(D.home?.relDeg),
      altitude_hold: !!(D.altHold?.flying || D.photo?.holdingHeight),
      gimbal_deg: orNull(D.photo?.gimbalDeg),
      photo: D.photo !== null,
      race: D.race ? String(D.race.course ?? "") : null,
      lesson: D.lesson ? String(D.lesson.title ?? D.lesson.id ?? "") : null,
    };
    const own: OwnFlight = {
      position: { lat: D.lat, lon: D.lon, h: D.h, agl: D.agl },
      attitude: { heading: D.headingDeg, pitch: D.pitchDeg, roll: D.rollDeg },
      speeds: { air: Math.hypot(D.groundMs, D.climbMs), ground: D.groundMs, climb: D.climbMs },
      onGround: D.onGround,
      throttle: D.throttle,
      fuel: { frac: left, kg: 0 },
      autopilot: D.altHold?.flying ? "althold" : D.photo ? (D.photo.holdingPlace ? "hold" : D.photo.mode) : D.flying,
    };
    return { blocks: { ...NO_BLOCKS, drone: block }, own };
  }
}
