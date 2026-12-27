// The Space Shuttle's five general purpose computers (docs/PLAN-NAVETTE-HELICOPTERES.md, N27), from NASA's Data Processing System training
// manual (TD0292, « DPS HW/SW 2102 »: panel O6 § 2.1.3, the strings § 2.2.1, the status matrix § 3.2.4, the big X § 3.2.15, the backup's
// engagement § 4.9). Nothing flies without them: the stick, the surfaces, the thrusters, the engines' nozzles are theirs.
//
// In the climb and the entry four of them, the primaries, fly the same programme in step, each commanding one « string » — its share of the
// thrusters' manifolds, of the surfaces' actuators, of the instruments —; the fifth holds the backup's own programme, listens, and runs the
// systems' pages. On orbit two fly, one runs the systems, one sleeps loaded in reserve, the backup sleeps. One that leaves the set is voted
// out by the others: their lamps on the status matrix (panel O1), the GPC light, the master alarm; its string is lost, its displays crossed
// out. All four gone, nobody flies until the backup is engaged, by the button of either hand controller.
//
// A computer is counted 1…5 here as the crew does. Pure: a state, its switches (systems.ts), what comes of them.

/** a computer 1…5; the four that fly together, the backup */
export const PRIMARIES = [1, 2, 3, 4] as const;
export const BACKUP = 5;
/** each computer's avionics bay (0…2): burnt, its computers are gone */
export const GPC_BAY = [0, 1, 2, 0, 1] as const;
/** the seconds a computer takes to load its programme again from the mass memory */
export const LOAD_S = 40;
/** what the flight engineer takes on orbit to give the flight back from the backup to the primaries [s] (the crew's procedure: 2 hours) */
export const RECOVER_S = 180;

export interface Gpc {
  /** its hardware failed: for good */
  dead: boolean;
  /** its programme stopped (the primaries', as the backup takes over): to be loaded again */
  halt: boolean;
  /** the seconds its loading still takes; 0: none under way */
  load: number;
}
export interface Dps {
  gpcs: Gpc[];
  /** voted out by the set it flew in, its lamps lit until the next transition */
  out: boolean[];
  /** the computer each string is given to, 1…4 */
  strings: number[];
  /** the computer each display processor is given to (« GPC/CRT »), 1…5 */
  crts: number[];
  /** the one that runs the systems' pages on orbit */
  sm: number;
  /** the backup flies; the seconds since */
  engaged: boolean;
  since: number;
  /** those that worked the step before */
  ran: boolean[];
}

export const freshDps = (): Dps => ({
  gpcs: Array.from({ length: 5 }, () => ({ dead: false, halt: false, load: 0 })),
  out: [false, false, false, false, false],
  strings: [1, 2, 3, 4],
  crts: [1, 2, 3, 4],
  sm: 4,
  engaged: false,
  since: 0,
  ran: [true, true, true, true, true],
});

/** its switches on panel O6 (and the backup's displays', panel C3), as they stand with the orbiter powered on its pad */
export const GPC_SWITCHES: Record<string, number> = {
  ...Object.fromEntries(
    [1, 2, 3, 4, 5].flatMap((g) => [
      [`dps/gpc${g}-power-switch`, 1],
      // (−1 TERMINATE, 0 NORMAL, 1 BACKUP; −1 HALT, 0 STBY, 1 RUN)
      [`dps/gpc${g}-bus-switch`, g === BACKUP ? 1 : 0],
      [`dps/gpc${g}-mode-switch`, 1],
    ]),
  ),
  ...Object.fromEntries([0, 1, 2, 3].map((k) => [`dps/idp-power-status${k ? `[${k}]` : ""}`, 1])),
  "dps/bfs/display-switch": 1,
  "dps/bfs/crt-select-switch": 0,
};

/** What the computers read of the orbiter: a switch's place; whether a main bus lives (each is on the three); the bays burnt. */
export interface DpsWorld {
  at(id: string): number;
  power: boolean;
  burnt(bay: number): boolean;
}

export const powered = (_D: Dps, W: DpsWorld, g: number): boolean => W.power && W.at(`dps/gpc${g}-power-switch`) !== 0;

/** It runs its programme: powered, in RUN — the backup in STBY too —, nothing of it failed. */
export function works(D: Dps, W: DpsWorld, g: number): boolean {
  const G = D.gpcs[g - 1];
  if (!G || G.dead || G.halt || G.load > 0 || W.burnt(GPC_BAY[g - 1]!)) return false;
  return powered(D, W, g) && W.at(`dps/gpc${g}-mode-switch`) >= (g === BACKUP ? 0 : 1);
}
/** Its commands reach the flight's buses (its OUTPUT talkback grey): the primaries' in NORMAL, the backup's once engaged. */
export const outputs = (D: Dps, W: DpsWorld, g: number): boolean =>
  works(D, W, g) && (g === BACKUP ? D.engaged : !D.engaged && W.at(`dps/gpc${g}-bus-switch`) === 0);
