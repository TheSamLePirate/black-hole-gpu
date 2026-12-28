// Each craft's pages on the panel, and what its pads do (docs/PLAN-PUPITRE-CPX.md §3): one line a craft, and TypeScript asks for it — a new
// craft (vessels.ts VesselId) does not compile without its own. A page is a drawing of the figures and an action: adding one never touches
// the board. Pure (tests/pupitre-pages.test.ts).
import type { VesselId } from "../vessels";
import { beat, C, type Paint, type Rgb, until } from "./draw";
import type { Act, Do, Page, View } from "./view";

const key = (k: Extract<Do, { key: unknown }>["key"], arg?: string): Do => (arg ? { key: k, arg } : { key: k });
const tool = (name: string, args: Extract<Do, { tool: unknown }>["args"]): Do => ({ tool: name, args });
const act = (fr: string, en: string, d: Do, seen: Act["seen"], more: Partial<Act> = {}): Act => ({
  name: { fr, en },
  do: d,
  seen,
  ...more,
});
const page = (id: string, fr: string, en: string, a: Act, draw: Page["draw"], more: Partial<Page> = {}): Page => ({
  ...{ id, name: { fr, en }, a, draw },
  ...more,
});
const turn = (deg: number) => ((deg % 360) + 360) % 360;
/** −180…180: how far to turn from b to a */
const toward = (a: number, b: number) => turn(a - b + 180) - 180;

// ---- the figures drawn alike in several craft
const horizon = (p: Paint, v: View) => p.horizon(v.t.attitude.pitch_deg, v.t.attitude.roll_deg);
/** the gear's three greens at the bottom, amber while it moves */
const gearLamps = (p: Paint, v: View) => {
  const g = v.t.systems.gear;
  if (g <= 0) return;
  for (const i of [4, 5]) p.mix(i, g >= 1 ? C.green : C.amber);
};
/** the runway's axis and path as a direction to correct; none in view: the way it lies, the track */
const approach = (p: Paint, v: View) => {
  const R = v.t.nav.runway;
  if (!R) p.all(C.blue, 0.12 + 0.12 * beat(v.now, 0.4));
  // (where the path is, seen from the seat: off to the left of the axis, the way back is to the right)
  else p.offset(-R.loc_deg / 2.5, -R.gs_deg / 1.2, Math.abs(R.loc_deg) > 2 || Math.abs(R.gs_deg) > 1 ? C.amber : C.white);
  gearLamps(p, v);
};
/** the climb as a needle of the dial: noon level, right of it up */
const climb = (p: Paint, v: View, most: number, c: Rgb = C.white) =>
  p.toward(Math.max(-150, Math.min(150, (150 * v.t.flight.vertical_speed_mps) / most)) - 90, c);
const attitude = (p: Paint, v: View) => {
  horizon(p, v);
  if (v.t.systems.hold !== "none" || v.t.systems.sas) p.toward(0, v.t.systems.hold === "none" ? C.white : C.green, 0.8, 30);
};
/** where the craft is between the lowest and the highest of its orbit: up the right side, down the left */
const orbit = (p: Paint, v: View) => {
  const O = v.t.orbit;
  if (!O) return p.all(C.blue, 0.1);
  p.all(C.blue, 0.12);
  // (it goes through the ground: the bottom says so)
  if (O.periapsis_m < 0) for (const i of [4, 5]) p.mix(i, C.amber, 0.6);
  const span = O.apoapsis_m - O.periapsis_m;
  const up = v.t.flight.vertical_speed_mps >= 0 ? 1 : -1;
  if (!(O.eccentricity < 1)) return p.toward(90 * up, C.white);
  const f = span > 1000 ? Math.min(Math.max((O.altitude_m - O.periapsis_m) / span, 0), 1) : 0.5;
  p.toward(up * (180 - 180 * f), O.eccentricity < 0.01 ? C.green : C.white);
};
const powerFuel = (p: Paint, v: View) => {
  p.half("left", v.t.systems.throttle, C.white);
  p.half("right", v.t.systems.fuel_frac, v.t.systems.fuel_frac < 0.15 ? C.amber : C.green);
};
/** the descent: the height on the left by its logarithm, the sink on the right, amber when it is too fast for the height */
const descent = (p: Paint, v: View) => {
  const h = Math.max(v.t.position.height_over_ground_m, 0);
  const sink = Math.max(-v.t.flight.vertical_speed_mps, 0);
  p.half("left", Math.log10(1 + h) / 5, C.blue);
  p.half("right", sink / 60, sink > 3 + h / 12 ? C.amber : C.green);
  gearLamps(p, v);
};
const board = (p: Paint, v: View) => {
  const S = v.t.space;
  if (!S) return p.all(C.blue, 0.1);
  p.half("left", S.battery_frac, S.battery_frac < 0.25 ? C.amber : C.green);
  p.half("right", S.oxygen_h === null ? 1 : S.oxygen_h / 72, S.oxygen_h !== null && S.oxygen_h < 12 ? C.amber : C.blue);
  if (S.failures) for (const i of [0, 9]) p.mix(i, C.amber, 0.3 + 0.7 * beat(v.now, 1));
};
/** the drift over the ground, as a point one brings back to the middle */
const drift = (p: Paint, right: number, ahead: number, most: number) => p.offset(right / most, ahead / most, C.white);

