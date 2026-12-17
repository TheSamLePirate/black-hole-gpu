// The Kerr Bench's placing (17 Dec 2026): an environment of PLAN-REGLAGES-MACHINES §4 (src/quality/env-places.ts) set in the page as
// the e2e set it (tests/e2e/lib/environments.ts placeEnv — the matrix, the cost and the floor benches): a scene of the game, or the F-35
// placed over the Earth flying as a plane, its autopilot holding the height and heading of the moment and its autothrottle the speed
// (E2E-VOLS §5.4, the steady flight), the cockpit view; then the waits — the kernels compiled (nothing compiling, no stand-in, no
// waiting sky), the Earth's data settled, the kernels the data asked again —, each capped and timed: a player's machine that takes
// minutes to compile is a figure of the report, not a failure. The place asserted (a flight measured over the wrong place says nothing).
//
// In the page, no freeze: the e2e freezes the game because its round trips over the DevTools protocol take frames; here every call
// is between two frames.

import type { Settings } from "../settings";
import type { EnvPlace } from "../quality/env-places";

/** what the placing drives (main.ts gives the live game; the tests a fake one) */
export interface PlaceHost {
  settings: Settings;
  hasScene(name: string): boolean;
  preset(name: string): void;
  /** the game's own setter (game/tools.ts set: its checks, its side effects) */
  set<K extends keyof Settings>(key: K, value: Settings[K]): void;
  setDate(iso: string): void;
  flyAt(lat: number, lon: number, aglM: number, headingDeg: number, speed: number): void;
  refresh(): void;
  touch(): void;
  /** the craft flown now (fleet.active) */
  craft(): string;
  /** the view is in our universe (the solar system) — the Earth's flights are placed only from there */
  ourUniverse(): boolean;
  jet: {
    modes(): { alt: number | null; hdg: number | null; spd: number | null };
    toggle(what: "ap" | "athr"): string;
    hold(alt: number, hdg: number, spd: number): void;
    throttle(v: number): void;
  };
  /** the eye over the Earth: [° WGS84], height over the sea [m], track [°] (null: not over the Earth) */
  geo(): { lat: number; lon: number; alt: number; track: number } | null;
  /** the flown craft's pitch and bank [rad] (null: none flown) */
  attitude(): { pitch: number; bank: number } | null;
  viewReset(): void;
  /** the frame whole: nothing compiling, no stand-in, no waiting sky, the scene's own (renderer.frameCompleteness …) */
  kernelsIn(): boolean;
  /** what is still compiling (for the report) */
  compiling(): string;
  earthSettled(): boolean;
  /** the next frame (throws when the run is cancelled or the GPU lost) */
  frame(): Promise<void>;
  now(): number;
}

export interface PlaceResult {
  missing: string[];
  /** placed → kernels in; → data settled; the kernels asked again [ms] */
  waits: { kernelsMs: number; dataMs: number; againMs: number };
  place: { lat: number; lon: number; altSea: number; pitchDeg: number; bankDeg: number } | null;
}

/** the caps [ms]: a weak machine's first compiles are minutes (D3D12 drivers) — they are measured, not failed, under these */
export const KERNELS_MAX_MS = 180_000;
export const DATA_MAX_MS = 60_000;
export const AGAIN_MAX_MS = 60_000;
/** a flight measured further than this from its place is placed wrong [km] */
export const PLACE_TOLERANCE_KM = 60;
/**
 * The game's own start, our side (the e2e's matrix boots on it): a flight over the Earth is placed from there when the view is in the
 * other universe — flyAt refuses our worlds from Gargantua's (17 Dec 2026: the bench's first run, the black hole before the Alps).
 */
export const OUR_START_SCENE = "game:artemis";

/** the settings that make a flight the same every run (the e2e's `fly`): the rest is the game as shipped */
export function flightSettings(p: EnvPlace): Partial<Settings> {
  const f = p.flight!;
  return {
    vessel: "f35",
    flightMode: "plane",
    traffic: false,
    autosave: false,
    wind: 0,
    damage: false,
    crashSpeed: 1e9,
    f35Invulnerable: true,
    weather: f.weather,
    earthClouds: f.earthClouds,
  } as Partial<Settings>;
}

async function waitUntil(h: PlaceHost, ok: () => boolean, maxMs: number): Promise<{ ok: boolean; ms: number }> {
  const t0 = h.now();
  while (!ok()) {
    if (h.now() - t0 > maxMs) return { ok: false, ms: Math.round(h.now() - t0) };
    h.touch();
    await h.frame();
  }
  return { ok: true, ms: Math.round(h.now() - t0) };
}

