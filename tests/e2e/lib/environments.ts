// The environments of PLAN-REGLAGES-MACHINES §4 as the e2e set them (A2's matrix, D2's cost bench): each one's scene or flight,
// the steady flight's holds (E2E-VOLS §5.4), the place asserted, the kernels and the data awaited. Shared so that the matrix and the
// cost bench measure the same views.

import type { App } from "./app";
import { J0_SCENE } from "./j0-scene";

export interface Env {
  id: string;
  label: string;
  /** what the plan calls it (§4) */
  code: string;
  setup: string;
  /** a flight over the Earth: its data awaited, the autopilot holding height, heading and speed */
  earth?: boolean;
  /** the placed speed [m/s], the autothrottle's */
  spd?: number;
  /** where it is placed [°] (asserted when measured) */
  at?: [number, number];
}

export const fly = (date: string, weather: string, clouds: number, lat: number, lon: number, h: number, hdg: number, spd: number) =>
  `__bh.game.setDate("${date}"); Object.assign(__bh.settings, { vessel: "f35", traffic: false, autosave: false, wind: 0, damage: false,
   crashSpeed: 1e9, f35Invulnerable: true, weather: "${weather}", earthClouds: ${clouds} });
   __bh.game.flyAt(${lat}, ${lon}, ${h}, ${hdg}, ${spd}); __bh.settings.shipMount = "cockpit";
   const c = __bh.camera; c.pilot.throttle = 0.6; c.pilot.engineNow = 0.6;`;
export const scene = (name: string) => `__bh.preset(${JSON.stringify(name)});`;
// (Sam's steady flight, E2E-VOLS §5.4: a placing cuts the autopilots — engaged again until they hold (jetToggle refuses until the craft
// flies as a plane), the height and heading of the moment held, the autothrottle at the placed speed, the cockpit view reset. Without
// it the F-35 pitched up and the flight rows of 15 Dec measured mostly sky.)
export const HOLD = (spd: number) => `(async () => {
  const c = __bh.camera, frame = () => new Promise((q) => requestAnimationFrame(q)); let note = "";
  for (let i = 0; i < 60; i++) {
    await frame();
    if (c.jetModes.alt === null) note = c.jetToggle("ap");
    if (c.jetModes.spd === null) note = c.jetToggle("athr");
    if (c.jetModes.alt !== null && c.jetModes.spd !== null && i >= 10) break;
  }
  const g = c.geoNow(); if (g) { c.jetModes.alt = g.alt; c.jetModes.hdg = g.track; }
  c.jetModes.spd = ${spd}; __bh.refresh(); c.viewReset();
  return { ap: c.jetModes.alt !== null, athr: c.jetModes.spd !== null, note }; })()`;
/** the flown craft's attitude when measured: pitch and bank [°], height over the sea [m] (null off a flight) */
export const ATTITUDE = `(() => { const a = __bh.camera.attitudeNow(); if (a.pitch === undefined) return null;
  const g = __bh.camera.geoNow();
  return { pitchDeg: +(a.pitch * 57.2958).toFixed(1), bankDeg: +(a.bank * 57.2958).toFixed(1), altSea: Math.round(g?.alt ?? NaN),
    lat: +(g?.lat ?? NaN).toFixed(3), lon: +(g?.lon ?? NaN).toFixed(3) }; })()`;

export const ENVS: Env[] = [
  { id: "orbit", code: "E-ORB", label: "low orbit, the Himalaya", setup: scene("Earth: the Himalaya from orbit") },
  {
    id: "high",
    code: "E-HAUT",
    label: "high flight, 9 km over the Alps",
    setup: fly("2026-07-10T11:00:00Z", "fair", 0.2, 45.85, 6.75, 9000, 200, 230),
    earth: true,
    spd: 230,
    at: [45.85, 6.75],
  },
  {
    id: "relief",
    code: "E-RELIEF",
    label: "low flight over the Alps",
    setup: fly("2026-07-10T11:00:00Z", "fair", 0, 45.85, 6.75, 2500, 200, 110),
    earth: true,
    spd: 110,
    at: [45.85, 6.75],
  },
  {
    id: "j0",
    code: "E-VILLE/E-MER",
    label: "J0 Toulon-Hyères, the coast",
    setup: fly(
      J0_SCENE.date,
      "fair",
      J0_SCENE.earthClouds,
      J0_SCENE.start[0],
      J0_SCENE.start[1],
      J0_SCENE.start[2],
      J0_SCENE.start[3],
      J0_SCENE.start[4],
    ),
    earth: true,
    spd: J0_SCENE.start[4],
    at: [J0_SCENE.start[0], J0_SCENE.start[1]],
  },
  {
    id: "sea",
    code: "E-MER",
    label: "sea at Tarifa",
    setup: fly("2026-07-10T10:00:00Z", "cloudy", 0.3, 36.1, -5.55, 900, 210, 200),
    earth: true,
    spd: 200,
    at: [36.1, -5.55],
  },
  {
    id: "night",
    code: "E-NUIT",
    label: "Paris by night, 600 m",
    setup: fly("2026-12-10T21:00:00Z", "fair", 0, 48.8584, 2.2945, 600, 90, 120),
    earth: true,
    spd: 120,
    at: [48.8584, 2.2945],
  },
  {
    id: "storm",
    code: "E-METEO",
    label: "a storm over Tarifa",
    setup: fly("2026-07-10T15:00:00Z", "storm", 0.9, 36.1, -5.55, 1500, 210, 180),
    earth: true,
    spd: 180,
    at: [36.1, -5.55],
  },
  { id: "moon", code: "E-ASTRE", label: "the Moon's plains", setup: scene("Moon: an afternoon on the plains") },
  { id: "jupiter", code: "E-ASTRE", label: "Jupiter from orbit", setup: scene("Jupiter: from orbit") },
  {
    id: "gargantua",
    code: "E-ESP",
    label: "Gargantua, the disk's close pass",
    setup: scene("Interstellar: along the disk (the film's close pass)"),
  },
];

