import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { NetClient } from "../../src/net/client";
import { CrewGate, CrewInbox } from "../../src/net/crewcmd";
import { CrewExec } from "../../src/ui/crew-exec";
import { flightViolations } from "../../src/verify/flight-invariants";
import { flightKey, guidanceOn, holdsOn } from "../../src/verify/flight-state";
import type { Run } from "../helpers/flight";
import { type ExploreAction, type ExploreSpec, explore, exploreAsync } from "./explorer";
import { teardownWorld, WORLDS } from "./flight-world";
import { type NetSessionT, page, pilotSession, startRooms, until } from "./room-world";

// Two players' programs in one room, through the REAL room server (docs/PLAN-VERIFICATION-REELLE.md, lot V8): the pilot's game — its
// real NetSession (ui/netsession.ts: the room's events heard, the crew's inbox, the executor) on the real controller of the F-35B
// over Edwards —, Ann's crew console and Bob, a second pilot, each a real NetClient on a real Bun server with real WebSockets
// (server/rooms.ts, as tests/net-rooms.test.ts starts it). Their actions in every order up to the depth: Ann's orders (one, the
// same again, a burst), Bob's order, the pilot's lock and Backspace, Ann and the pilot leaving. Judged:
//   ROOM-1:ANSWERED-ONCE — no order answered twice at the console; each order of Ann's, both in the room, answered;
//   ROOM-2:BURST-BOUNDED — a burst of orders answered no further than the inbox's burst (NET-25), the rest dropped unanswered;
//   ROOM-3:CREW-ONLY — another pilot's order acts on nothing (only a crew screen gives orders);
//   (once Ann or the pilot is out of the room the server relays nothing — its routing is tests/net-rooms.test.ts's: the leaves stay
//   in the alphabet for what follows them, no invariant of their own, none of our code to mutate there);
//   ROOM-5:LOCKED-NOTHING — under the pilot's lock, nothing acts;
//   and the flight's FLT-1…7 on the pilot's controller.
// The page the session needs: a document stood in for its import and its frames (its audio engine, the tab's visibility), no more.

setDefaultTimeout(600_000);
const DEPTH = Number(process.env.EXPLORE_DEPTH ?? 2);
const BURST = 12;
/** the inbox's burst (net/crewcmd.ts CrewInbox, its default) */
const INBOX_BURST = (new CrewInbox() as unknown as { burst: number }).burst;
const INBOX_RATE = (new CrewInbox() as unknown as { rate: number }).rate;

const { url, stop } = startRooms("verify");
afterAll(stop);

interface W {
  run: Run;
  ns: NetSessionT;
  pilot: NetClient;
  ann: NetClient;
  bob: NetClient;
  /** the answers Ann's console heard, by order id */
  acks: Map<string, { n: number; ok: boolean }>;
  bobAcks: Set<string>;
  n: number;
  /** the ids the current action sent, and whose */
  sent: { id: string; from: "ann" | "bob" }[];
  last: Record<string, unknown> | null;
  /** when Ann's burst emptied her inbox [ms] — over the pace, an order is dropped unanswered by design (audit NET-25) */
  burstAt: number;
}

