// Helicopters in a room, judged (docs/PLAN-RESEAU-APPAREILS.md A4, A5) on the live controller and session, never on the intentions of the code
// that made them; the explorer (tests/verify/room-heli-explore.test.ts) judges every sequence of two players by them:
//   RHELI-1:PRESENT   nothing told of a rescue by a player not in our room; nothing at all once out of it;
//   RHELI-2:WING      a helicopter flies itself on the wing only of a player in our room, heard, off the ground; its place found, no farther than
//                     it would let go, and nothing else flying it at once;
//   RHELI-3:STANDS    what another's rescue stands about us is what he told, each at a finite place;
//   RHELI-4:FOLLOWED  the craft shown as followed is the one followed, of the kind we show, its pilot in our room — else none;
//   RHELI-5:TOLD      what we tell of our rescue is read whole by the others' pages;
//   RHELI-6:DOCK      a helicopter flown has no docking aid: the last craft's gone with it;
//   RHELI-7:QUIET     another's craft followed: said to be his, and no alarm of ours on it — no warning, no caution, no system's figure;
//   RHELI-8:CARD      the screen of our own loss never over another's view; back at our controls it is up again, over our craft, still lost.
import type { CameraController } from "../controls";
import { WING_LOST } from "../controller/heliform";
import { readTaskTold, taskTold } from "../controller/helinet";
import { fleet } from "../fleet";
import type { NetShip } from "../controller/netcraft";
import { alertsOf } from "../ui/hud/alerts";

export interface HeliRoomSeen {
  /** the slots of the others in our room (none: out of any) */
  others: readonly number[];
  /** those heard flying off the ground */
  flying: readonly number[];
  followed: NetShip | null;
  /** whose view we follow */
  follow: number | null;
  /** the screen of our loss (game/ownloss.ts): there is one, it is on the picture, whose craft it is about (null: the pilot took another) */
  loss?: { pending: boolean; drawn: boolean; kind: string | null };
}
export function heliRoomViolations(c: CameraController, seen: HeliRoomSeen): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  const say = (id: string, why: string) => out.push({ id, why });
  const told = c.roomTasks.told;
  for (const slot of told.keys()) if (!seen.others.includes(slot)) say("RHELI-1:PRESENT", `slot ${slot}'s rescue kept, not in the room`);
  const F = c.flownHeli();
  const go = c.heliRun?.go;
  const p = F ? go?.to[0] : null;
  const W = p?.wing;
  if (W) {
    if (!seen.others.includes(W.slot)) say("RHELI-2:WING", `on slot ${W.slot}'s wing, not in the room`);
    else if (!seen.flying.includes(W.slot)) say("RHELI-2:WING", `on slot ${W.slot}'s wing, not heard flying`);
    const d = Math.hypot(...F!.offsetTo(p!.lat, p!.lon));
    if (!(d < WING_LOST + 200)) say("RHELI-2:WING", `its place ${d} m off`);
    const up = Object.values(F!.afcs.up).some((x) => x !== null);
    if (up || c.heliRun!.tour || go!.to.length !== 1) say("RHELI-2:WING", "something else flies it at once");
  }
  const ids = new Set([...told.values()].flatMap((v) => v.things.map((q) => q.id)));
  for (const s of c.roomTaskShips())
    if (!ids.has(s.id as never) || ![...s.rel, ...s.axes.flat()].every(Number.isFinite)) say("RHELI-3:STANDS", `${s.id} at ${s.rel}`);
  const H = seen.followed;
  if (H && (H.slot !== seen.follow || !seen.others.includes(H.slot) || H.id !== fleet.active))
    say("RHELI-4:FOLLOWED", `slot ${H.slot}'s ${H.id} shown, ${seen.follow} followed in a ${fleet.active}`);
  if (F && (c.dockInfo || c.dockedView))
    say("RHELI-6:DOCK", `the docking aid of ${c.dockInfo?.title ?? "a station"} over a ${fleet.active}`);
  if (c.followsOther !== (seen.follow !== null && !!c.puppet))
    say("RHELI-7:QUIET", `${seen.follow === null ? "nobody" : `slot ${seen.follow}`} followed, told ${c.followsOther}`);
  if (seen.follow !== null && c.puppet) {
    const A = alertsOf({ ...c.flightInfo(), animate: true, fmtM: () => "" }).filter((a) => a.level !== "advisory");
    if (A.length) say("RHELI-7:QUIET", `${A.map((a) => a.id).join(", ")} over slot ${seen.follow}'s craft`);
    if (c.systemsInfo()) say("RHELI-7:QUIET", `our ${fleet.active}'s systems shown for his`);
  }
  const L = seen.loss;
  if (L) {
    if (seen.follow !== null && L.drawn) say("RHELI-8:CARD", `our loss over slot ${seen.follow}'s view`);
    if (seen.follow === null && L.drawn !== L.pending)
      say("RHELI-8:CARD", L.pending ? "our loss waits, nobody followed" : "a screen of no loss");
    if (seen.follow === null && L.pending && L.kind) {
      if (fleet.active !== L.kind) say("RHELI-8:CARD", `the ${L.kind} lost, a ${fleet.active} under its screen`);
      else if (!c.airFlight.failure || (F && !F.lost)) say("RHELI-8:CARD", `the ${L.kind} under its screen is not lost`);
    }
  }
  const mine = taskTold(c);
  if (mine && JSON.stringify(readTaskTold(JSON.parse(JSON.stringify(mine)))) !== JSON.stringify(mine))
    say("RHELI-5:TOLD", `our ${mine.id} not read whole`);
  return out;
}
