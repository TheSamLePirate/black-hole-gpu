// What holds of our craft while we follow another player (docs/PLAN-RESEAU-APPAREILS.md §5.7), read on the living state: the held craft's controller,
// the page's, the fleet, what the room was sent. The explorer (tests/verify/room-held-explore.test.ts) judges by these; HELD-2 — the flight held is the
// flight never given — is tests/heldcraft.test.ts's.
import type { CameraController } from "../controls";
import type { VesselId } from "../vessels";

export interface Violation {
  id: string;
  why: string;
}

export interface HeldSeen {
  /** the page's controller, ours if held */
  page: CameraController;
  held: CameraController | null;
  /** a player followed as a spectator, seen */
  following: boolean;
  /** our craft's kind before, the kind flown now by the page, the kind of the craft held */
  ours: VesselId;
  flown: VesselId;
  heldKind: VesselId | null;
  /** our place in the Earth's frame [m], now and at the last look; the time between them [s]; the most it may fly [m/s] */
  at: readonly number[] | null;
  was: readonly number[] | null;
  dt: number;
  vMax: number;
  /** our height over the ground [m], and whether a loss was said */
  agl: number;
  lost: boolean;
  /** the crafts of ours standing about, and those we had left */
  free: string[];
  left: string[];
  /** the last sample sent to the room: its kind, its place [m]; since how long [s] */
  sent: { kind: string; p: readonly number[] } | null;
  sentAgo: number;
  /** the frames run, one after the other, that began with a sample due and sent none. The samples go by the wall's clock (thirty a second in flight),
   *  a world's frames by the scene's, faster or slower than the hour: seconds without a sample say nothing, a frame that should have sent one does */
  sentMissed: number;
  /** what goes with it, as last told to the room: its type; how many AI wingmen fly with us and since how long none was told [s]; the shared mission we
   *  lead, and since how long it was not told [s] */
  flies: string | null;
  wings: { n: number; ago: number };
  mission: { id: string; ago: number } | null;
  /** our screens (a debrief, a report): those on the picture, those come that the player has not closed */
  screens: { up: string[]; owed: string[] };
  /** a landing's report shown that no flight of ours earned */
  report: string | null;
  /** how long our aircraft, held in the air, has been flown by nothing [s] */
  idle: number;
  /** an order to a craft was given while ours was held: what came of it */
  order: { refused: boolean; did: boolean } | null;
}

const far = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((x, k) => x - b[k]!));

export function heldViolations(x: HeldSeen): Violation[] {
  const out: Violation[] = [];
  const say = (id: string, why: string) => void out.push({ id, why });
  if (x.at && x.was && !x.lost) {
    const d = far(x.at, x.was);
    // (the frames' own grain, and a placing's metre)
    if (d > x.vMax * x.dt + 60) say("HELD-1:JUMP", `our craft ${d.toFixed(0)} m away in ${x.dt.toFixed(1)} s`);
  }
  if (x.agl < -2 && !x.lost) say("HELD-3:GROUND", `our craft ${(-x.agl).toFixed(0)} m under the ground, no loss said`);
  if (x.following && !x.held) say("HELD-4:HELD", "another followed, nobody flies our craft");
  if (!x.following && x.held) say("HELD-4:HELD", "nobody followed, our craft not given back");
  if (!x.following && x.flown !== x.ours) say("HELD-4:HELD", `our ${x.ours} given back as a ${x.flown}`);
  if (x.held && x.heldKind !== x.ours) say("HELD-4:HELD", `our ${x.ours} held as a ${x.heldKind}`);
  if (x.idle > 6) say("HELD-9:HANDS", `our ${x.ours} in the air for ${x.idle.toFixed(0)} s, no autopilot on it`);
  if (x.sent && x.at && !x.lost) {
    if (x.sent.kind !== x.ours) say("HELD-5:TOLD", `the room told a ${x.sent.kind} for our ${x.ours}`);
    if (x.sentMissed > 2) say("HELD-5:TOLD", `nothing told in ${x.sentMissed} frames where our craft was due`);
    const d = far(x.sent.p, x.at);
    if (d > x.vMax * (x.sentAgo + 0.1) + 60) say("HELD-5:TOLD", `the room told ${d.toFixed(0)} m from our craft`);
  }
  if (x.flies && x.flies !== x.ours) say("HELD-5:TOLD", `the room told we fly a ${x.flies}, ours is a ${x.ours}`);
  // (the others let our wingmen go after three seconds, and hear of a mission every ten)
  if (x.wings.n && x.wings.ago > 1) say("HELD-5:TOLD", `our ${x.wings.n} wingmen not told for ${x.wings.ago.toFixed(1)} s`);
  if (x.mission && x.mission.ago > 12) say("HELD-5:TOLD", `the mission we lead not told for ${x.mission.ago.toFixed(1)} s`);
  if (x.following && x.screens.up.length) say("HELD-6:SCREENS", `over the view of the one followed: ${x.screens.up.join(", ")}`);
  const lost = x.following ? [] : x.screens.owed.filter((id) => !x.screens.up.includes(id));
  if (lost.length) say("HELD-6:SCREENS", `ours again, and not shown: ${lost.join(", ")}`);
  const more = x.free.filter((k) => !x.left.includes(k));
  if (!x.held && more.length) say("HELD-7:COPY", `a copy of the one followed left among ours: ${more.join(", ")}`);
  if (x.report) say("HELD-7:COPY", `a report of no flight of ours: ${x.report}`);
  if (x.order && (!x.order.refused || x.order.did))
    say("HELD-8:ORDER", x.order.did ? "an order carried out on the one followed" : "an order lost without a word");
  return out;
}