let devices = 0;
async function setup(): Promise<W> {
  const run = WORLDS[0]!.setup();
  const id = ++devices;
  const mk = (name: string) => new NetClient({ url, build: "test", id: { device: `${name}-${id}`, name, colour: "#ff8800" } });
  const pilot = mk("Pia");
  const ann = mk("Ann");
  const bob = mk("Bob");
  const { code } = await pilot.create(`VFY${id}`, 0);
  await ann.join(code, "instruments");
  await bob.join(code, "pilot");
  if (!(await until(() => pilot.room?.members.length === 3 && pilot.clock.synced, 3000))) throw new Error("the room did not gather");
  const ns = pilotSession(run, pilot);
  const w: W = { run, ns, pilot, ann, bob, acks: new Map(), bobAcks: new Set(), n: 0, sent: [], last: null, burstAt: -Infinity };
  ann.on("event", ({ ev }) => {
    const a = ev as { kind?: string; id?: string; ok?: boolean };
    if (a.kind !== "crew-ack" || typeof a.id !== "string") return;
    const had = w.acks.get(a.id);
    w.acks.set(a.id, { n: (had?.n ?? 0) + 1, ok: !!a.ok });
  });
  // (Bob's answer — a refusal, said to him — heard too: its wait ends on it)
  bob.on("event", ({ ev }) => {
    const a = ev as { kind?: string; id?: string };
    if (a.kind === "crew-ack" && typeof a.id === "string") w.bobAcks.add(a.id);
  });
  return w;
}
async function teardown(w: W) {
  for (const n of [w.pilot, w.ann, w.bob]) n.close();
  teardownWorld(w.run);
}

/** an order to the pilot, from Ann's console (crew/actions.ts's event) or Bob's */
function send(w: W, from: "ann" | "bob", act: string, args: Record<string, unknown>, id = `o${++w.n}`) {
  const ev = { kind: "crew-cmd", v: 1, id, to: w.pilot.room?.slot ?? 0, act, args, lang: "en" };
  if (from === "ann") w.last = ev;
  w.sent.push({ id, from });
  (from === "ann" ? w.ann : w.bob).event(ev as never);
}
/** the answers to the orders just sent heard — or a moment for those that must not come */
const heard = async (w: W) => {
  const live = (s: { from: "ann" | "bob" }) => !!w.pilot.room && !!(s.from === "ann" ? w.ann.room : w.bob.room);
  const got = (s: { id: string; from: "ann" | "bob" }) => (s.from === "ann" ? w.acks.has(s.id) : w.bobAcks.has(s.id));
  // (each order that can be answered, answered — a burst: the inbox's share —; then a moment for a second answer to show)
  const want = w.sent.filter(live);
  const n = want.length > INBOX_BURST ? INBOX_BURST : want.length;
  // (an order sent again — its id answered already —: a second answer is what ROOM-1 looks for, and it has no first one to wait on;
  // 60 ms missed it on the CI's loaded runner, the witness « nothing seen » twice on 17 Dec 2026: a longer moment for it alone)
  const repeat = want.some(got);
  await until(() => want.filter(got).length >= n, want.length ? 1500 : 0);
  await until(() => false, repeat ? 400 : want.length ? 60 : 150);
};

const ACTIONS: ExploreAction<W>[] = [
  { id: "ann:orbit", run: (w) => (send(w, "ann", "ap.mode", { mode: "orbit" }), heard(w)) },
  { id: "ann:tanker", run: (w) => (send(w, "ann", "ap.mode", { mode: "tanker" }), heard(w)) },
  {
    id: "ann:repeat",
    run: (w) => {
      if (!w.last) return;
      // (the same order again: its id unchanged)
      send(w, "ann", w.last.act as string, w.last.args as Record<string, unknown>, w.last.id as string);
      return heard(w);
    },
  },
  {
    id: "ann:burst",
    run: (w) => {
      for (let i = 0; i < BURST; i++) send(w, "ann", "cfg.ack", {});
      w.burstAt = performance.now();
      return heard(w);
    },
  },
  { id: "bob:orbit", run: (w) => (send(w, "bob", "ap.mode", { mode: "orbit" }), heard(w)) },
  { id: "lock", run: (w) => void (w.run.c.s.netCrewActions = w.run.c.s.netCrewActions === false) },
  { id: "release", run: (w) => void w.run.c.releaseFlight() },
  { id: "ann:leave", run: (w) => (w.ann.leave(), until(() => w.pilot.room?.members.length === 2, 1500)) },
  {
    id: "pilot:leave",
    run: (w) => {
      w.pilot.leave();
      page(() => w.ns.frame(1 / 60));
    },
  },
];

