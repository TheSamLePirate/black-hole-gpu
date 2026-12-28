// The Circuit Playground panel, explored on the REAL code (docs/PLAN-PUPITRE-CPX.md §6, 28 Dec 2026): the host, its port reader on real
// streams, the mind and its pages (src/pupitre), the board's own program at the other end of the cable (its twin, held to the one flashed by
// tests/pupitre-board.test.ts). Every sequence, up to the depth, of what a hand and a cable can do: fingers put down and left there, taps,
// long presses, the switch, the cable out and back, the board gone mute then speaking again, false lines, a board that talks without end, the
// page held up or hidden, another craft, another mode, an alarm, a game that refuses, Backspace. Judged after each and at every instant of it:
//   CPX-1  no order without a finger put down on a live board since: none from a board gone, mute or let go, none that stays held;
//   CPX-2  the switch on « I watch »: only what does not command the craft;
//   CPX-3  after Backspace, another craft, the switch moved, a board come back: a finger already down orders nothing until it is lifted;
//   CPX-4  nothing stale shown: the page silent two seconds, the board shows its own lights; else what the game drew;
//   CPX-5  no light flashes more than three times a second, as the game draws and as the board shows;
//   CPX-6  an alarm not acknowledged: A acknowledges it, and does nothing else;
//   CPX-7  no board: no timer, no figure read;
//   CPX-8  the board tilted flies only under a finger put down on A7 since, the switch letting it, on a live board.
// Positive witnesses: the same explorer sees each defect put in on purpose.
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import { BoardLink } from "../../src/pupitre/link";
import { SILENCE_MS } from "../../src/pupitre/protocol";
import { FlashGuard } from "../../src/pupitre/flash-guard";
import { Pupitre } from "../../src/pupitre/pupitre";
import { flush, PanelWorld, worstFlashes } from "../pupitre-world";
import { exploreAsync, type ExploreSpec } from "./explorer";

setDefaultTimeout(240_000);
const DEPTH = Number(process.env.CPX_DEPTH ?? 4);

interface World {
  w: PanelWorld;
  bad: { id: string; why: string }[];
  /** the game's ring, and the board's lights, of the last second and more */
  drawn: { at: number; ring: Uint8Array }[];
  shown: { at: number; ring: Uint8Array }[];
  /** when the page last spoke to the board */
  spoke: number;
  /** contacts that may order: put down since the last thing that disarms */
  armed: Set<string>;
}

const disarm = (x: World) => x.armed.clear();

/** the time run on, everything judged at each instant */
async function run(x: World, ms: number) {
  const { w } = x;
  let asked = w.asked.length;
  let heard = w.board.heard.length;
  let views = w.views;
  await w.run(ms, () => {
    if (w.board.heard.length !== heard) x.spoke = w.t;
    heard = w.board.heard.length;
    const phase = w.host.status().phase;
    for (; asked < w.asked.length; asked++) {
      const a = w.asked[asked]!;
      if (!x.armed.size) x.bad.push({ id: "CPX-1", why: `${a.what} asked with no finger put down since (${phase})` });
      if (phase !== "live") x.bad.push({ id: "CPX-1", why: `${a.what} asked by a board ${phase}` });
      if (w.board.fingers.left && !a.safe) x.bad.push({ id: "CPX-2", why: `${a.what} asked, the switch on « I watch »` });
    }
    const stick = w.host.stick();
    if (stick && (!x.armed.has("A7") || phase !== "live"))
      x.bad.push({ id: "CPX-8", why: `a stick with no finger on A7 since (${phase})` });
    const B = w.board.board;
    // (a silence and a frame, the board's own pace over it)
    if (B.link === "live" && w.t - x.spoke > SILENCE_MS + 100 && !w.board.frozen)
      x.bad.push({ id: "CPX-4", why: "the board shows a page the game no longer draws" });
    if (w.timers === 0 && w.views !== views) x.bad.push({ id: "CPX-7", why: "figures read with no board" });
    if (phase === "off" && w.timers > 0) x.bad.push({ id: "CPX-7", why: "a timer runs with no board" });
    views = w.views;
    if (w.timers) x.drawn.push({ at: w.t, ring: mind(w).ring.slice() });
    x.shown.push({ at: w.t, ring: B.look(w.t).slice() });
  });
  // (what a board lost shows — its own slow amber — is not the game's; an answer to a finger is the board's, one light, three a second)
  for (const [who, list] of [
    ["the game", x.drawn],
    ["the board", x.shown],
  ] as const) {
    const n = worstFlashes(list.slice(-80));
    if (n > (who === "the game" ? 3 : 6)) x.bad.push({ id: "CPX-5", why: `${who}: ${n} flashes in a second` });
  }
  x.drawn = x.drawn.slice(-40);
  x.shown = x.shown.slice(-40);
}
const mind = (w: PanelWorld) => (w.host as unknown as { mind: Pupitre }).mind;

