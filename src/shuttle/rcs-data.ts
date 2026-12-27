// The orbiter's 44 reaction control thrusters and its two orbital engines, as NASA gives them (public domain): « Space Shuttle Orbiter
// … High Fidelity Relative Motion Program », NASA CR 1979, NTRS 19790003966 — table 1 (each jet's force with its plume's push on the
// orbiter, a point on its line of thrust, the torque along it), table 2 (where its nozzle is), tables 4 to 6 (which jets fire for each
// command), §2 (the OMS engines), eq. 9 (the flows). Read on the scanned pages, 25 Dec 2026.
//
// NASA's axes: forces on the body's (x forward, y right, z down) [lbf]; places on the structure's (STA aft, BL right, WL up) [in].

type V3 = [number, number, number];

/** id · force · where the thrust is applied (table 1) · the torque along it over the force [ft] · its nozzle (table 2) */
type Row = [id: string, F: V3, at: V3, C: number, nozzle: V3];

const both = (id: (side: "L" | "R") => string, F: V3, at: V3, C: number, nozzle: V3): Row[] => [
  [id("L"), F, at, C, nozzle],
  [id("R"), [F[0], -F[1], F[2]], [at[0], -at[1], at[2]], -C, [nozzle[0], -nozzle[1], nozzle[2]]],
];
/** the nose's own numbers: its left jets odd, its right ones even */
const nose = (l: string, r: string, F: V3, at: V3): Row[] => both((s) => (s === "L" ? l : r), F, at, 0, at);

export const RCS_ROWS: Row[] = [
  // the nose's module: 14 primaries, 2 verniers
  ...nose("F1F", "F2F", [-879.4, 26.2, 119.9], [306.72, -14.65, 392.96]),
  ["F3F", [-879.5, 0, 122.7], [306.72, 0, 394.45], 0, [306.72, 0, 394.45]],
  ...nose("F1L", "F2R", [-26.3, 873.6, 18.2], [362.67, -69.5, 373.73]),
  ...nose("F3L", "F4R", [-21, 870.3, 0.5], [364.71, -71.65, 359.25]),
  ...nose("F1U", "F2U", [-32.3, 11.7, 874.4], [350.93, -14.39, 413.46]),
  ["F3U", [-31.9, 0, 873.5], [350.92, 0, 414.53], 0, [350.92, 0, 414.53]],
  ...nose("F1D", "F2D", [-28, 616.4, -639.5], [333.84, -61.42, 356.95]),
  ...nose("F3D", "F4D", [-24.8, 612.6, -639.4], [348.44, -66.23, 358.44]),
  ...nose("F5L", "F5R", [-0.8, 17, -17.6], [324.35, -59.7, 350.12]),
  // the pods' modules: 12 primaries, 2 verniers each
  ...both((s) => `${s}1A`, [856.8, 0, 151.1], [1555.29, -124, 473.06], 0, [1555.29, -124, 473.06]),
  ...both((s) => `${s}3A`, [856.8, 0, 151.1], [1555.29, -137, 473.06], 0, [1555.29, -137, 473.06]),
  ...both((s) => `${s}4${s}`, [0, 870.5, -8.4], [1516.06, -149.83, 455.21], -0.5887, [1516, -149.87, 459]),
  ...both((s) => `${s}2${s}`, [0, 870.5, -8.4], [1529.07, -149.83, 455.21], -0.6061, [1529, -149.87, 459]),
  ...both((s) => `${s}3${s}`, [0, 870.5, -8.4], [1542.07, -149.83, 455.21], -0.6235, [1542, -149.87, 459]),
  ...both((s) => `${s}1${s}`, [0, 870.5, -8.4], [1555.07, -149.83, 455.21], -0.641, [1555, -149.87, 459]),
  ...both((s) => `${s}4U`, [29, 72, 870], [1520.04, -116.51, 481.65], -0.4615, [1516, -132, 480.5]),
  ...both((s) => `${s}2U`, [29, 72, 870], [1532.96, -116.54, 481.65], -0.3725, [1529, -132, 480.5]),
  ...both((s) => `${s}1U`, [29, 72, 870], [1545.87, -116.58, 481.65], -0.2836, [1542, -132, 480.5]),
  ...both((s) => `${s}4D`, [312.4, 346.8, -545.7], [1498.11, -101.47, 420.49], 1.7413, [1516, -111.95, 437.4]),
  ...both((s) => `${s}2D`, [312.4, 346.8, -545.7], [1513.68, -100.61, 424.63], 1.4807, [1529, -111, 440]),
  ...both((s) => `${s}3D`, [312.4, 346.8, -545.7], [1529.23, -99.79, 428.76], 1.2208, [1542, -110.06, 442.6]),
  ...both((s) => `${s}5${s}`, [0, 24, -0.6], [1565, -149.87, 459], 0, [1565, -149.87, 459]),
  ...both((s) => `${s}5D`, [0, 0, -24], [1565, -118, 455.44], 0, [1565, -118, 455.44]),
];

/** which way each nozzle blows (table 2's thrust, without the plume's push — the exhaust the other way), by its letter: the pods' alone differ */
export const RCS_BARE: Record<string, V3> = { U: [0, 0, 870], D: [170.4, 291.8, -801.7], S: [0, 870.5, -22.4] };

