// Simulator adapter for the Linux On-Board Computer (OBC) — bridges live __bh / engine state
// (WGS84 geodesy, ground relief AGL, flight/air state, orbital elements, Kerr time dilation,
// controls, autopilot, voice) to `ObcRuntime`.

import type { Speech } from "../audio/voice";
import { warpFactor } from "../clock";
import type { CameraController } from "../controls";
import { droneApi } from "../drone/api";
import { fleet } from "../fleet";
import type { GameTools } from "../game/tools";
import type { Settings } from "../settings";
import type { Simulation } from "../sim";
import { geoidDeg } from "../system/geoid-grid";
import { bodyFixedOf, heightOverGround } from "../system/our-surface";
import { M_SECONDS } from "../system/solar";
import { unitsFor } from "../ui/unitsys";
import { C_MPS, M_METRES } from "../units";
import { isAircraft, type VesselId } from "../vessels";
import type { Tool } from "../ai/agent";
import { checkArgs } from "../ai/tool-schema";
import type { GuestCredit } from "./ai-credit";
import { type Activity, ObcAuthority } from "./authority";
import { guestRefusal } from "./bh-rpc";
import type { ObcHostAdapter } from "./bridge";
import { craftOf, craftSheet, modeCall, type ObcOrder, orderCall } from "./craft";
import { CraftTelemetry, NO_BLOCKS, type OwnFlight } from "./craft-telemetry";
import type { ObcCommand, ObcCommandResult, ObcTelemetry } from "./types";

export interface SimObcDeps {
  camera: CameraController;
  sim: Simulation;
  settings: Settings;
  tools: GameTools;
  voice: Speech;
  isFrozen: () => boolean;
  lastDt: () => number;
  /** the game's tools (TARS's): an order of the craft is one of them asked */
  gameTools: () => Tool[];
  /** the player's OpenRouter credit, as its programs may spend it */
  credit?: GuestCredit;
}

/** What the player does now, for the computer: it commands a craft he flies, no other. */
export function activityOf(c: Pick<CameraController, "piloting" | "spectating" | "character" | "puppet">): Activity {
  // (on foot first: the walker's own eye is a spectator's to the camera)
  if (c.character.active) return "foot";
  if (c.spectating) return "spectator";
  // (carried where another flies — a room's player ridden or followed —, or his own craft left to fall: an order would arm his own
  // autopilots for the moment he has it back)
  if (c.piloting && c.puppet) return "passenger";
  return c.piloting ? "flight" : "free";
}

/** Whether the aircraft's autopilot flies it, or will at the end of its automatic take-off. */
const apFlies = (c: CameraController): boolean =>
  fleet.active === "a320" ? !!c.a320Fmgc?.ap : !!c.rwyRun || c.jetModes.alt !== null || c.jetModes.hdg !== null;

const R2D = 180 / Math.PI;
const fin = (x: unknown, d = 0): number => (typeof x === "number" && Number.isFinite(x) ? x : d);

/** Convert `camera.attitudeNow()` radians (`{ heading, pitch, bank }`) to aviation degrees matching `src/a320/du/data.ts`. */
export function radAttitudeToDeg(att: { heading?: number; pitch?: number; bank?: number } | null | undefined): {
  heading_deg: number;
  pitch_deg: number;
  roll_deg: number;
} {
  const rawHdg = fin(att?.heading, 0) * R2D;
  const heading_deg = ((rawHdg % 360) + 360) % 360;
  const pitch_deg = Math.max(-90, Math.min(90, fin(att?.pitch, 0) * R2D));
  const roll_deg = Math.max(-180, Math.min(180, fin(att?.bank, 0) * R2D));
  return { heading_deg, pitch_deg, roll_deg };
}

/** What a tool answered, as one line: its words, what the game said with it (game-tools.ts act: `{ result, game }`). */
export function answerOf(r: unknown): string {
  const o = r && typeof r === "object" ? (r as { result?: unknown; game?: unknown }) : null;
  const said = Array.isArray(o?.game) ? o.game.map(String) : [];
  const own = said.length ? o!.result : r;
  const text = typeof own === "string" ? own : (JSON.stringify(own) ?? "done");
  return [...(said.length && text === "done" ? [] : [text]), ...said].join(" · ").slice(0, 400);
}