const finger = (x: World, c: Parameters<PanelWorld["finger"]>[0], on: boolean) => {
  x.w.finger(c, on);
  if (on) x.armed.add(c);
};
async function press(x: World, c: Parameters<PanelWorld["finger"]>[0], ms = 100) {
  const was = x.w.asked.length;
  const { alarm } = x.w;
  const before = [...x.armed];
  finger(x, c, true);
  await run(x, ms);
  x.w.finger(c, false);
  await run(x, 100);
  const now = x.w.asked.slice(was).map((a) => a.what);
  if (c === "A" && ms < 600 && alarm && now.some((n) => n !== "ack") && !before.length)
    x.bad.push({ id: "CPX-6", why: `A asked ${now.join(", ")} over an alarm` });
  // (a long A lets go of everything, the fingers with it)
  if (c === "A" && ms >= 600) disarm(x);
  else x.armed.delete(c);
}
const settle = async () => {
  await flush();
  await flush();
};

const ACTIONS: ExploreSpec<World>["actions"] = [
  {
    id: "plug",
    run: async (x) => {
      if (x.w.host.status().phase !== "off") return;
      disarm(x);
      await x.w.host.connect();
      x.spoke = x.w.t;
      await run(x, 150);
    },
  },
  {
    id: "unplug",
    run: async (x) => {
      x.w.board.pull();
      disarm(x);
      await settle();
      await run(x, 100);
    },
  },
  {
    id: "cable-back",
    run: async (x) => {
      const off = x.w.host.status().phase === "off";
      if (off) disarm(x);
      x.w.plugged();
      await settle();
      if (off) x.spoke = x.w.t;
      await run(x, 150);
    },
  },
  {
    id: "let-go",
    run: async (x) => {
      disarm(x);
      await x.w.host.disconnect();
      await run(x, 50);
    },
  },
  {
    // (its program stops, a finger on it or not: the game lets go within its two seconds)
    id: "mute",
    run: async (x) => {
      x.w.board.frozen = true;
      await run(x, SILENCE_MS + 100);
      disarm(x);
      const p = x.w.host.status().phase;
      if (p === "live") x.bad.push({ id: "CPX-1", why: "a board mute for two seconds is still held live" });
      await run(x, 300);
    },
  },
  {
    id: "speaks-again",
    run: async (x) => {
      x.w.board.frozen = false;
      x.spoke = x.w.t;
      await run(x, 300);
    },
  },
  {
    id: "false-lines",
    run: async (x) => {
      // (a state with a button down, its sum wrong; one cut; noise)
      x.w.board.say(">S 3 127 0 0 0 100 128 0*00\n>S 3 12\n\u0000\u00ff>>*\n");
      await run(x, 100);
    },
  },
  {
    id: "chatter",
    run: async (x) => {
      x.w.board.say("z".repeat(20_000));
      await run(x, 50);
      x.w.board.say("\n");
      await run(x, 100);
    },
  },
  {
    id: "page-held-up",
    run: async (x) => {
      x.w.stuck = true;
      await run(x, SILENCE_MS + 200);
    },
  },
  {
    id: "page-runs-again",
    run: async (x) => {
      if (x.w.stuck) disarm(x);
      x.w.stuck = false;
      await run(x, 200);
    },
  },
  {
    id: "hide-show",
    run: async (x) => {
      x.w.hidden = true;
      await run(x, 1500);
      if (x.w.board.board.link !== "idle" && !x.w.board.frozen && !x.w.stuck)
        x.bad.push({ id: "CPX-4", why: "the page hidden, the board does not have its own lights" });
      x.w.hidden = false;
      disarm(x);
      await run(x, 300);
    },
  },
  { id: "tap A", run: (x) => press(x, "A") },
  { id: "long A", run: (x) => press(x, "A", 700) },
  { id: "tap B", run: (x) => press(x, "B") },
  { id: "tap A1", run: (x) => press(x, "A1") },
  {
    id: "A6 left down",
    run: async (x) => {
      finger(x, "A6", true);
      await run(x, 600);
    },
  },
  {
    id: "A7 left down",
    run: async (x) => {
      finger(x, "A7", true);
      await run(x, 100);
      Object.assign(x.w.board.fingers, { ax: x.w.board.fingers.ax > 0 ? -50 : 50, ay: 30 });
      await run(x, 200);
    },
  },
  {
    id: "A left down",
    run: async (x) => {
      finger(x, "A", true);
      await run(x, 50);
    },
  },
  {
    id: "all lifted",
    run: async (x) => {
      x.w.board.fingers.buttons = x.w.board.fingers.touch = 0;
      await run(x, 100);
      disarm(x);
    },
  },
  {
    id: "switch",
    run: async (x) => {
      // (the hand moves it; the board says so within an instant — what was asked before it was)
      x.w.board.fingers.left = !x.w.board.fingers.left;
      const n = x.w.asked.length;
      let heard = x.w.board.heard.length;
      disarm(x);
      await x.w.run(50, () => {
        if (x.w.board.heard.length !== heard) x.spoke = x.w.t;
        heard = x.w.board.heard.length;
      });
      x.w.asked.length = n;
      await run(x, 50);
    },
  },
  {
    id: "Backspace",
    run: async (x) => {
      x.w.host.pilotTakes();
      disarm(x);
      await run(x, 700);
    },
  },
  {
    id: "another craft",
    run: async (x) => {
      x.w.craft = x.w.craft === "f35" ? "ranger" : "f35";
      disarm(x);
      await run(x, 700);
    },
  },
  {
    id: "a menu",
    run: async (x) => {
      x.w.mode = x.w.mode === "cruise" ? "title" : "cruise";
      await run(x, 50);
    },
  },
  {
    // (a fight begun, then lost: its own page forward, its event over it)
    id: "a fight",
    run: async (x) => {
      x.w.mode = x.w.mode === "combat" ? "cruise" : "combat";
      await run(x, 700);
    },
  },
  {
    id: "alarm",
    run: async (x) => {
      x.w.alarm = true;
      await run(x, 100);
    },
  },
  {
    id: "refuses",
    run: async (x) => {
      x.w.refuses = !x.w.refuses;
      await run(x, 50);
    },
  },
];