// ---- the actions several craft share
const GEAR = act("Train", "Gear", key("gear"), (v) => v.t.systems.gear);
const LIGHTS = act("Phares", "Landing lights", { cockpit: "landingLights" }, (v) => v.lights);
const BRAKE = act("Aérofrein", "Air brake", key("airBrake"), (v) => v.airBrake);
const FLAPS = act("Volets", "Flaps", key("flaps"), (v) => v.t.systems.flaps);
const SAS = act("SAS", "SAS", key("sas"), (v) => v.t.systems.sas);
const CIRC = act("Circulariser", "Round the orbit", key("auto", "circularize"), (v) => v.t.systems.autopilot);
const RCS = act("Mode RCS", "RCS mode", key("spaceSystem", "rcsMode"), (v) => v.t.systems.rcs_mode);
const NODE = act(
  ...(["Poussée prévue", "Planned burn"] as const),
  tool("autopilot", () => ({ mode: "node" })),
  (v) => v.t.systems.autopilot,
);
const throttle = (d: number): Act =>
  act(
    d < 0 ? "Moins de gaz" : "Plus de gaz",
    d < 0 ? "Less thrust" : "More thrust",
    tool("controls", (v) => ({ throttle: Math.min(Math.max(Math.round((v.t.systems.throttle + d) * 100) / 100, 0), 1) })),
    (v) => v.t.systems.throttle,
  );
const THROTTLE = { less: throttle(-0.05), more: throttle(0.05) };
/** an aircraft's selected heading, five degrees a touch */
const planeHeading = (v: View) => v.t.airliner?.heading_deg ?? v.t.jet?.ap_heading_deg ?? null;
const heading = (d: number): Act =>
  act(
    d < 0 ? "Cap à gauche" : "Cap à droite",
    d < 0 ? "Heading left" : "Heading right",
    tool("jet_autopilot", (v) => ({ hdgDeg: turn(Math.round((planeHeading(v) ?? v.t.attitude.heading_deg) / 5) * 5 + d) })),
    planeHeading,
  );
const HEADING = { less: heading(-5), more: heading(5) };
const AP = act("Pilote automatique", "Autopilot", key("jetSystem", "ap"), (v) => v.t.airliner?.ap ?? v.t.jet?.ap_alt_m ?? null);
const ATHR = act(
  ...(["Automanette", "Autothrottle"] as const),
  key("jetSystem", "athr"),
  (v) => v.t.airliner?.autothrust ?? v.t.jet?.ap_speed_mps ?? null,
);
/** the selected heading over a horizon */
const bug = (p: Paint, v: View) => {
  const h = planeHeading(v);
  if (h !== null) p.toward(toward(h, v.t.attitude.heading_deg), C.white, 0.85, 30);
};

export interface CraftLine {
  /** in the order B turns them */
  pages: (v: View) => readonly Page[];
  /** every set of pages it has, for the settings and the tests */
  sets: readonly (readonly Page[])[];
  pads: { A1: Act; A2: Act; A3: Act; A4: Act };
}
const line = (pages: readonly Page[], pads: CraftLine["pads"]): CraftLine => ({ pages: () => pages, sets: [pages], pads });