const engaged = (w: W) => [...guidanceOn(w.run.c), ...holdsOn(w.run.c)].join("+") || "-";

interface Before {
  on: string;
  broken: string[];
  inRoom: boolean;
  locked: boolean;
}

function spec(causes: Map<string, string[]>, depth = DEPTH, only?: string[]): ExploreSpec<W> {
  let path: string[] = [];
  const note = (k: string) => void (!causes.has(k) && causes.set(k, [...path]));
  return {
    setup: () => {
      path = [];
      return setup();
    },
    teardown,
    actions: ACTIONS.filter((a) => !only || only.includes(a.id)).map((a) => ({
      id: a.id,
      run: (w: W) => {
        path.push(a.id);
        w.sent = [];
        return a.run(w);
      },
    })),
    key: (w) =>
      [
        flightKey(w.run.c),
        w.run.c.s.netCrewActions === false ? "locked" : "open",
        w.ann.room ? "ann" : "-",
        w.pilot.room ? "pilot" : "-",
        w.last ? "sent" : "-",
      ].join("|"),
    before: (w): Before => ({
      on: engaged(w),
      broken: flightViolations(w.run.c, { action: "-" }).map((x) => x.id),
      inRoom: !!w.ann.room && !!w.pilot.room,
      locked: w.run.c.s.netCrewActions === false,
    }),
    check: (w, action, before) => {
      const b = before as Before | undefined;
      const act = action.replace(/:settled$/, "");
      const out = flightViolations(w.run.c, { action: act, craftBefore: "f35" }).filter((x) => !b?.broken.includes(x.id));
      const fail = (id: string, why: string) => out.push({ id, why: `${act}: ${why}` });
      if (b && !action.endsWith(":settled")) {
        const twice = [...w.acks].filter(([, a]) => a.n > 1).map(([id]) => id);
        if (twice.length) fail("ROOM-1:ANSWERED-ONCE", `answered twice: ${twice.join(", ")}`);
        const mine = w.sent.filter((s) => s.from === "ann");
        const answered = mine.filter((s) => w.acks.has(s.id)).length;
        // (the inbox refilled — its burst at its rate, 2 s — since Ann's burst: else an order may be over her pace, dropped unanswered)
        const paced = performance.now() - w.burstAt > 1000 * (INBOX_BURST / INBOX_RATE);
        if (b.inRoom && paced && act !== "ann:repeat" && act !== "ann:burst" && answered < mine.length)
          fail("ROOM-1:ANSWERED-ONCE", `${mine.length - answered} of Ann's orders unanswered in the room`);
        if (act === "ann:burst" && answered > INBOX_BURST) fail("ROOM-2:BURST-BOUNDED", `${answered} of a burst of ${BURST} answered`);
        if (act === "bob:orbit" && engaged(w) !== b.on) fail("ROOM-3:CREW-ONLY", `Bob's order: ${b.on} → ${engaged(w)}`);

        if (act.startsWith("ann:") && b.locked && engaged(w) !== b.on) fail("ROOM-5:LOCKED-NOTHING", `${b.on} → ${engaged(w)}`);
      }
      for (const x of out) note(`${x.id} ${act}`);
      return out;
    },
    settle: (w) => {
      w.run.fly(1 / 3);
      page(() => w.ns.frame(1 / 3));
    },
    depth,
  };
}

