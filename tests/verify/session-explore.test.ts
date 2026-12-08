import { describe, expect, test } from "bun:test";
import { Session } from "../../src/game/session";
import { type ExploreAction, explore } from "./explorer";

// The flight's holders in a network room, explored on the REAL session (docs/PLAN-VERIFICATION-REELLE.md, lot V8): the menus that
// hold the game — the pause, the settings, the instructor, the title, the missions' choice (main.ts, each by `holdPause`) —, the
// resume (`paused = false`), a room joined and left, in every order up to the depth. Judged against the specification written
// here (the menus open, the room):
//   SES-1:ROOM-NEVER-HELD — in a room no menu holds the flight: the room's clock is common (NET-2 of the network graph);
//   SES-2:MENUS-HOLD — out of a room the flight is held exactly while a menu holds it (refcounted: one closed behind another
//   open never lets it go), the resume letting every holder go.

// (depth 6: every state — the room in or out × each set of the five menus, 64 — is reached)
const DEPTH = Math.max(6, Number(process.env.EXPLORE_DEPTH ?? 6));
const MENUS = ["pause", "settings", "instructor", "title", "mission-select"] as const;

interface W {
  s: Session;
  room: boolean;
  /** the specification's state: the menus holding now */
  open: Set<string>;
}

const setup = (): W => {
  const w = { room: false, open: new Set<string>() } as W;
  w.s = new Session({ rendering: () => false, replaying: () => false, inRoom: () => w.room });
  return w;
};

const ACTIONS: ExploreAction<W>[] = [
  ...MENUS.flatMap((m) => [
    {
      id: `${m}:open`,
      run: (w: W) => {
        w.s.holdPause(m, true);
        w.open.add(m);
      },
    },
    {
      id: `${m}:close`,
      run: (w: W) => {
        w.s.holdPause(m, false);
        w.open.delete(m);
      },
    },
  ]),
  {
    id: "resume",
    run: (w) => {
      w.s.paused = false;
      w.open.clear();
    },
  },
  { id: "join", run: (w) => void (w.room = true) },
  { id: "leave", run: (w) => void (w.room = false) },
];

function check(w: W): { id: string; why: string }[] {
  const v: { id: string; why: string }[] = [];
  const h = w.s.holder();
  if (w.room && (h === "paused" || !w.s.moving)) v.push({ id: "SES-1:ROOM-NEVER-HELD", why: `in a room: ${h}, menus ${[...w.open]}` });
  if (!w.room && (h === "paused") !== w.open.size > 0)
    v.push({ id: "SES-2:MENUS-HOLD", why: `out of a room: ${h ?? "running"} with menus [${[...w.open]}]` });
  return v;
}

const spec = (depth = DEPTH) => ({
  setup,
  actions: ACTIONS,
  key: (w: W) => `${w.room}|${[...w.open].sort().join(",")}`,
  check: (w: W) => check(w),
  settle: () => {},
  depth,
});

describe("V8 — the flight's holders and the room's clock, on the real session", () => {
  test(`every sequence of menus, resumes, joins and leaves up to depth ${DEPTH}`, () => {
    const r = explore(spec());
    console.log(`  ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms`);
    expect(r.thrown).toEqual([]);
    expect(r.counterexamples).toEqual([]);
    // (the room and the menus both reached: in a room with a menu open, and out of it)
    expect(r.reached.has("true|pause")).toBe(true);
    expect(r.reached.has("false|pause,settings")).toBe(true);
    expect(r.states).toBe(64);
  });

  test("witness SES-1: the session without its room rule — a menu opened in a room holds the room's flight", () => {
    const d = Object.getOwnPropertyDescriptor(Session.prototype, "paused")!;
    Object.defineProperty(Session.prototype, "paused", {
      ...d,
      get(this: Session) {
        return (
          (this as unknown as { legacyPaused: boolean }).legacyPaused ||
          (this as unknown as { pauseHolders: Set<string> }).pauseHolders.size > 0
        );
      },
    });
    try {
      const ids = new Set(explore(spec(2)).counterexamples.map((c) => c.invariant));
      expect(ids.has("SES-1:ROOM-NEVER-HELD")).toBe(true);
    } finally {
      Object.defineProperty(Session.prototype, "paused", d);
    }
  });

  test("witness SES-2: the holders not refcounted — one menu closed lets the flight go behind another open", () => {
    const was = Session.prototype.holdPause;
    Session.prototype.holdPause = function (this: Session, _id: string, on: boolean) {
      const H = (this as unknown as { pauseHolders: Set<string> }).pauseHolders;
      if (on) H.add("menu");
      else H.clear();
    };
    try {
      const ids = new Set(explore(spec(2)).counterexamples.map((c) => c.invariant));
      expect(ids.has("SES-2:MENUS-HOLD")).toBe(true);
    } finally {
      Session.prototype.holdPause = was;
    }
  });
});