const F35 = line(
  [
    page("horizon", "Horizon", "Horizon", AP, (p, v) => (horizon(p, v), bug(p, v)), HEADING),
    page(
      ...(["thrust", "Poussée", "Thrust", ATHR] as const),
      (p, v) => p.gauge(v.t.systems.throttle, (v.t.jet?.afterburner ?? 0) > 0.05 ? (at) => (at < 0.7 ? C.white : C.amber) : C.white),
      THROTTLE,
    ),
    page(...(["load", "Incidence et G", "Angle of attack and G"] as const), BRAKE, (p, v) => {
      const most = v.t.jet?.g_limit ?? 9;
      p.half("left", v.t.flight.alpha_deg / 50, until(0.6));
      p.half("right", v.t.flight.g_load / most, until(0.85, C.blue));
    }),
    page("final", "Finale", "Final", GEAR, approach),
    page(
      ...(["combat", "Combat", "Combat"] as const),
      act("Leurres", "Countermeasures", key("combat", "cm"), (v) => v.t.jet?.stores),
      (p, v) => {
        const J = v.t.jet;
        p.all(J?.armed ? C.blue : C.dim, 0.25);
        // (a lock closes the ring; its missing part says no)
        if (J?.lock) p.all(C.green, 0.55 + 0.25 * beat(v.now, 1));
        else p.toward((v.now * 90) % 360, C.white, 0.6);
        if (J?.damage) for (const i of [4, 5]) p.mix(i, C.amber, Math.min(1, 0.3 + J.damage));
      },
    ),
  ],
  { A1: GEAR, A2: FLAPS, A3: LIGHTS, A4: BRAKE },
);

const A320 = line(
  [
    page("horizon", "Horizon", "Horizon", AP, (p, v) => (horizon(p, v), bug(p, v)), HEADING),
    page(
      ...(["thrust", "Poussée", "Thrust", ATHR] as const),
      (p, v) => {
        // (its two engines: a half each)
        for (const s of ["left", "right"] as const) p.half(s, v.t.systems.throttle, until(0.9, C.white));
      },
      THROTTLE,
    ),
    page(
      ...(["fcu", "Cap du FCU", "FCU heading"] as const),
      act("Suivre le plan", "Follow the plan", key("jetSystem", "nav"), (v) => v.t.airliner?.heading_managed),
      (p, v) => {
        p.all(v.t.airliner?.heading_managed ? C.green : C.blue, 0.14);
        const h = v.t.airliner?.heading_deg ?? null;
        p.toward(0, C.white, 0.5, 26);
        if (h !== null) p.toward(toward(h, v.t.attitude.heading_deg), v.t.airliner?.heading_managed ? C.green : C.blue);
      },
      HEADING,
    ),
    page("final", "Finale", "Final", GEAR, approach),
    page(
      ...(["ground", "Sol", "Ground"] as const),
      act(
        "Frein de parc",
        "Parking brake",
        tool("controls", (v) => ({ parkBrake: !v.t.airliner?.parking_brake })),
        (v) => v.t.airliner?.parking_brake,
      ),
      (p, v) => {
        const A = v.t.airliner;
        p.half("left", (A?.flap_lever ?? 0) / 4, C.blue);
        p.half("right", A?.speed_brake_frac ?? 0, C.white);
        if (A?.parking_brake) for (const i of [4, 5]) p.mix(i, C.amber);
        else gearLamps(p, v);
      },
    ),
  ],
  { A1: GEAR, A2: FLAPS, A3: LIGHTS, A4: BRAKE },
);

