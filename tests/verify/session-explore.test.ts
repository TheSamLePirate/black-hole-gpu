import { describe, expect, test } from "bun:test";
import { Session } from "../../src/game/session";
import { type ExploreAction, explore } from "./explorer";

// The flight's holders in a network room, explored on the REAL session (docs/PLAN-VERIFICATION-REELLE.md, lot V8): the menus that
// hold the game — the pause, the settings, the instructor, the title, the missions' choice (main.ts, each by `holdPause`) —, the
// resume (`paused = false`), a room joined and left, in every order up to the depth. Judged against the specification written
// here (the menus open, the room):
//   SES-1:ROOM-NEVER-HELD — in a room no menu holds the flight: the room's clock is common (NET-2 of the network graph);
//   SES-2:MENUS-HOLD — out of a room the flight is held exactly while a menu holds it (refcounted: one closed behind another
//   open never lets it go), the resume letting every holder go;
//   SES-3:HOLDER — (9 Dec 2026, the mutation bench's session domain: the four other holders never driven) the flight is held by
//   the first of what holds it, in the session's order — an automation's freeze, a menu (out of a room), the GPU lost, an
//   offline render, a replay —, runs only when nothing does, and the world moves unless frozen or paused.
//   (15 Dec 2026, PLAN-REGLAGES-MACHINES C5 — Sam's D7: the wait — the world not shown — holds it after the GPU's; solo only since
//   Sam's D26, 16 Dec 2026: in a room the wait holds nothing, SES-1 counts it with the menus)

// (depth 6: every state of the room and the five menus — 64 — is reached; with the four other holders, their mixes up to it)
const DEPTH = Math.max(6, Number(process.env.EXPLORE_DEPTH ?? 6));
const MENUS = ["pause", "settings", "instructor", "title", "mission-select"] as const;
const OTHERS = ["frozen", "gpu", "wait", "render", "replay"] as const;

interface W {
  s: Session;
  room: boolean;
  /** the specification's state: the menus holding now, the other holders on */
  open: Set<string>;
  on: Set<(typeof OTHERS)[number]>;
}

const setup = (): W => {
  const w = { room: false, open: new Set<string>(), on: new Set() } as W;
  w.s = new Session({ rendering: () => w.on.has("render"), replaying: () => w.on.has("replay"), inRoom: () => w.room });
  return w;
};
/** each of the other holders turned on and off as the game does it: __bh.freeze, the device lost and its first image, the world
 *  missing and shown again (main.ts from the wait state), a render's start and end (the renderer's offlineActive), a replay's
 *  (ReplayPlayer.active) */
const turn = (w: W, h: (typeof OTHERS)[number], on: boolean) => {
  if (on) w.on.add(h);
  else w.on.delete(h);
  if (h === "frozen") w.s.frozen = on;
  if (h === "gpu") w.s.gpuHeld = on;
  if (h === "wait") w.s.waitHeld = on;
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
  ...OTHERS.flatMap((h) => [
    { id: `${h}:on`, run: (w: W) => turn(w, h, true) },
    { id: `${h}:off`, run: (w: W) => turn(w, h, false) },
  ]),
];

/** the specification's holder: the first of what holds the flight, in the session's order */
function expected(w: W): string | null {
  if (w.on.has("frozen")) return "frozen";
  if (!w.room && w.open.size) return "paused";
  if (w.on.has("gpu")) return "gpu";
  if (w.on.has("wait") && !w.room) return "wait";
  if (w.on.has("render")) return "render";
  if (w.on.has("replay")) return "replay";
  return null;
}

function check(w: W): { id: string; why: string }[] {
  const v: { id: string; why: string }[] = [];
  const h = w.s.holder();
  if (w.room && (h === "paused" || h === "wait" || (!w.s.moving && !w.on.has("frozen"))))
    v.push({ id: "SES-1:ROOM-NEVER-HELD", why: `in a room: ${h}, menus ${[...w.open]}` });
  const want = expected(w);
  const moving = !w.on.has("frozen") && !(!w.room && w.open.size);
  if (h !== want || w.s.runs !== (want === null) || w.s.moving !== moving)
    v.push({
      id: "SES-3:HOLDER",
      why: `held by ${h ?? "nothing"} (runs ${w.s.runs}, moving ${w.s.moving}); expected ${want ?? "nothing"}, moving ${moving} — [${[...w.on]}], menus [${[...w.open]}], room ${w.room}`,
    });
  if (!w.room && w.s.paused !== w.open.size > 0)
    v.push({ id: "SES-2:MENUS-HOLD", why: `out of a room: ${h ?? "running"} with menus [${[...w.open]}]` });
  return v;
}

const spec = (depth = DEPTH) => ({
  setup,
  actions: ACTIONS,
  key: (w: W) => `${w.room}|${[...w.open].sort().join(",")}|${[...w.on].sort().join(",")}`,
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
    expect(r.reached.has("true|pause|")).toBe(true);
    expect(r.reached.has("false|pause,settings|")).toBe(true);
    // (every room × menus state — 64 — and the other holders mixed with them)
    const rooms = new Set([...r.reached.keys()].map((k) => k.split("|").slice(0, 2).join("|")));
    expect(rooms.size).toBe(64);
    expect(r.reached.has("false|pause|frozen,gpu")).toBe(true);
    expect(r.reached.has("true||gpu,render,replay")).toBe(true);
    // (the wait in a room and under a menu: held by it, by the menu first)
    expect(r.reached.has("true||wait")).toBe(true);
    expect(r.reached.has("false|pause|render,wait")).toBe(true);
  });

  test("witness SES-3: the wait forgotten by the holder — the flight run blind while the world cannot be shown — is seen", () => {
    const was = Session.prototype.holder;
    Session.prototype.holder = function (this: Session) {
      const h = was.call(this);
      return h === "wait" ? null : h;
    };
    try {
      const ids = new Set(explore(spec(2)).counterexamples.map((c) => c.invariant));
      expect(ids.has("SES-3:HOLDER")).toBe(true);
    } finally {
      Session.prototype.holder = was;
    }
  });

  test("witness SES-3: the GPU's loss forgotten by the holder — the flight run without an image — is seen", () => {
    const was = Session.prototype.holder;
    Session.prototype.holder = function (this: Session) {
      const h = was.call(this);
      return h === "gpu" ? null : h;
    };
    try {
      const ids = new Set(explore(spec(2)).counterexamples.map((c) => c.invariant));
      expect(ids.has("SES-3:HOLDER")).toBe(true);
    } finally {
      Session.prototype.holder = was;
    }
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