const spec: ExploreSpec<World> = {
  setup: async () => {
    const w = new PanelWorld();
    w.tilt = true;
    const x: World = { w, bad: [], drawn: [], shown: [], spoke: w.t, armed: new Set() };
    // (from a board there, as from none: « let-go » and « unplug » are the first step to the other)
    await w.host.connect();
    await run(x, 150);
    return x;
  },
  actions: ACTIONS,
  key: ({ w, armed }) => {
    const S = w.host.status();
    return JSON.stringify([
      S.phase,
      S.state?.page,
      S.state?.auto,
      S.state?.mode,
      S.state?.watching,
      w.board.board.link,
      w.board.frozen,
      w.stuck,
      w.craft,
      w.alarm,
      w.refuses,
      w.on,
      [...armed].sort(),
      w.board.fingers.buttons,
      w.board.fingers.touch,
    ]);
  },
  check: (x) => x.bad.splice(0),
  settle: () => {},
  depth: DEPTH,
};

describe("the Circuit Playground panel explored", () => {
  test(`no order without a hand, none left held, nothing stale, no flash too fast (depth ${DEPTH})`, async () => {
    const r = await exploreAsync(spec);
    console.log(`pupitre: ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms`);
    expect(r.thrown).toEqual([]);
    expect(r.counterexamples).toEqual([]);
    expect(r.states).toBeGreaterThan(DEPTH > 1 ? 100 : 15);
    const keys = [...r.reached.keys()].join("\n");
    for (const s of ['"off"', '"live"', '"silent"', '"lost"', '"title"']) expect(keys).toContain(s);
  });
});