// ---- the two helicopters: what their crews look at, the second engine and the doors the H145's
const RECOVER = act(
  "Stationnaire",
  "Hover",
  key("sas"),
  (v) => `${v.t.helicopter?.mode} ${v.t.helicopter?.hold_place} ${v.t.helicopter?.going_to}`,
);
const HAP = act("Pilote automatique", "Autopilot", key("jetSystem", "ap"), (v) => v.t.systems.autopilot);
const HALT = act(
  ...(["Tenir l'altitude", "Hold the altitude"] as const),
  tool(
    "helicopter",
    (v): Record<string, string | number | boolean> =>
      v.t.helicopter?.ap_altitude_m === null
        ? { action: "ap", alt: Math.round(v.t.position.altitude_msl_m) }
        : { action: "ap", release: true },
  ),
  (v) => v.t.helicopter?.ap_altitude_m,
);
const HOOK = act("Crochet", "Hook", key("flaps"), (v) => v.t.helicopter?.load);
const SEARCH = act("Projecteur", "Searchlight", key("antigrav"), (v) => v.t.helicopter?.searchlight);
const height = (d: number): Act =>
  act(
    d < 0 ? "Plus bas" : "Plus haut",
    d < 0 ? "Lower" : "Higher",
    tool("helicopter", (v) => ({
      action: "ap",
      crht: Math.min(Math.max(Math.round((v.t.helicopter?.ap_height_m ?? v.t.position.height_over_ground_m) / 5) * 5 + d, 5), 600),
    })),
    (v) => v.t.helicopter?.ap_height_m,
  );
const heliPages = (twin: boolean): Page[] => [
  page("drift", "Dérive au sol", "Drift over the ground", RECOVER, (p, v) => {
    const H = v.t.helicopter;
    drift(p, H?.right_mps ?? 0, H?.ahead_mps ?? 0, 12);
    if (H?.hold_place) for (const i of [0, 9]) p.mix(i, C.green);
  }),
  page("rotor", "Rotor et couple", "Rotor and torque", HAP, (p, v) => {
    const H = v.t.helicopter;
    if (!H) return;
    if (twin) {
      p.half("left", H.torque_1 / 1.1, until(0.9));
      p.half("right", (H.torque_2 ?? 0) / 1.1, until(0.9));
    } else p.gauge(H.torque_1 / 1.1, until(0.9));
    // (the rotor out of its range — a hundredth is much —: the top says so)
    if (H.rotor_frac > 0.05) for (const i of [0, 9]) p.mix(i, H.rotor_frac < 0.95 || H.rotor_frac > 1.06 ? C.amber : C.white, 0.8);
  }),
  page("horizon", "Horizon et vario", "Horizon and climb", HALT, (p, v) => (horizon(p, v), climb(p, v, 10))),
  page("cable", "Câble", "Cable", HOOK, (p, v) => {
    const H = v.t.helicopter;
    if (!H?.load) return p.all(C.blue, 0.1 + 0.1 * beat(v.now, 0.4));
    p.half("left", H.load_pull_n / 9.81 / 900, until(0.85));
    p.half("right", H.cable_m / 50, C.white);
  }),
  page(
    ...(["height", "Hauteur radio", "Radio height", SEARCH] as const),
    (p, v) => {
      const H = v.t.helicopter;
      const h = H?.radio_altitude_m ?? v.t.position.height_over_ground_m;
      p.gauge(Math.log10(1 + Math.max(h, 0)) / 3, C.blue);
      if ((H?.vortex_ring ?? 0) > 0.2) for (const i of [4, 5]) p.mix(i, C.amber, 0.4 + 0.6 * beat(v.now, 2));
      if (H?.searchlight) p.mix(0, C.white);
    },
    { less: height(-5), more: height(5) },
  ),
];
const FLOATS = act("Flotteurs", "Floats", key("airBrake"), (v) => v.t.helicopter?.floats);
const H145 = line(heliPages(true), {
  A1: act("Treuil", "Hoist", key("gear"), (v) => `${v.t.helicopter?.load_from} ${v.t.helicopter?.cable_m}`),
  A2: act("Portes", "Doors", key("jetSystem", "stovl"), (v) => v.t.helicopter?.doors),
  A3: SEARCH,
  A4: HOOK,
});
const EC130 = line(heliPages(false), {
  A1: FLOATS,
  A2: act(
    "Décoller, se poser",
    "Take off, land",
    tool("helicopter", (v) => ({ action: v.t.flight.on_ground ? "takeoff" : "land" })),
    (v) => v.t.helicopter?.going_phase,
  ),
  A3: SEARCH,
  A4: HOOK,
});