/** the flow of a primary, of a vernier [lb/s] (870 lbf at 280 s, 24 lbf at 260 s) */
export const RCS_FLOW = { primary: 3.1071, vernier: 0.0923 };
/** an OMS engine: its thrust [lbf], its flow [lb/s], its gimbal's place (STA, ±BL, WL [in]) */
export const OMS = { thrust: 6000, flow: 19.16, gimbal: [1518, 88, 492] as V3 };

/** The propellant aboard, full [kg]: each OMS pod 7 773 lb of nitrogen tetroxide and 4 718 lb of monomethylhydrazine, each RCS module
 *  1 464 and 923 lb (Shuttle Crew Operations Manual). */
export const LOADS = { omsL: 5665.8, omsR: 5665.8, rcsF: 1082.7, rcsL: 1082.7, rcsR: 1082.7 };

export type Cmd = "+X" | "-X" | "+Y" | "-Y" | "+Z" | "-Z" | "+R" | "-R" | "+P" | "-P" | "+W" | "-W";
/** the jets of a command: how many of each group, the first working ones in its order */
export type Select = Partial<Record<Cmd, [group: string, n: number][]>>;

/** the groups: the jets that push the same way from the same place, in the order they are taken (a failed or shut one: the next) */
export const GROUPS: Record<string, string[]> = {
  FF: ["F1F", "F2F", "F3F"],
  FL: ["F1L", "F3L"],
  FR: ["F2R", "F4R"],
  FU: ["F3U", "F1U", "F2U"],
  FDL: ["F1D", "F3D"],
  FDR: ["F2D", "F4D"],
  LA: ["L1A", "L3A"],
  RA: ["R1A", "R3A"],
  LL: ["L4L", "L2L", "L3L", "L1L"],
  RR: ["R4R", "R2R", "R3R", "R1R"],
  LU: ["L4U", "L2U", "L1U"],
  RU: ["R4U", "R2U", "R1U"],
  LD: ["L4D", "L2D", "L3D"],
  RD: ["R4D", "R2D", "R3D"],
  VFL: ["F5L"],
  VFR: ["F5R"],
  VLL: ["L5L"],
  VRR: ["R5R"],
  VLD: ["L5D"],
  VRD: ["R5D"],
};

const X: Select = {
  "+X": [
    ["RA", 1],
    ["LA", 1],
  ],
  "-X": [["FF", 2]],
  "+Y": [
    ["FL", 1],
    ["LL", 1],
  ],
  "-Y": [
    ["FR", 1],
    ["RR", 1],
  ],
};
const down: Select = {
  "-Z": [
    ["FDL", 1],
    ["FDR", 1],
    ["LD", 2],
    ["RD", 2],
  ],
};
const yaw: Select = {
  "+W": [
    ["FL", 1],
    ["RR", 1],
  ],
  "-W": [
    ["FR", 1],
    ["LL", 1],
  ],
};

/** the primaries (table 5) */
export const SELECT_P: Select = {
  ...X,
  ...down,
  ...yaw,
  "+Z": [
    ["FU", 1],
    ["LU", 1],
    ["RU", 1],
  ],
  "+R": [
    ["LD", 1],
    ["RU", 1],
  ],
  "-R": [
    ["LU", 1],
    ["RD", 1],
  ],
  "+P": [
    ["FDL", 1],
    ["FDR", 1],
    ["LU", 1],
    ["RU", 1],
  ],
  "-P": [
    ["FU", 1],
    ["LD", 1],
    ["RD", 1],
  ],
};
/** « LOW Z »: nothing blown upwards, at what the orbiter works near (table 6) */
export const SELECT_LOWZ: Select = {
  ...X,
  ...down,
  ...yaw,
  "+Z": [
    ["FF", 2],
    ["RA", 1],
    ["LA", 1],
  ],
  "+R": [["LD", 1]],
  "-R": [["RD", 1]],
  "+P": [
    ["FDL", 1],
    ["FDR", 1],
  ],
  "-P": [
    ["LD", 1],
    ["RD", 1],
  ],
};
/** the verniers: they turn it, they do not translate it (table 4) */
export const SELECT_V: Select = {
  "+R": [["VLD", 1]],
  "-R": [["VRD", 1]],
  "+P": [
    ["VFR", 1],
    ["VFL", 1],
  ],
  "-P": [
    ["VLD", 1],
    ["VRD", 1],
  ],
  "+W": [["VRR", 1]],
  "-W": [["VLL", 1]],
};
/** « HIGH Z »: all nine upward jets for +Z (JSC-10588, table 4-II) */
export const HIGHZ: Select = {
  "+Z": [
    ["FU", 3],
    ["LU", 3],
    ["RU", 3],
  ],
};
/** the tail's jets alone turn it: « ALT » in orbit; the entry's, the nose's module shut, up to four yaw jets a side */
const tail: Select = {
  "+R": SELECT_P["+R"],
  "-R": SELECT_P["-R"],
  "+P": [
    ["LU", 1],
    ["RU", 1],
  ],
  "-P": [
    ["LD", 1],
    ["RD", 1],
  ],
};
export const SELECT_ALT: Select = { ...SELECT_P, ...tail, "+W": [["RR", 1]], "-W": [["LL", 1]] };
export const SELECT_ENTRY: Select = { "+X": X["+X"], ...tail, "+W": [["RR", 4]], "-W": [["LL", 4]] };
/** « RCS SEL » : a burn on the four aft-firing jets */
export const SELECT_BURN: [string, number][] = [
  ["RA", 2],
  ["LA", 2],
];
