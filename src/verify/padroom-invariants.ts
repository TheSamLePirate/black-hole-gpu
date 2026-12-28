// The launch pads in a room, judged (docs/PLAN-RESEAU-APPAREILS.md A2) on the live controller and what the room told it, never on the
// intentions of the code that made them; the explorer (tests/verify/room-pads-explore.test.ts) judges every sequence of two players by them:
//   RPAD-1:ONE-A-PAD   never two Shuttles on one pad while the other pad is free — the later comer's goes there (his count not running);
//   RPAD-2:ONE-STACK   at a pad: one Shuttle's stack drawn at most by the pads, none where another's Shuttle carries its own or has just left,
//                      no Shuttle of the scenery where a player's stands or has left; and its towers as its pilot has them;
//   RPAD-3:LET-GO      a piece falling off another's Shuttle only after it let one go: two boosters and a tank, at most, each of his launches;
//   RPAD-4:PRESENT     nothing told of a pad by a player not in our room; nothing at all once out of it;
//   RPAD-5:LAUNCH      another's launch played: his, told, his tank under him, its engines between nothing and all, its place finite — and never
//                      over a launch of ours;
//   RPAD-6:TOLD        what we tell is what our pads hold, and the others' pages read it whole.
import type { CameraController } from "../controls";
import { launchSource } from "../controller/launchfx";
import { padFrames } from "../controller/launchpad";
import { netFrame } from "../controller/netcraft";
import { padTold, readPadTold, standsAt } from "../controller/padroom";

export interface RoomSeen {
  /** our slot; null: out of any room */
  me: number | null;
  /** the slots of the others in it */
  others: readonly number[];
  /** how many times each let its boosters, its tank go (the script's own count) */
  letGo: { boosters: number; tank: number };
}
export function padRoomViolations(c: CameraController, seen: RoomSeen): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  const say = (id: string, why: string) => out.push({ id, why });
  const P = c.pads;
  const R = P.room;
  const stands = (v: { who: string }) => v.who !== "gone";
  if (P.on && !P.count?.running) {
    const by = [...R.told].filter(([, v]) => stands(v));
    const here = by.find(([slot, v]) => v.id === P.on && seen.me !== null && slot < seen.me);
    const other = by.some(([, v]) => v.id !== P.on);
    if (here && !other) say("RPAD-1:ONE-A-PAD", `ours and slot ${here[0]}'s both on ${P.on}`);
  }
  // (the pads' own drawing, from an eye at each: the meshes standing at the vehicle's place)
  const shown = c.padShips();
  padFrames().forEach((F, k) => {
    const at = shown.filter((s) => s.pad?.id === k);
    if (!at.length) return;
    const tanks = at.filter((s) => s.id === "shuttle-tank").length;
    const decor = at.filter((s) => s.id === "shuttle").length;
    const theirs = standsAt(F);
    const told = R.at(F.site.id);
    const mine = P.on === F.site.id;
    if (tanks > 1) say("RPAD-2:ONE-STACK", `${tanks} stacks on ${F.site.id}`);
    if (!mine && theirs?.state.vis.shuttle?.tank && tanks)
      say("RPAD-2:ONE-STACK", `a stack on ${F.site.id}, slot ${theirs.slot}'s own there`);
    if (!mine && theirs && decor) say("RPAD-2:ONE-STACK", `the scenery's Shuttle in slot ${theirs.slot}'s on ${F.site.id}`);
    if (!mine && told && told.v.who === "gone" && (tanks || decor)) say("RPAD-2:ONE-STACK", `a Shuttle on ${F.site.id}, just left`);
  });
  const by = c.loose.filter((q) => q.by !== undefined);
  const n = (id: string) => by.filter((q) => q.id === id).length;
  if (n("shuttle-srb") > 2 * seen.letGo.boosters || n("shuttle-tank") > seen.letGo.tank)
    say("RPAD-3:LET-GO", `${n("shuttle-srb")} boosters and ${n("shuttle-tank")} tanks falling, let go ${JSON.stringify(seen.letGo)}`);
  for (const slot of R.told.keys())
    if (seen.me === null || !seen.others.includes(slot)) say("RPAD-4:PRESENT", `slot ${slot}'s pad kept, not in the room`);
  const L = launchSource(c);
  if (L && L.slot !== null) {
    const s = netFrame.ships.find((x) => x.slot === L.slot);
    if (!s || !R.told.has(L.slot) || !s.state.vis.shuttle?.tank) say("RPAD-5:LAUNCH", `slot ${L.slot}'s launch played, not under way`);
    if (![...L.at, ...L.ax.flat(), ...L.level, L.mach].every(Number.isFinite)) say("RPAD-5:LAUNCH", `slot ${L.slot}'s launch nowhere`);
    // (the main engines at 104.5 % of their rated thrust, 109 in an abort)
    if (L.level.length !== 5 || L.level.some((x) => x < 0 || x > 1.1)) say("RPAD-5:LAUNCH", `engines at ${L.level}`);
    if (c.ascent || (P.count?.running && P.count.t > -20)) say("RPAD-5:LAUNCH", "another's launch played over ours");
  }
  const mine = padTold(c);
  const read = readPadTold(JSON.parse(JSON.stringify(mine)));
  if ((mine === null) !== (!P.on && !P.parked && !P.flown)) say("RPAD-6:TOLD", `told ${mine?.id ?? "nothing"}, on ${P.on}`);
  if (JSON.stringify(read) !== JSON.stringify(mine)) say("RPAD-6:TOLD", "what we tell is not what the others read");
  return out;
}