// ---- the spacecraft
const spacePages = (mid: readonly Page[]): Page[] => [
  page("attitude", "Attitude", "Attitude", SAS, attitude),
  page("orbit", "Orbite", "Orbit", CIRC, orbit),
  ...mid,
  page("board", "Bord", "Aboard", RCS, board),
];
const THRUST = page("thrust", "Poussée et carburant", "Thrust and propellant", NODE, powerFuel, THROTTLE);
const LAND = act("Se poser", "Land", key("auto", "land"), (v) => v.t.systems.autopilot);
const PROGRADE = act("Nez sur la marche", "Nose along the way", key("hold", "prograde"), (v) => v.t.systems.hold);
const FLIGHT_MODE = act("Loi de vol", "Flight law", key("flightMode"), (v) => v.law);
const RANGER = line(spacePages([THRUST, page("descent", "Descente", "Descent", GEAR, descent)]), {
  A1: GEAR,
  A2: FLIGHT_MODE,
  A3: LIGHTS,
  A4: BRAKE,
});
const LANDER = line(spacePages([THRUST, page("descent", "Descente", "Descent", LAND, descent)]), {
  A1: GEAR,
  A2: PROGRADE,
  A3: LIGHTS,
  A4: act("Nez contre la marche", "Nose against the way", key("hold", "retrograde"), (v) => v.t.systems.hold),
});
const ring = (d: -1 | 1): Act =>
  act(
    d < 0 ? "Anneau moins vite" : "Anneau plus vite",
    d < 0 ? "Ring slower" : "Ring faster",
    key("spaceSystem", d < 0 ? "ringDown" : "ringUp"),
    (v) => v.t.space?.ring_rpm,
  );
const DOCK = act("Amarrer", "Dock", key("auto", "dock"), (v) => v.t.systems.autopilot);
const ENDURANCE = line(
  spacePages([
    page(
      ...(["ring", "L'anneau", "The ring", ring(1)] as const),
      (p, v) => {
        // (twelve modules seen from its axis, at a tenth of its real turn: 5,6 rpm would be a blur of nothing)
        const rpm = v.t.space?.ring_rpm ?? 0;
        const a = v.now * rpm * 0.6 * 6;
        p.all(C.blue, 0.1);
        for (const k of [0, 180]) p.toward(a + k, C.white, 0.9, 30);
      },
      { less: ring(-1), more: ring(1) },
    ),
    page("docking", "Amarrage", "Docking", DOCK, (p, v) => {
      if (v.t.space?.docked_to) return p.all(C.green, 0.5);
      p.all(C.blue, 0.1);
      p.toward(-v.t.attitude.roll_deg, C.white, 0.8);
    }),
  ]),
  { A1: DOCK, A2: PROGRADE, A3: LIGHTS, A4: NODE },
);

// ---- the Space Shuttle
const COUNT = act(
  ...(["Compte à rebours", "Countdown"] as const),
  tool("launch_pad", (v) => {
    const S = v.t.shuttle;
    if (S?.phase !== "pad") return null;
    return { action: S.count_held ? "resume" : S.count_running ? "hold" : "start" };
  }),
  (v) => `${v.t.shuttle?.count_running} ${v.t.shuttle?.count_held}`,
);
const VIEW = act("Vue suivante", "Next view", key("mount"), (v) => v.mount, { safe: true });
const BAY = act(
  ...(["Portes de la soute", "Payload bay doors"] as const),
  tool("controls", (v) => ({ payloadBay: !v.t.shuttle?.bay_doors_open })),
  (v) => v.t.shuttle?.bay_doors_open,
);
const DAPS = ["auto", "inrtl", "lvlh", "free"];
const DAP = act(
  ...(["Pilote orbital", "Orbital autopilot"] as const),
  tool("controls", (v) => ({ orbitalDap: DAPS[(DAPS.indexOf(v.t.shuttle?.dap.toLowerCase() ?? "auto") + 1) % DAPS.length]! })),
  (v) => v.t.shuttle?.dap,
);
const speedBrake = (d: number): Act =>
  act(
    d < 0 ? "Aérofrein rentré" : "Aérofrein sorti",
    d < 0 ? "Speed brake in" : "Speed brake out",
    tool("controls", (v) => ({
      speedBrakeThrottle: Math.min(Math.max(Math.round((1 - (v.t.shuttle?.speed_brake_frac ?? 0) - d) * 10) / 10, 0), 1),
    })),
    (v) => v.t.shuttle?.speed_brake_frac,
  );
