import { afterEach, beforeEach, expect, test } from "bun:test";
import { fleet, fleetStart } from "../src/fleet";
import { OwnLoss } from "../src/game/ownloss";
import { ourGroundPose } from "../src/game/place";
import { heliApi } from "../src/heli/api";
import { setGroundRelief } from "../src/system/our-surface";
import type { VesselId } from "../src/vessels";
import { flight, resetFlights, type Run } from "./helpers/flight";

// The screen of our own loss off another player's view, back over our craft as it was lost (game/ownloss.ts), on a real controller; the
// placing, the switch and the drawing noted. In a room, through the real session: tests/verify/room-heli-explore.test.ts (RHELI-8).

let run: Run;
let did: string[];
let refuse: boolean;
let loss: OwnLoss<{ why: string }>;
const CARD = { why: "The hull struck the ground" };
beforeEach(() => {
  setGroundRelief("earth", () => 700);
  const g = ourGroundPose("earth", 34.905, -117.884, 0);
  run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  run.fly(0.1);
  did = [];
  refuse = false;
  loss = new OwnLoss({
    camera: run.c,
    draw: (C) => void did.push(`draw ${C?.why}`),
    erase: () => void did.push("erase"),
    say: (why) => void did.push(`say ${why}`),
    fly: (kind) => {
      did.push(`fly ${kind}`);
      if (!refuse) fleet.active = kind;
    },
    placeAt: () => {
      did.push("place");
      run.c.newFlight();
    },
    hold: () => void did.push("hold"),
  });
});
afterEach(() => {
  setGroundRelief("earth", null);
  resetFlights();
  fleetStart(0, "ranger");
});
const took = () => did.splice(0);
/** his kind taken while he is followed */
const his = (kind: VesselId) => void (fleet.active = kind);
const heli = () => {
  expect(heliApi(run.c).fly("ec130")).toBeNull();
  return run.c.heliRun!;
};

test("our jet: its screen drawn, put away, back over it — placed, as it was set, still lost, the time held", () => {
  const { c } = run;
  c.airFlight.cfg.flaps = 0.5;
  c.airFlight.failure = CARD.why;
  loss.raise(CARD);
  expect([took(), loss.pending, loss.waits]).toEqual([[`draw ${CARD.why}`], true, false]);
  loss.begin();
  his("a320");
  expect([took(), loss.pending, loss.waits]).toEqual([["erase"], true, true]);
  loss.end();
  expect(took()).toEqual(["fly f35", "place", "hold", `draw ${CARD.why}`]);
  expect([c.airFlight.cfg.flaps, c.airFlight.failure]).toEqual([0.5, CARD.why]);
  // (nobody followed: each frame's call, nothing done)
  loss.end();
  expect(took()).toEqual([]);
});

test("placed somewhere: over with, its screen gone; not while another is followed, nor by the placing that gives the wreck back", () => {
  const { c } = run;
  expect(loss.placed()).toBe(false);
  loss.raise(CARD);
  took();
  expect([loss.placed(), took(), loss.pending]).toEqual([true, ["erase"], false]);
  expect(loss.placed()).toBe(false);
  // (as main.ts has it: every placing tells it, its own too)
  const told: boolean[] = [];
  const host = (loss as unknown as { host: { placeAt: () => void } }).host,
    own = host.placeAt;
  host.placeAt = () => {
    told.push(loss.placed());
    own();
  };
  c.airFlight.failure = CARD.why;
  loss.raise(CARD);
  loss.begin();
  his("a320");
  expect(loss.placed()).toBe(false);
  took();
  loss.end();
  expect([told, took(), loss.pending]).toEqual([[false], ["fly f35", "place", "hold", `draw ${CARD.why}`], true]);
  expect(loss.placed()).toBe(true);
});

test("our other screens: put away and drawn again as they were; come meanwhile, said and drawn at our return; closed or over with, gone", () => {
  const up = new Set<string>();
  const show = (id: string, line = id) =>
    loss.show(id, line, () => {
      did.push(`draw ${id}`);
      up.add(id);
      return { close: () => void (did.push(`close ${id}`), up.delete(id)), up: () => up.has(id) };
    });
  show("mission");
  show("lesson");
  expect([took(), loss.shown, loss.waiting]).toEqual([["draw mission", "draw lesson"], ["mission", "lesson"], []]);
  // (the lesson's closed by the player: not given back)
  up.delete("lesson");
  loss.begin();
  expect([took(), loss.shown, loss.waiting]).toEqual([["close mission"], [], ["mission"]]);
  show("report", "Landing: 18/20");
  expect([took(), loss.shown, loss.waiting]).toEqual([["say Landing: 18/20"], [], ["mission", "report"]]);
  // (told twice: once at our return; one over with meanwhile: not at all)
  show("report", "Landing: 19/20");
  loss.shut("mission");
  took();
  loss.end();
  expect([took(), loss.shown, loss.waiting]).toEqual([["draw report"], ["report"], []]);
  // (another in its place: the one before closed)
  show("report");
  expect(took()).toEqual(["close report", "draw report"]);
  loss.shut("report");
  expect([took(), loss.shown]).toEqual([["close report"], []]);
  // (with our loss's own: that one first, then these)
  loss.raise(CARD);
  show("mission");
  loss.begin(true);
  loss.end();
  expect(took()).toEqual([`draw ${CARD.why}`, "draw mission", "close mission", "erase", "hold", `draw ${CARD.why}`, "draw mission"]);
});