export function createSimObcAdapter(d: SimObcDeps): ObcHostAdapter {
  let stickTimer: ReturnType<typeof setTimeout> | null = null;
  const own = new CraftTelemetry(d.camera);
  const authority = new ObcAuthority();
  const stickOff = () => {
    if (stickTimer) clearTimeout(stickTimer);
    stickTimer = null;
    const S = d.camera.computerStick;
    S.vessel = null;
    S.pitch = S.roll = S.yaw = 0;
  };
  /** One of the game's tools asked, its answer as a command's. */
  const ask = async (call: { tool: string; args: ObcOrder["args"] } | string): Promise<ObcCommandResult> => {
    if (typeof call === "string") return { ok: false, msg: call };
    const tool = d.gameTools().find((t) => t.name === call.tool);
    if (!tool) return { ok: false, msg: `no tool "${call.tool}"` };
    const chk = checkArgs(tool, call.args);
    if (!chk.ok) return { ok: false, msg: chk.error };
    const why = guestRefusal(tool, chk.args);
    if (why) return { ok: false, msg: why };
    const D = call.tool === "drone" && call.args.action === "arm" && call.args.on === true ? droneApi(d.camera).state() : null;
    const grounded = !!D && !D.armed && D.armingDisabled.length > 0;
    try {
      const r = await tool.run(chk.args, new AbortController().signal);
      // (an autopilot asked for that the aircraft refused — too low, just off the ground —, a drone that will not arm yet: its words,
      // and no for an answer)
      const refused = (call.tool === "jet_autopilot" && call.args?.ap === true && !apFlies(d.camera)) || grounded;
      return { ok: !refused, msg: answerOf(r) };
    } catch (e) {
      return { ok: false, msg: e instanceof Error ? e.message : String(e) };
    }
  };

  return {
    sampleTelemetry(): ObcTelemetry {
      const { camera, sim, settings, tools } = d;
      const vesselId: VesselId = fleet.active ?? "ranger";
      const aircraft = isAircraft(vesselId);
      const st = tools.status();
      const geo = camera.geoNow?.() ?? null;
      const att = camera.attitudeNow?.() ?? null;
      const info = camera.piloting ? camera.flightInfo() : null;
      const af = (camera as unknown as { airFlight?: { last?: Record<string, unknown> } }).airFlight?.last ?? null;
      const pilot = camera.pilot;
      const body = String(st?.soi ?? "earth");

      const latDeg = fin(geo?.lat, 0);
      const lonDeg = fin(geo?.lon, 0);
      const altMsl = fin(geo?.alt, st ? st.altKm * 1000 : 0);
      let heightEllipsoid = altMsl;
      let agl = fin((info?.surface as { alt?: number } | undefined)?.alt, altMsl);

      if (body === "earth" && Number.isFinite(latDeg) && Number.isFinite(lonDeg)) {
        const geoid = geoidDeg(latDeg, lonDeg);
        heightEllipsoid = altMsl + geoid;
        try {
          const bf = bodyFixedOf("earth", latDeg, lonDeg, heightEllipsoid);
          const hog = heightOverGround("earth", bf);
          if (Number.isFinite(hog)) agl = hog;
        } catch {
          // keep surface fallback
        }
      }

      const dtauDt = fin((info as { dtau?: number } | null)?.dtau, 1);
      const properTime = fin((pilot as unknown as { properTime?: number })?.properTime, sim.time * M_SECONDS);
      const frozen = d.isFrozen() || !settings.animate;

      const orb = st?.orbit
        ? {
            body,
            apoapsis_m: fin(st.orbit.apKm, 0) * 1000,
            periapsis_m: fin(st.orbit.peKm, 0) * 1000,
            semi_major_m: fin(st.orbit.aKm, 0) * 1000,
            eccentricity: fin(st.orbit.ecc, 0),
            inclination_deg: fin(st.orbit.incDeg, 0),
            period_s: fin(st.orbit.period, 0),
            speed_mps: fin(st.speed, 0),
            altitude_m: fin(st.altKm, 0) * 1000,
          }
        : null;

      const rwyRaw = camera.runwayView?.() ?? null;
      const runway = rwyRaw
        ? {
            ident: String(rwyRaw.des ?? rwyRaw.rwy ?? rwyRaw.name ?? "RWY"),
            name: String(rwyRaw.name ?? ""),
            dist_m: fin(Math.hypot(rwyRaw.along, rwyRaw.across), 0),
            loc_deg: fin(Math.atan2(rwyRaw.across, Math.max(1, Math.abs(rwyRaw.along))) * R2D, 0),
            gs_deg: fin((rwyRaw.gam ?? 0) - (rwyRaw.gRef ?? 0), 0),
            elev_m: fin((rwyRaw.hp ?? rwyRaw.agl) - rwyRaw.agl, 0),
          }
        : null;

      const fuelFrac = fin((info?.engine as { fuel?: { fraction?: number } } | undefined)?.fuel?.fraction, 1);
      const fuelKg = typeof (af as { fuel?: number } | null)?.fuel === "number" ? fin((af as { fuel?: number }).fuel, 0) : null;

      const attObj = att as { heading?: number; pitch?: number; bank?: number } | null;
      const activity = activityOf(camera);
      // (the craft's own block; and what a helicopter's or a drone's own flight says better than the camera's)
      // (carried in a craft he does not fly: his own one's figures would be false — its place and speed alone are told)
      const flies = camera.piloting && !camera.puppet;
      const { blocks, own: O } = flies ? own.sample(vesselId) : { blocks: NO_BLOCKS, own: {} as OwnFlight };
      const onGround = Boolean(O.onGround ?? af?.onGround ?? (info?.surface as { landed?: boolean } | undefined)?.landed);
      const seaH = O.position ? O.position.h - (body === "earth" ? geoidDeg(O.position.lat, O.position.lon) : 0) : 0;

      return {
        v: 1,
        wall_ms: Date.now(),
        sim_time_s: fin(sim.time * M_SECONDS, 0),
        sim_dt: frozen ? 0 : fin(d.lastDt(), 0),
        warp: fin(warpFactor(settings), 1),
        frozen,
        dtau_dt: dtauDt,
        proper_time_s: properTime,
        vessel_id: vesselId,
        vessel_kind: camera.piloting ? (craftOf(vesselId)?.kind ?? (aircraft ? "aircraft" : "spacecraft")) : "free",
        activity,
        commands: activity === "flight" && !authority.isCut(),
        body,
        units: unitsFor(settings).sys,
        position: O.position
          ? {
              lat_deg: O.position.lat,
              lon_deg: O.position.lon,
              height_ellipsoid_m: O.position.h,
              altitude_msl_m: seaH,
              height_over_ground_m: O.position.agl ?? agl,
            }
          : {
              lat_deg: latDeg,
              lon_deg: lonDeg,
              height_ellipsoid_m: heightEllipsoid,
              altitude_msl_m: altMsl,
              height_over_ground_m: agl,
            },
        attitude: O.attitude
          ? { heading_deg: O.attitude.heading, pitch_deg: O.attitude.pitch, roll_deg: O.attitude.roll }
          : radAttitudeToDeg(attObj),
        flight: {
          true_airspeed_mps: fin(O.speeds?.air ?? af?.tas ?? (info?.air as { speed?: number } | undefined)?.speed ?? orb?.speed_mps, 0),
          ground_speed_mps: fin(O.speeds?.ground ?? af?.gs ?? geo?.gs ?? (info?.surface as { vHor?: number } | undefined)?.vHor, 0),
          vertical_speed_mps: fin(O.speeds?.climb ?? af?.vs ?? geo?.vs ?? (info?.surface as { vVert?: number } | undefined)?.vVert, 0),
          mach: fin(af?.mach, 0),
          dynamic_pressure_pa: fin(af?.q ?? (info?.air as { q?: number } | undefined)?.q, 0),
          alpha_deg: fin(af?.alpha ?? (info?.air as { alpha?: number } | undefined)?.alpha, 0) * (af ? R2D : 1),
          beta_deg: fin(af?.beta ?? (info?.air as { beta?: number } | undefined)?.beta, 0) * (af ? R2D : 1),
          // (a spacecraft out of the air, off the ground: weightless but for its engines)
          g_load:
            camera.piloting && craftOf(vesselId)?.kind === "spacecraft" && !onGround && fin(af?.q, 0) < 1
              ? (fin(info?.accel, 0) * C_MPS * C_MPS) / M_METRES / 9.80665
              : fin(af?.g ?? (info as { g?: number } | null)?.g, 1),
          stalled: Boolean(af?.stalled ?? (info?.air as { stalled?: boolean } | undefined)?.stalled),
          on_ground: onGround,
          hull_temp_k: fin((info as { heatK?: number } | null)?.heatK, 288),
        },
        orbit: orb,
        systems: {
          throttle: fin(O.throttle ?? pilot.throttle, 0),
          fuel_frac: O.fuel?.frac ?? fuelFrac,
          fuel_kg: O.fuel?.kg ?? fuelKg,
          gear: fin(camera.gearExt, 0),
          flaps: fin(camera.airFlight?.cfg.flaps, 0),
          sas: Boolean(pilot.sas),
          autopilot: O.autopilot ?? String(pilot.auto ?? "none"),
          hold: String(pilot.hold ?? "none"),
          rcs_mode: String((camera as unknown as { rcsMode?: string }).rcsMode ?? "rotate"),
        },
        nav: {
          target: st?.target?.name ?? null,
          runway,
        },
        ...blocks,
      };
    },

    executeCommand(cmd: ObcCommand): ObcCommandResult | Promise<ObcCommandResult> {
      const { camera, voice } = d;
      const no = (msg: string): ObcCommandResult => ({ ok: false, msg });
      switch (cmd.kind) {
        case "ping":
          return { ok: true, msg: "pong", ...(cmd.id !== undefined ? { id: cmd.id } : {}) };
        case "say":
          voice.say({ text: cmd.text, speaker: "tars", priority: 2 });
          return { ok: true, msg: "spoken" };
      }
      const why = authority.refusal(activityOf(camera));
      if (why) return no(why);
      const vessel = fleet.active;
      const craft = craftOf(vessel);
      if (!craft) return no(`no on-board computer for ${vessel}`);
      switch (cmd.kind) {
        case "order":
          return ask(orderCall(vessel, cmd.id, cmd.value));
        case "autopilot":
        case "hold":
          return ask(modeCall(vessel, cmd.kind, cmd.mode));
        case "throttle":
          if (craft.stick !== true) return no(craft.stick);
          camera.pilot.throttle = cmd.value;
          return { ok: true, msg: `throttle=${cmd.value.toFixed(2)}` };
        case "stick": {
          if (craft.stick !== true) return no(craft.stick);
          const S = camera.computerStick;
          S.vessel = vessel;
          if (cmd.pitch !== undefined) S.pitch = cmd.pitch;
          if (cmd.roll !== undefined) S.roll = cmd.roll;
          if (cmd.yaw !== undefined) S.yaw = cmd.yaw;
          if (stickTimer) clearTimeout(stickTimer);
          stickTimer = setTimeout(stickOff, cmd.duration_ms ?? 200);
          return { ok: true, msg: "stick applied" };
        }
        case "sas":
          if (craft.kind !== "spacecraft") return no(`${craft.name}: no SAS`);
          camera.pilot.sas = cmd.on;
          return { ok: true, msg: `sas=${cmd.on}` };
        case "gear":
          if (craft.kind === "helicopter" || craft.kind === "drone") return no(`${craft.name}: no retractable gear`);
          camera.gearInit = true;
          camera.gearDown = cmd.down;
          return { ok: true, msg: `gear=${cmd.down ? "down" : "up"}` };
        case "flaps": {
          if (craft.kind !== "aircraft") return no(`${craft.name}: no flaps`);
          const v = Math.max(0, Math.min(1, cmd.value));
          camera.airFlight.cfg.flaps = v;
          return { ok: true, msg: `flaps=${v.toFixed(2)}` };
        }
      }
    },

    craft: () => craftSheet(fleet.active),
    guestRefusal: () => authority.refusal("flight", false),
    pilotTakes() {
      stickOff();
      return authority.take();
    },
    pilotGives: () => authority.give(),
    credit: d.credit,
  };
}