const SHUTTLE = line(
  [
    page("phase", "Phase du vol", "Flight phase", COUNT, (p, v) => {
      const S = v.t.shuttle;
      if (S?.phase === "pad") {
        const left = S.clock_s === null ? 540 : -S.clock_s;
        p.gauge(1 - left / 540, S.count_held ? C.amber : left < 10 ? C.white : C.green);
        if (S.count_running && left < 60) p.all(C.white, 0.35 * beat(v.now, 1));
      } else if (S?.phase === "climb" || S?.phase === "abort") p.gauge(S.tank_frac, S.phase === "abort" ? C.amber : C.white);
      else if (S?.phase === "entry" || S?.phase === "glide") horizon(p, v);
      else if (S?.phase === "orbit") orbit(p, v);
      else p.all(C.green, 0.25);
    }),
    page("climb", "Montée", "Climb", VIEW, (p, v) => {
      const S = v.t.shuttle;
      p.half("left", (S?.engine_power_pct ?? 0) / 109, C.white);
      p.half("right", S?.tank_frac ?? 0, (S?.tank_frac ?? 1) < 0.1 ? C.amber : C.green);
      if (S?.engines_out) p.mix(0, C.amber);
      // (the boosters burn: the two lights at the bottom)
      if (S?.stage && /boost|srb|first/i.test(S.stage)) for (const i of [4, 5]) p.mix(i, C.amber, 0.6);
    }),
    page("orbit", "Orbite et OMS", "Orbit and OMS", DAP, (p, v) => {
      const S = v.t.shuttle;
      p.half("left", S?.oms_left_frac ?? 0, C.green);
      p.half("right", S?.oms_right_frac ?? 0, C.green);
      for (const i of [0, 9]) p.mix(i, C.blue, 0.3 + 0.7 * (S?.rcs_fwd_frac ?? 0));
    }),
    page(
      ...(["entry", "Rentrée", "Entry"] as const),
      act("Pilote de rentrée", "Entry autopilot", key("auto", "entry"), (v) => v.t.systems.autopilot),
      (p, v) => {
        horizon(p, v);
        // (the hull hot: the ground's side glows)
        const hot = (v.t.flight.hull_temp_k - 600) / 1000;
        for (const i of [3, 4, 5, 6]) p.mix(i, C.amber, Math.min(Math.max(hot, 0), 0.9));
        for (const i of [0, 9]) p.mix(i, C.white, v.t.shuttle?.speed_brake_frac ?? 0);
      },
      { less: speedBrake(-0.1), more: speedBrake(0.1) },
    ),
    page("board", "Bord", "Aboard", BAY, (p, v) => {
      const S = v.t.shuttle;
      p.half("left", (S?.reactants_days ?? 0) / 14, C.green);
      p.half("right", (S?.hydraulics ?? 0) / 3, (S?.hydraulics ?? 3) < 3 ? C.amber : C.green);
      if (S?.bay_doors_open) for (const i of [0, 9]) p.mix(i, C.white);
    }),
  ],
  { A1: GEAR, A2: BAY, A3: act("Parachute de freinage", "Drag chute", key("flaps"), (v) => v.t.shuttle?.drag_chute), A4: BRAKE },
);