/** the computer that commands a string (0…3) now, whether it does */
export const commander = (D: Dps, k: number): number => (D.engaged ? BACKUP : D.strings[k]!);
export const stringsAlive = (D: Dps, W: DpsWorld): boolean[] => [0, 1, 2, 3].map((k) => outputs(D, W, commander(D, k)));

/** the primaries that fly the same programme now: those given a string */
const setOf = (D: Dps): number[] => [...new Set(D.strings)];

/** The status matrix (panel O1): row i, column j lit when computer i votes against computer j; the diagonal, a computer that knows itself
 *  lost — by itself, or voted so by two others: then its own votes go out. One switched off darkens its row and its column. */
export function statusMatrix(D: Dps, W: DpsWorld): boolean[][] {
  const on = (g: number) => powered(D, W, g);
  const votes = (i: number, j: number) => i !== j && i !== BACKUP && j !== BACKUP && D.out[j - 1]! && !D.out[i - 1]! && works(D, W, i);
  const against = (j: number) => PRIMARIES.filter((i) => votes(i, j)).length;
  return [1, 2, 3, 4, 5].map((i) =>
    [1, 2, 3, 4, 5].map((j) => {
      if (!on(i) || !on(j)) return false;
      if (i !== j) return votes(i, j);
      const G = D.gpcs[i - 1]!;
      return G.dead || G.halt || W.burnt(GPC_BAY[i - 1]!) || against(i) >= 2;
    }),
  );
}
/** the GPC light (panel F7): a diagonal lit */
export const gpcLight = (D: Dps, W: DpsWorld): boolean => statusMatrix(D, W).some((row, i) => row[i]);

// ------------------------------------------------------------------------------------------------------------------ the displays

/** the pairs of the backup's display switch (panel C3): « 3-1 », « 2-3 », « 1-2 » — the first its own, the second taken as it is engaged */
const PAIRS = [
  [3, 1],
  [2, 3],
  [1, 2],
] as const;
/** the display processors (1…4) the backup commands */
export function backupCrts(D: Dps, W: DpsWorld): number[] {
  const pair = PAIRS[W.at("dps/bfs/crt-select-switch")] ?? PAIRS[0];
  if (W.at("dps/bfs/display-switch")) return D.engaged ? [...pair] : [pair[0]];
  return D.engaged ? [1, 2] : [];
}
/** The computer that feeds a display processor's page — the systems' (`sm`) by the one that runs them: on orbit its own, else the backup —;
 *  null: none does, the page is crossed out (« POLL FAIL »). */
export function feeds(D: Dps, W: DpsWorld, crt: number, sm: boolean, orbit: boolean): number | null {
  if (!W.power || !W.at(`dps/idp-power-status${crt > 1 ? `[${crt - 1}]` : ""}`)) return null;
  const g = backupCrts(D, W).includes(crt) ? BACKUP : sm ? (orbit ? D.sm : BACKUP) : D.crts[crt - 1]!;
  return works(D, W, g) ? g : null;
}
/** « GPC/CRT g c EXEC »: a display processor given to a computer (false: no such one). */
export function giveCrt(D: Dps, g: number, crt: number): boolean {
  if (!(g >= 1 && g <= 5 && crt >= 1 && crt <= 4) || !Number.isInteger(g) || !Number.isInteger(crt)) return false;
  D.crts[crt - 1] = g;
  return true;
}

// ------------------------------------------------------------------------------------------------------------------ the crew's hands

/** The programmes of a phase loaded (« OPS … PRO »): on orbit two that fly, one for the systems; else the four and the backup. The strings
 *  and the displays of a computer lost go to those left; the votes are cleared. The switches it takes, for who sets them. */