// ── The orders' pace on a clock of our own (net/crewcmd.ts CrewGate.pass, CrewInbox.pass — the rooms' real time never refills a
// bucket nor fills a window of 64 ids within a run: their survivors at the bench, 10 Dec 2026). Two senders, Ann (1) and Bob (2):
// a fresh order, the same again, a flood of 20 at one instant, 70 spread at the pace, Ann's first order again, and the clock moved
// on — in every order up to the depth. Judged on each answer:
//   GATE-1:ONCE    the gate says « again » exactly for an id among the sender's last 64 let through (each id once, its memory bounded);
//   GATE-2:PACE    a sender's orders let through over any span Δt never more than 2·rate + rate·Δt (the burst, then the pace);
//   GATE-3:REFILL  a fresh order 1/rate s after the sender's previous one is let through (the pace given back);
//   INBOX-1:PACE   the pilot's inbox lets in never more than burst + rate·Δt of a sender's;
//   INBOX-2:REFILL an order 1/rate s after the sender's previous one is let in.
const GATE_RATE = 4;
interface Sender {
  n: number;
  ok: { id: string; t: number }[];
  inbox: number[];
  last: number | null;
}
interface G {
  gate: CrewGate;
  inbox: CrewInbox;
  t: number;
  s: Record<number, Sender>;
  path: string[];
  out: { id: string; why: string }[];
}
const sender = (g: G, from: number) => (g.s[from] ??= { n: 0, ok: [], inbox: [], last: null });
function order(g: G, from: number, id?: string) {
  const S = sender(g, from);
  const x = id ?? `${from}:${S.n++}`;
  const recent = S.ok.slice(-64).some((o) => o.id === x);
  const gap = S.last === null ? Number.POSITIVE_INFINITY : g.t - S.last;
  const r = g.gate.pass(from, x, g.t);
  const inn = g.inbox.pass(from, g.t);
  S.last = g.t;
  const at = `${g.path.join(" › ")} (${from}:${x} at ${g.t} ms)`;
  if ((r === "again") !== recent)
    g.out.push({ id: "GATE-1:ONCE", why: `${at}: « ${r} », the id ${recent ? "" : "not "}among the last 64` });
  if (r === "ok") {
    S.ok.push({ id: x, t: g.t });
    // (the times in order: the span from the i-th to now holds at least len − i — exactly, at the first of its instant)
    const L = S.ok.length;
    const i = S.ok.findIndex((o, k) => L - k > 2 * GATE_RATE + (GATE_RATE * (g.t - o.t)) / 1000 + 1e-9);
    if (i >= 0) g.out.push({ id: "GATE-2:PACE", why: `${at}: ${L - i} let through in ${g.t - S.ok[i]!.t} ms` });
  }
  if (!recent && r === "rate" && gap >= 1000 / GATE_RATE)
    g.out.push({ id: "GATE-3:REFILL", why: `${at}: refused ${gap} ms after the previous` });
  if (inn) {
    S.inbox.push(g.t);
    const L = S.inbox.length;
    const i = S.inbox.findIndex((t0, k) => L - k > INBOX_BURST + (INBOX_RATE * (g.t - t0)) / 1000 + 1e-9);
    if (i >= 0) g.out.push({ id: "INBOX-1:PACE", why: `${at}: ${L - i} let in in ${g.t - S.inbox[i]!} ms` });
  } else if (gap >= 1000 / INBOX_RATE) g.out.push({ id: "INBOX-2:REFILL", why: `${at}: kept out ${gap} ms after the previous` });
}
const GATE_ACTIONS: ExploreAction<G>[] = [
  { id: "ann:new", run: (g) => order(g, 1) },
  { id: "ann:again", run: (g) => order(g, 1, g.s[1]?.ok.at(-1)?.id ?? "1:none") },
  { id: "ann:flood", run: (g) => Array.from({ length: 20 }, () => order(g, 1)) },
  {
    id: "ann:spread",
    run: (g) => {
      for (let k = 0; k < 70; k++) {
        g.t += 1000 / GATE_RATE;
        order(g, 1);
      }
    },
  },
  { id: "ann:first", run: (g) => order(g, 1, g.s[1]?.ok[0]?.id ?? "1:none") },
  { id: "bob:new", run: (g) => order(g, 2) },
  { id: "wait:0.1", run: (g) => void (g.t += 100) },
  { id: "wait:2.5", run: (g) => void (g.t += 2500) },
];
function gateSpec(depth: number): ExploreSpec<G> {
  return {
    setup: () => ({ gate: new CrewGate(GATE_RATE), inbox: new CrewInbox(), t: 1_000_000, s: {}, path: [], out: [] }),
    actions: GATE_ACTIONS.map((a) => ({ id: a.id, run: (g: G) => (g.path.push(a.id), a.run(g)) })),
    // (every path its own state: the judgement reads the history, not only the buckets)
    key: (g) => g.path.join(">"),
    check: (g, action) => (action.endsWith(":settled") ? [] : g.out.splice(0)),
    settle: () => {},
    depth,
  };
}

