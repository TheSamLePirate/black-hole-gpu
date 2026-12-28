// Each craft's console (docs/PLAN-CREW-TOUS-APPAREILS.md L1 — Sam, 28 Dec 2026: « tout Crew a bien toutes les fonctionnalités pour tous
// les appareils, tous les modes de vol »): one line a craft — its kind of console, its views in their order, its strip's tiles, by phase
// of flight where they change. The one authority: the console reads it (profile.ts), a craft added to the game without its line does not
// compile (Record<VesselId, …>), and tests/crew-coverage.test.ts holds the rest. Pure; the craft's ids a type only (no engine imported).
import type { VesselId } from "../vessels";
import type { CrewView, TileKey } from "./profile";

/** The consoles' kinds: an aeroplane's tactical one, a spacecraft's flight computer, a helicopter's, a drone's, a pilot's on foot. */
export type CrewProfile = "jet" | "space" | "heli" | "drone" | "foot";

/** the parts of the console loaded with a craft (craft/index.ts) */
export type PartId = "heli" | "shuttle" | "drone" | "foot" | "school" | "space" | "sysmap";

export interface CraftConsole {
  profile: CrewProfile;
  /** its own part, and the views under which stands that part's panel of orders (else: its profile's) */
  part?: PartId;
  own?: readonly CrewView[];
  /** its views, in their order: the first opened when nothing else says */
  views: readonly CrewView[];
  tiles: readonly TileKey[];
  /** the strip's tiles where its flight asks for others: climbing to orbit, in the air (a spacecraft's: an orbit's figures say nothing there) */
  strips?: Partial<Record<Strip, readonly TileKey[]>>;
}
export type Strip = "climb" | "air";

const JET: CraftConsole = {
  profile: "jet",
  views: [
    "air",
    "command",
    "pfd",
    "nd",
    "approach",
    "guide",
    "v3d",
    "radar",
    "map",
    "globe",
    "dash",
    "plan",
    "schematic",
    "school",
    "telemetry",
    "obc",
  ],
  tiles: ["alt", "speed", "vz", "mach", "g", "hdg", "fuel", "agl"],
};
const SPACE_VIEWS: readonly CrewView[] = [
  ...(["sdash", "guide", "orbit", "system", "navball", "dock", "budget", "eecom", "timeline", "rel", "ground"] as const),
  ...(["school", "globe", "telemetry", "command", "obc"] as const),
];
const SPACE: CraftConsole = {
  profile: "space",
  views: SPACE_VIEWS,
  tiles: ["dv", "prop", "pe", "ap", "period", "next", "g", "dtau", "link"],
};
/** a spacecraft's views with others put after one of them */
const after = (v: CrewView, ...more: CrewView[]): CrewView[] => SPACE_VIEWS.flatMap((x) => (x === v ? [x, ...more] : [x]));
const IN_AIR: readonly TileKey[] = ["alt", "agl", "speed", "vz", "mach", "g", "hdg", "prop", "link"];
// (a helicopter's: no orbit, no radar, no instrument approach — the game gives it none)
const HELI: CraftConsole = {
  profile: "heli",
  part: "heli",
  own: ["pfd", "hover", "nd", "map", "schematic", "plan"],
  views: ["pfd", "hover", "nd", "map", "schematic", "plan", "school", "globe", "telemetry", "command", "obc"],
  tiles: ["agl", "speed", "gs", "vz", "torque", "nr", "fuel", "alt"],
};

/** What a craft not known here is shown (a newer pilot's): its kind's plain console. */
export const PLAIN: Record<CrewProfile, CraftConsole> = {
  jet: JET,
  space: SPACE,
  heli: HELI,
  drone: {
    profile: "drone",
    part: "drone",
    own: ["osd", "schematic", "pfd", "map"],
    views: ["osd", "schematic", "pfd", "map", "nd", "school", "globe", "telemetry", "command", "obc"],
    tiles: ["agl", "gs", "vz", "pack", "home", "armed", "alt"],
  },
  // (out of his craft: where he is, where it is, back aboard)
  foot: {
    profile: "foot",
    part: "foot",
    own: ["walk", "map"],
    views: ["walk", "map", "globe", "telemetry", "command"],
    tiles: ["speed", "hdg", "alt", "door", "vz"],
  },
};

export const CRAFT_CONSOLES: Record<VesselId, CraftConsole> = {
  f35: JET,
  a320: JET,
  // (it flies in the air as an aeroplane: its flight's instruments beside its orbit's)
  ranger: { ...SPACE, views: after("ground", "descent", "pfd", "nd", "approach", "map", "plan"), strips: { air: IN_AIR } },
  // (its descent first after the dashboard — AUDIT-CREW priority 4: its height, its rates, its hover, its landing point)
  lander: {
    ...SPACE,
    views: ["sdash", "descent", "ground", ...SPACE_VIEWS.filter((v) => v !== "sdash" && v !== "ground")],
    tiles: ["agl", "vz", "hs", "prop", "dv", "next", "g", "link"],
  },
  // (it never lands: no descent; its ring's turn)
  endurance: { ...SPACE, tiles: ["dv", "prop", "pe", "ap", "period", "ring", "dtau", "link"] },
  // (it glides: no powered descent)
  shuttle: {
    ...SPACE,
    part: "shuttle",
    own: ["launch", "arm", "eecom", "entry"],
    views: [
      ...(["sdash", "launch", "guide", "orbit", "system", "navball", "dock", "arm", "eecom", "entry", "pfd", "nd", "map"] as const),
      ...(["budget", "timeline", "ground", "rel", "school", "globe", "telemetry", "command", "obc"] as const),
    ],
    strips: { climb: ["clock", "alt", "speed", "vz", "g", "ap", "tank", "link"], air: IN_AIR },
  },
  h145: HELI,
  ec130: HELI,
  drone: PLAIN.drone,
};

/** The console of the craft followed: its own line, else its kind's plain one. */
export const consoleFor = (p: CrewProfile, id: string | null | undefined): CraftConsole => consoleOf(id) ?? PLAIN[p];

/** A craft's console, by its id (null: not one of ours). */
export const consoleOf = (id: string | null | undefined): CraftConsole | null =>
  id && Object.hasOwn(CRAFT_CONSOLES, id) ? CRAFT_CONSOLES[id as VesselId] : null;