// ---- the drones: the racer's pages, the photo drone's
const drone = (args: Record<string, string | number | boolean>) => tool("drone", () => args);
const ARM = act("Armer", "Arm", key("auto", "takeoff"), (v) => v.t.drone?.armed);
const DMODE = act("Mode de vol", "Flight mode", key("flightMode"), (v) => v.t.drone?.mode);
const ALTHOLD = act("Tenir l'altitude", "Hold the altitude", key("sas"), (v) => v.t.drone?.altitude_hold);
const TURTLE = act("Mode tortue", "Turtle mode", key("gear"), (v) => v.t.drone?.flying);
const RELAUNCH = act("Recommencer", "Start again", key("jetSystem", "recover"), (v) => v.t.drone?.used_mah);
const home = (p: Paint, v: View) => {
  const D = v.t.drone;
  p.all(C.blue, 0.1);
  if (D?.home_m == null || D.home_m < 3) p.all(C.green, 0.4);
  else if (D.home_bearing_deg !== null) p.toward(D.home_bearing_deg, C.white);
  // (how far: the ring behind it)
  p.all(C.amber, Math.min(Math.max(((D?.home_m ?? 0) - 400) / 2000, 0), 0.3));
};
const pack = (p: Paint, v: View) => {
  const D = v.t.drone;
  p.gauge(v.t.systems.fuel_frac, (D?.cell_v ?? 4) < 3.5 ? C.amber : v.t.systems.fuel_frac < 0.25 ? C.amber : C.green);
};
const RACER: Page[] = [
  page("horizon", "Horizon FPV", "FPV horizon", ARM, (p, v) => {
    horizon(p, v);
    if (!v.t.drone?.armed) p.all(C.dim, 0.7);
  }),
  page("pack", "Batterie", "Battery", DMODE, pack),
  page("motors", "Quatre moteurs", "Four motors", TURTLE, (p, v) => {
    const D = v.t.drone;
    if (!D) return;
    // (Betaflight's order: 1 back right, 2 front right, 3 back left, 4 front left)
    const at: [number, readonly number[]][] = [
      [D.motor_1_rpm, [5, 6]],
      [D.motor_2_rpm, [8, 9]],
      [D.motor_3_rpm, [3, 4]],
      [D.motor_4_rpm, [0, 1]],
    ];
    for (const [rpm, lights] of at) for (const i of lights) p.mix(i, rpm > 30_000 ? C.amber : C.white, 0.08 + rpm / 34_000);
    if (D.worst_prop < 0.9) for (const i of [2, 7]) p.mix(i, C.amber);
  }),
  page("race", "Course", "Race", RELAUNCH, (p, v) => {
    if (!v.t.drone?.race) return p.all(C.blue, 0.1 + 0.15 * beat(v.now, 0.5));
    p.toward((v.now * 120) % 360, C.white);
    p.all(C.green, 0.15);
  }),
  page("home", "Maison", "Home", ALTHOLD, home),
];
const gimbal = (d: number): Act =>
  act(
    d < 0 ? "Nacelle vers le bas" : "Nacelle vers le haut",
    d < 0 ? "Gimbal down" : "Gimbal up",
    tool("drone", (v) => ({ action: "gimbal", deg: Math.min(Math.max(Math.round(v.t.drone?.gimbal_deg ?? 0) + d, -90), 60) })),
    (v) => v.t.drone?.gimbal_deg,
  );
const GIMBAL0 = act("Nacelle à zéro", "Gimbal level", drone({ action: "gimbal", deg: 0 }), (v) => v.t.drone?.gimbal_deg);
const PHOTO: Page[] = [
  page("horizon", "Horizon", "Horizon", ARM, RACER[0]!.draw),
  page("pack", "Batterie", "Battery", DMODE, pack),
  page(
    ...(["gimbal", "Nacelle", "Gimbal", GIMBAL0] as const),
    (p, v) => {
      p.all(C.blue, 0.1);
      p.toward(90 - (v.t.drone?.gimbal_deg ?? 0), C.white);
    },
    { less: gimbal(-5), more: gimbal(5) },
  ),
  page("home", "Maison", "Home", RELAUNCH, home),
  page("drift", "Dérive", "Drift", ALTHOLD, (p, v) => {
    p.gauge(v.t.flight.ground_speed_mps / 20, C.white);
    climb(p, v, 8, C.blue);
  }),
];
const DRONE: CraftLine = {
  pages: (v) => (v.t.drone?.photo ? PHOTO : RACER),
  sets: [RACER, PHOTO],
  pads: { A1: ARM, A2: DMODE, A3: act("Vue suivante", "Next view", key("mount"), (v) => v.mount, { safe: true }), A4: ALTHOLD },
};

export const CRAFT_PAGES: Record<VesselId, CraftLine> = {
  ...{ f35: F35, a320: A320, h145: H145, ec130: EC130 },
  ...{ ranger: RANGER, lander: LANDER, endurance: ENDURANCE, shuttle: SHUTTLE, drone: DRONE },
};
export const pagesOf = (v: View): readonly Page[] =>
  Object.hasOwn(CRAFT_PAGES, v.t.vessel_id) ? CRAFT_PAGES[v.t.vessel_id as VesselId].pages(v) : [];