describe("the orders' pace on a clock of our own — CrewGate and CrewInbox", () => {
  const GATE_DEPTH = Number(process.env.EXPLORE_GATE_DEPTH ?? 4);
  const run = () => explore(gateSpec(GATE_DEPTH));
  test(`the gate and the inbox: every order of sends and waits of two senders, depth ${GATE_DEPTH}`, () => {
    const r = run();
    console.log(`  gate: depth ${GATE_DEPTH}: ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms`);
    expect(r.counterexamples.map((x) => `${x.invariant}: ${x.why}`)).toEqual([]);
  });
  // (rule 3: each invariant sees its defect injected — the real pass swapped for a faulty one —, and nothing on the real code)
  const faulty = (proto: object, name: string, f: (this: never, ...a: never[]) => unknown) => {
    const p = proto as Record<string, unknown>;
    const was = p[name];
    p[name] = f;
    try {
      return new Set(run().counterexamples.map((x) => x.invariant));
    } finally {
      p[name] = was;
    }
  };
  test("witness GATE-1, GATE-2, GATE-3: a gate never forgetting, never pacing, never refilling — each seen", () => {
    const real = CrewGate.prototype.pass;
    type Gate = { seen: Map<number, string[]>; tokens: Map<number, { t: number; n: number }> };
    expect(
      faulty(CrewGate.prototype, "pass", function (this: Gate, from: number, id: string, now: number) {
        const r = real.call(this as never, from, id, now);
        if (r === "ok") (this.seen.get(from) ?? []).unshift(id), void 0;
        return r;
      } as never),
    ).toContain("GATE-1:ONCE");
    expect(
      faulty(CrewGate.prototype, "pass", function (this: Gate, from: number, id: string, now: number) {
        this.tokens.delete(from);
        return real.call(this as never, from, id, now);
      } as never),
    ).toContain("GATE-2:PACE");
    expect(
      faulty(CrewGate.prototype, "pass", function (this: Gate, from: number, id: string, now: number) {
        const b = this.tokens.get(from);
        if (b) b.t = now;
        return real.call(this as never, from, id, now);
      } as never),
    ).toContain("GATE-3:REFILL");
  });
  test("witness INBOX-1, INBOX-2: an inbox never pacing, never refilling — each seen; the real code: nothing", () => {
    const real = CrewInbox.prototype.pass;
    type Inbox = { tokens: Map<number, { t: number; n: number }> };
    expect(
      faulty(CrewInbox.prototype, "pass", function (this: Inbox, from: number, now: number) {
        this.tokens.delete(from);
        return real.call(this as never, from, now);
      } as never),
    ).toContain("INBOX-1:PACE");
    expect(
      faulty(CrewInbox.prototype, "pass", function (this: Inbox, from: number, now: number) {
        const b = this.tokens.get(from);
        if (b) b.t = now;
        return real.call(this as never, from, now);
      } as never),
    ).toContain("INBOX-2:REFILL");
    expect([...new Set(run().counterexamples.map((x) => x.invariant))]).toEqual([]);
  });
});