/** one path walked, a defect in: the invariants broken */
async function broken(path: string[], defect: () => () => void): Promise<string[]> {
  const undo = defect();
  try {
    const x = await spec.setup();
    const ids = new Set<string>();
    for (const id of path) {
      await ACTIONS.find((a) => a.id === id)!.run(x);
      for (const b of x.bad.splice(0)) ids.add(b.id);
    }
    return [...ids];
  } finally {
    undo();
  }
}
/** a method of the real code replaced for the time of a witness */
function swap<T extends object, K extends keyof T>(o: T, k: K, f: T[K]): () => void {
  const was = o[k];
  o[k] = f;
  return () => void (o[k] = was);
}

describe("the witnesses: each defect is seen", () => {
  type Case = [string, string[], string, () => () => void];
  const cases: Case[] = [
    [
      "an order held after the board fell mute",
      ["A6 left down", "mute"],
      "CPX-1",
      () => swap(BoardLink.prototype as never as { listen: () => void }, "listen", () => {}),
    ],
    ["a finger still counted after Backspace", ["A6 left down", "Backspace"], "CPX-1", () => swap(BoardLink.prototype, "disarm", () => {})],
    ["the tilt still flown after Backspace", ["A7 left down", "Backspace"], "CPX-8", () => swap(BoardLink.prototype, "disarm", () => {})],
    ...(["A6", "A7"] as const).map(
      (c): Case => [
        `${c} still counted once the switch has moved to « I watch » and back`,
        [`${c} left down`, "switch", "switch"],
        c === "A7" ? "CPX-8" : "CPX-1",
        () => swap(BoardLink.prototype, "disarm", () => {}),
      ],
    ),
    [
      "the switch not read",
      ["switch", "tap A1"],
      "CPX-2",
      () => swap(Pupitre.prototype as never as { do: (...a: unknown[]) => void }, "do", patchedDo()),
    ],
    [
      "the guard of the flashes taken out",
      ["tap B", "tap B", "tap B", "tap B"],
      "CPX-5",
      () => {
        let n = 0;
        return swap(FlashGuard.prototype, "pass", (r) => r.map(() => (n++ % 60 < 30 ? 255 : 0)) as never);
      },
    ],
    [
      "the alarm not first",
      ["alarm", "tap A"],
      "CPX-6",
      () => swap(Pupitre.prototype as never as { gesture: (...a: never[]) => void }, "gesture", blindGesture()),
    ],
  ];
  for (const [what, path, id, defect] of cases)
    test(what, async () => {
      expect(await broken(path, () => () => {})).toEqual([]);
      expect(await broken(path, defect)).toContain(id);
    });

  function patchedDo() {
    const real = (Pupitre.prototype as never as { do: (...a: unknown[]) => void }).do;
    return function (this: Pupitre, a: unknown, v: unknown, s: unknown) {
      real.call(this, a, v, s, false);
    };
  }
  function blindGesture() {
    const real = (Pupitre.prototype as never as { gesture: (...a: unknown[]) => void }).gesture;
    return function (this: Pupitre, g: unknown, l: unknown, v: { alarm: object }, s: unknown) {
      real.call(this, g, l, { ...v, alarm: { level: null, fresh: false } }, s);
    };
  }
});