test("our helicopter: its wreck out of the switch's reach, shown again; a player of its own kind followed: no switch", () => {
  const { c } = run;
  const R = heli();
  R.flight.lost = "ground";
  loss.raise(CARD);
  loss.begin();
  expect(c.heliRun).toBeNull();
  took();
  let shown = 0;
  const show = c.heliShow;
  c.heliShow = () => (shown++, show.call(c));
  // (told twice: what was kept first stays)
  c.heliRun = { ...R };
  his("h145");
  loss.begin();
  loss.end();
  expect(took()).toEqual(["fly ec130", "hold", `draw ${CARD.why}`]);
  expect(c.heliRun).toBe(R);
  expect(shown).toBe(1);
  loss.begin();
  loss.end();
  expect(took()).toEqual(["erase", "hold", `draw ${CARD.why}`]);
});

test("our jet lost, a helicopter of ours left somewhere before: the jet placed, the helicopter ours again", () => {
  const R = heli();
  fleet.active = "f35";
  loss.raise(CARD);
  loss.begin();
  his("h145");
  loss.end();
  expect(took()).toContain("place");
  expect(run.c.heliRun).toBe(R);
});

test("our other craft as they were: no copy of his left where he is, ours of his kind back where it was", () => {
  const { c } = run;
  const at = c.activePoseNow()!;
  fleet.free = {};
  fleet.setFree("a320", at, c.nowTime());
  const ours = fleet.free.a320;
  loss.raise(CARD);
  loss.begin();
  // (as the switch does: ours of his kind taken, then his left with the jet)
  his("a320");
  delete fleet.free.a320;
  fleet.setFree("f35", at, c.nowTime());
  const fly = loss["host"].fly;
  loss["host"].fly = (kind) => {
    fly(kind);
    fleet.setFree("a320", at, c.nowTime());
    fleet.setFree("shuttle", at, c.nowTime());
  };
  loss.end();
  expect(Object.keys(fleet.free)).toEqual(["a320"]);
  expect(fleet.free.a320 === ours).toBe(true);
});

test("the switch refused: the screen alone, nothing placed", () => {
  loss.raise(CARD);
  loss.begin();
  his("a320");
  refuse = true;
  took();
  loss.end();
  expect(took()).toEqual(["fly f35", "hold", `draw ${CARD.why}`]);
});

test("an error while our craft is given back: told, and the screen there all the same", () => {
  loss.raise(CARD);
  loss.begin();
  run.c.netPlaceEarth = () => {
    throw new Error("no place");
  };
  took();
  expect(() => loss.end()).toThrow("no place");
  expect(took()).toEqual(["hold", `draw ${CARD.why}`]);
});

test("nothing lost: our helicopter untouched, nothing drawn; a choice taken meanwhile: nothing comes back", () => {
  const R = heli();
  loss.begin();
  expect(run.c.heliRun).toBe(R);
  loss.end();
  expect(took()).toEqual([]);
  loss.raise(CARD);
  loss.begin();
  loss.drop();
  took();
  loss.end();
  expect([took(), loss.pending]).toEqual([[], false]);
});

test("a loss told while another is followed: a line; its screen at our return", () => {
  loss.begin();
  loss.raise(CARD);
  expect(took()).toEqual([`say ${CARD.why}`]);
  loss.end();
  expect(took()).toEqual(["hold", `draw ${CARD.why}`]);
});

test("what sets our craft down after a loss in a room: now; another followed: at our return, in our craft, once", () => {
  let down = 0;
  const f = () => void down++;
  loss.owe("f35", f);
  expect(down).toBe(1);
  loss.begin();
  loss.owe("f35", f);
  his("a320");
  expect(down).toBe(1);
  loss.end();
  expect([down, took()]).toEqual([2, ["fly f35"]]);
  loss.begin();
  loss.end();
  expect(down).toBe(2);
  loss.begin();
  loss.owe("f35", f);
  loss.end();
  expect([down, took()]).toEqual([3, []]);
  loss.begin();
  loss.owe("f35", f);
  loss.drop();
  loss.end();
  expect(down).toBe(3);
});

test("out of the room under the screen: the time held; while another is followed, or nothing lost: not", () => {
  loss.left();
  loss.raise(CARD);
  took();
  loss.left();
  expect(took()).toEqual(["hold"]);
  loss.begin();
  took();
  loss.left();
  expect(took()).toEqual([]);
});