export const KERNELS_IN =
  "(() => { const r = __bh.renderer, c = r.frameCompleteness(); return c.complete && c.standIns.length === 0 && !r.skyWaiting && r.sceneFresh; })()";
export const COMPILING =
  "(() => { const c = __bh.renderer.frameCompleteness(); return [...c.compiling, ...c.standIns.map((s) => 'stand-in ' + s)].join(', ') || 'the waiting sky'; })()";

export type Attitude = { pitchDeg: number; bankDeg: number; altSea: number; lat: number; lon: number } | null;

/** One environment set and awaited: the F-35 made active first (E2E-VOLS rule 3), placed, its holds engaged, the kernels then the
 *  data awaited (capped, said), the place asserted. `since`: the page's clock when it was set (its compiles counted from it). */
export async function placeEnv(app: App, e: Env, dataMaxS = 60): Promise<{ missing: string[]; since: number; attitude: Attitude }> {
  const missing: string[] = [];
  // (E2E-VOLS §5.3: frozen, the change applied by 5 steps — its runway's line-up done before the placing —, placed, 10 steps in the
  // air as a plane — the holds accepted —, then the clock back)
  if (e.earth) {
    await app.js(`(() => { __bh.freeze(true); __bh.settings.vessel = "f35"; __bh.settings.flightMode = "plane";
      for (let i = 0; i < 5; i++) __bh.step(1 / 30); return 1; })()`);
    if ((await app.waitOptional(`__bh.fleet.active === "f35"`, 30_000)) === null)
      missing.push(`the F-35 not active at 30 s (${await app.js<string>("String(__bh.fleet.active)")})`);
  }
  const since = await app.js<number>(
    `(() => { const t = performance.now(); ${e.setup} ${e.earth ? "for (let i = 0; i < 10; i++) __bh.step(1 / 30); __bh.freeze(false);" : ""} return t; })()`,
  );
  if (e.earth) {
    const h = await app.js<{ ap: boolean; athr: boolean; note: string }>(HOLD(e.spd ?? 200));
    if (!h.ap || !h.athr) missing.push(`autopilot ${h.ap} / autothrottle ${h.athr} — ${h.note}`);
  }
  // (the kernels first, then the data; capped and said — complete: nothing compiling, no stand-in, no waiting sky)
  const kernels = await app.waitOptional(KERNELS_IN, 240_000);
  if (kernels === null) missing.push(`kernels still compiling at 240 s: ${await app.js<string>(COMPILING)}`);
  if (e.earth) {
    if ((await app.waitOptional("__bh.renderer.earthSettled", dataMaxS * 1000)) === null)
      missing.push(`Earth data not settled at ${dataMaxS} s`);
  } else await Bun.sleep(2000);
  // (the data in may have asked kernels again: once more, shorter)
  if ((await app.waitOptional(KERNELS_IN, 60_000)) === null && kernels !== null)
    missing.push(`kernels asked after the data, still compiling at 60 s: ${await app.js<string>(COMPILING)}`);
  const attitude = await app.js<Attitude>(ATTITUDE);
  // (the place asserted — E2E-VOLS §7: a test over Chamonix measured a hull on the stars): the F-35 flown, near its placing
  if (e.earth && e.at && attitude) {
    const craft = await app.js<string>("String(__bh.fleet.active)");
    const off = Math.hypot(attitude.lat - e.at[0], (attitude.lon - e.at[1]) * Math.cos((e.at[0] * Math.PI) / 180)) * 111;
    if (craft !== "f35" || off > 60) missing.push(`placed wrong: ${craft} at ${attitude.lat}, ${attitude.lon} (${off.toFixed(0)} km off)`);
  }
  return { missing, since, attitude };
}