describe("V8 — two players' programs in one room, through the real server", () => {
  test(`every order of Ann's, Bob's and the pilot's actions up to depth ${DEPTH}`, async () => {
    const causes = new Map<string, string[]>();
    const r = await exploreAsync(spec(causes));
    console.log(
      `  ${r.states} states, ${r.transitions} transitions, ${Math.round(r.ms)} ms; ${causes.size} cause(s)` +
        r.counterexamples.map((x) => `\n    [${x.when}] ${x.invariant}: ${x.why}  ← ${x.path.join(" › ")}`).join(""),
    );
    expect(r.thrown).toEqual([]);
    expect([...causes.keys()]).toEqual([]);
  });

  // (rule 3's positive witnesses: a mutant of the real code each — the crew's gate, its inbox, the executor's reading of the room
  //  and of the lock —, put back after; each over the few actions that reach it)
  const witness = async (only: string[], depth: number, mutate: () => () => void, id: string) => {
    const causes = new Map<string, string[]>();
    const undo = mutate();
    try {
      const r = await exploreAsync(spec(causes, depth, only));
      if (r.thrown.length) console.log("  thrown:", JSON.stringify(r.thrown));
    } finally {
      undo();
    }
    console.log(`  ${id}: ${[...causes.keys()].join(" · ") || "nothing seen"}`);
    expect([...causes.keys()].some((k) => k.startsWith(`${id} `))).toBe(true);
  };
  const swap =
    <T extends object, K extends keyof T>(o: T, k: K, v: T[K]) =>
    () => {
      const was = o[k];
      o[k] = v;
      return () => void (o[k] = was);
    };
  type Handle = CrewExec["handle"];
  const handleWith = (f: (net: Parameters<Handle>[0], self: CrewExec) => Parameters<Handle>[0] | undefined) => {
    const was = CrewExec.prototype.handle;
    return swap(CrewExec.prototype, "handle", function (this: CrewExec, net, from, raw) {
      return was.call(this, f(net, this) ?? net, from, raw);
    } as Handle);
  };
  test("witness ROOM-1: the gate forgetting the ids — Ann's order again answered twice", () =>
    witness(
      ["ann:orbit", "ann:repeat"],
      2,
      swap(CrewGate.prototype, "pass", () => "ok"),
      "ROOM-1:ANSWERED-ONCE",
    ));
  test("witness ROOM-2: the inbox letting a burst through — answered past its share", () =>
    witness(
      ["ann:burst"],
      1,
      swap(CrewInbox.prototype, "pass", () => true),
      "ROOM-2:BURST-BOUNDED",
    ));
  test("witness ROOM-3: the executor taking every member for a crew screen — Bob's orbit flown", () =>
    witness(
      ["bob:orbit"],
      1,
      handleWith((net) => {
        const R = net.room!;
        // (the client itself, its room read through a view: its methods kept)
        const room = { ...R, members: R.members.map((m) => ({ ...m, role: "instruments" as const })) };
        return Object.create(net, { room: { value: room } }) as typeof net;
      }),
      "ROOM-3:CREW-ONLY",
    ));
  test("witness ROOM-5: the executor not reading the pilot's lock — Ann's orbit flown under it", () =>
    witness(
      ["lock", "ann:orbit"],
      2,
      () => {
        const was = CrewExec.prototype.handle;
        CrewExec.prototype.handle = async function (this: CrewExec, net, from, raw) {
          const self = this as unknown as { d: { settings: object } };
          const d = self.d;
          self.d = { ...d, settings: { ...d.settings, netCrewActions: true } };
          try {
            return await was.call(this, net, from, raw);
          } finally {
            self.d = d;
          }
        };
        return () => void (CrewExec.prototype.handle = was);
      },
      "ROOM-5:LOCKED-NOTHING",
    ));

  test("the orders reach: Ann's orbit flown, answered ✓ once through the server", async () => {
    const w = await setup();
    try {
      await ACTIONS[0]!.run(w);
      expect(guidanceOn(w.run.c)).toContain("orbit");
      expect([...w.acks.values()]).toEqual([{ n: 1, ok: true }]);
    } finally {
      await teardown(w);
    }
  });
});