export function loadDps(D: Dps, orbit: boolean): Record<string, number> {
  const well = PRIMARIES.filter((g) => !D.gpcs[g - 1]!.dead && !D.gpcs[g - 1]!.halt);
  const one = (list: number[], k: number) => list[k % Math.max(list.length, 1)] ?? k + 1;
  D.out = D.out.map(() => false);
  const sw: Record<string, number> = {};
  const put = (g: number, mode: number, bus: number) => {
    sw[`dps/gpc${g}-mode-switch`] = mode;
    sw[`dps/gpc${g}-bus-switch`] = bus;
  };
  if (orbit) {
    // (the systems' first: the fourth, else the last left)
    D.sm = well.includes(4) ? 4 : (well[well.length - 1] ?? 4);
    const fly = well.filter((g) => g !== D.sm || well.length === 1).slice(0, 2);
    D.strings = [0, 1, 2, 3].map((k) => one(fly, k));
    D.crts = [0, 1, 2, 3].map((k) => one(fly, k));
    for (const g of PRIMARIES) put(g, fly.includes(g) || g === D.sm ? 1 : -1, g === D.sm && !fly.includes(g) ? -1 : 0);
    // (the backup asleep, its output in NORMAL against a button pressed by mistake; it flies: left as it is)
    if (!D.engaged) put(BACKUP, -1, 0);
    sw["dps/bfs/display-switch"] = D.engaged ? 1 : 0;
    return sw;
  }
  D.strings = [1, 2, 3, 4].map((g, k) => (well.includes(g as 1) ? g : one(well, k)));
  D.crts = [...D.strings];
  for (const g of PRIMARIES) put(g, 1, 0);
  put(BACKUP, 1, 1);
  sw["dps/bfs/display-switch"] = 1;
  return sw;
}

/** The backup's button on a hand controller: it takes every string, the primaries' programmes stop. False: it cannot — none in BACKUP, or
 *  not running. */
export function engage(D: Dps, W: DpsWorld): boolean {
  if (D.engaged) return true;
  if (!works(D, W, BACKUP) || W.at(`dps/gpc${BACKUP}-bus-switch`) !== 1) return false;
  D.engaged = true;
  D.since = 0;
  for (const g of PRIMARIES) D.gpcs[g - 1]!.halt = true;
  return true;
}
/** « BFC DISENGAGE » (panel F6): the flight given back to the primaries, loaded again. False: none of them runs. */
export function disengage(D: Dps, W: DpsWorld): boolean {
  if (!D.engaged) return false;
  D.engaged = false;
  if (stringsAlive(D, W).some((x) => x)) return true;
  D.engaged = true;
  return false;
}

/** A computer's hardware fails. */
export const breakGpc = (D: Dps, g: number) => void (D.gpcs[g - 1]!.dead = true);
/** The primaries' common programme fails: the four stop together. */
export function breakSet(D: Dps) {
  for (const g of PRIMARIES) D.gpcs[g - 1]!.halt = true;
}
/** A computer that failed switched off (the first step of the crew's procedure), its displays given to one that runs; on orbit, its strings
 *  and the systems' pages too, the one kept in reserve woken. What to set. */
export function secure(D: Dps, W: DpsWorld, g: number, orbit: boolean): Record<string, number> {
  const sw = orbit ? loadDps(D, true) : {};
  const left = PRIMARIES.filter((q) => q !== g && works(D, W, q));
  // (in the climb and the entry its string stays lost: nobody gives strings again before a safe orbit)
  if (!orbit) D.crts = D.crts.map((q, k) => (q === g ? (left[k % Math.max(left.length, 1)] ?? q) : q));
  return { ...sw, [`dps/gpc${g}-power-switch`]: 0, ...(g === BACKUP ? { "dps/bfs/display-switch": 0 } : {}) };
}

/** `dt` seconds: a computer in HALT whose programme had stopped loads it again; one that leaves the set it flew in is voted out. */
export function stepDps(D: Dps, W: DpsWorld, dt: number) {
  if (D.engaged) D.since += dt;
  D.gpcs.forEach((G, k) => {
    if (G.dead || !powered(D, W, k + 1)) G.load = 0;
    else if (G.load > 0) G.load = Math.max(0, G.load - dt);
    else if (G.halt && W.at(`dps/gpc${k + 1}-mode-switch`) === -1) {
      G.halt = false;
      G.load = LOAD_S;
    }
  });
  const now = [1, 2, 3, 4, 5].map((g) => works(D, W, g));
  const was = D.ran;
  D.ran = now;
  // (a vote takes two that agree: a set of three at least)
  const set = setOf(D);
  if (!D.engaged && set.length > 2)
    for (const g of set)
      if (was[g - 1] && !now[g - 1] && !D.out[g - 1] && set.filter((q) => q !== g && now[q - 1]).length >= 2) D.out[g - 1] = true;
}

/** A state read from a save. */
export const checkDps = (x: Dps): boolean =>
  x.strings.every((g) => PRIMARIES.includes(g as 1)) &&
  x.crts.every((g) => Number.isInteger(g) && g >= 1 && g <= 5) &&
  PRIMARIES.includes(x.sm as 1) &&
  x.gpcs.every((G) => G.load >= 0 && G.load <= LOAD_S) &&
  x.since >= 0;