/** an environment set and awaited (the e2e's placeEnv, in the page) */
export async function placeEnv(h: PlaceHost, p: EnvPlace, caps = { kernels: KERNELS_MAX_MS, data: DATA_MAX_MS }): Promise<PlaceResult> {
  const missing: string[] = [];
  if (p.scene) {
    if (!h.hasScene(p.scene))
      return { missing: [`no scene "${p.scene}" in this build`], waits: { kernelsMs: 0, dataMs: 0, againMs: 0 }, place: null };
    h.preset(p.scene);
    h.refresh();
  } else {
    const f = p.flight!;
    if (!h.ourUniverse()) {
      h.preset(OUR_START_SCENE);
      h.refresh();
      const back = await waitUntil(h, () => h.ourUniverse(), 30_000);
      if (!back.ok) missing.push(`still in the other universe 30 s after ${OUR_START_SCENE}`);
    }
    // (E2E-VOLS rule 3: the F-35 made active first — its change applied over frames —, then placed)
    Object.assign(h.settings, flightSettings(p));
    h.refresh();
    const act = await waitUntil(h, () => h.craft() === "f35", 30_000);
    if (!act.ok) missing.push(`the F-35 not active at 30 s (${h.craft()})`);
    h.setDate(f.date);
    h.flyAt(f.lat, f.lon, f.aglM, f.headingDeg, f.speed);
    h.set("shipMount", "cockpit" as Settings["shipMount"]);
    h.jet.throttle(0.6);
    // (Sam's steady flight, E2E-VOLS §5.4: a placing cuts the autopilots — engaged again until they hold (the toggle refuses until the
    // craft flies as a plane) —, the height and heading of the moment held, the autothrottle at the placed speed, the view reset)
    let note = "";
    for (let i = 0; i < 60; i++) {
      await h.frame();
      const m = h.jet.modes();
      if (m.alt === null) note = h.jet.toggle("ap");
      if (h.jet.modes().spd === null) note = h.jet.toggle("athr");
      const n = h.jet.modes();
      if (n.alt !== null && n.spd !== null && i >= 10) break;
    }
    const m = h.jet.modes();
    const g = h.geo();
    if (g && m.alt !== null) h.jet.hold(g.alt, g.track, f.speed);
    if (m.alt === null || m.spd === null) missing.push(`autopilot ${m.alt !== null} / autothrottle ${m.spd !== null} — ${note}`);
    h.refresh();
    h.viewReset();
  }
  // (the kernels first, then the data; capped and said)
  const k = await waitUntil(h, () => h.kernelsIn(), caps.kernels);
  if (!k.ok) missing.push(`kernels still compiling at ${Math.round(caps.kernels / 1000)} s: ${h.compiling()}`);
  let dataMs = 0;
  if (p.flight) {
    const d = await waitUntil(h, () => h.earthSettled(), caps.data);
    dataMs = d.ms;
    if (!d.ok) missing.push(`the Earth's data not settled at ${Math.round(caps.data / 1000)} s`);
  } else {
    // (a scene's maps: two seconds, as the e2e)
    const t = h.now();
    while (h.now() - t < 2000) {
      h.touch();
      await h.frame();
    }
  }
  // (the data in may have asked kernels again: once more, shorter)
  const again = await waitUntil(h, () => h.kernelsIn(), AGAIN_MAX_MS);
  if (!again.ok && k.ok) missing.push(`kernels asked after the data, still compiling at 60 s: ${h.compiling()}`);
  // (the place asserted — E2E-VOLS §7 —: the F-35 flown, near its placing)
  let place: PlaceResult["place"] = null;
  const g = h.geo();
  const a = h.attitude();
  if (p.flight && g) {
    place = {
      lat: +g.lat.toFixed(3),
      lon: +g.lon.toFixed(3),
      altSea: Math.round(g.alt),
      pitchDeg: a ? +((a.pitch * 180) / Math.PI).toFixed(1) : 0,
      bankDeg: a ? +((a.bank * 180) / Math.PI).toFixed(1) : 0,
    };
    const off = Math.hypot(g.lat - p.flight.lat, (g.lon - p.flight.lon) * Math.cos((p.flight.lat * Math.PI) / 180)) * 111;
    if (h.craft() !== "f35" || off > PLACE_TOLERANCE_KM)
      missing.push(`placed wrong: ${h.craft()} at ${place.lat}, ${place.lon} (${off.toFixed(0)} km off)`);
  } else if (p.flight) missing.push("placed wrong: the eye is not over the Earth");
  return { missing, waits: { kernelsMs: k.ms, dataMs, againMs: again.ms }, place };
}
