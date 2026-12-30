import { afterEach, beforeEach, expect, test } from "bun:test";
import { Budget } from "../src/ai/budget";
import { OpenRouter, openRouterKey } from "../src/ai/openrouter";
import { ANSWER_MAX, PlayerCredit } from "../src/obc/ai-credit";
import { type Asked, obcShell } from "./helpers/obc-shell";
import { obcTars, setBh } from "./helpers/obc-tars";

// The on-board computer's programs and the player's OpenRouter credit (Sam, 28 Dec 2026): TARS's own ceiling and his own count, through the
// shell's real commands (`ai`, `tars`), the model's service replaced by one whose price is known here.

const KEY = "sk-or-player-0123456789";
const GLM = "z-ai/glm-5.3-flash";
const SONNET = "anthropic/claude-sonnet-5.5";
const HOUR = 3_600_000;

let now = 0;
let told: string[] = [];
let sent: Asked[] = [];
let spent = 0;
let seen = 0;
const kept = openRouterKey.get;
beforeEach(() => {
  now = 1_000_000;
  told = [];
  sent = [];
  spent = seen = 0;
  openRouterKey.get = () => KEY;
});
afterEach(() => {
  openRouterKey.get = kept;
});

/** The credit as main.ts makes it: the session's cost put in TARS's budget at each look. */
function credit(perHour: number) {
  const budget = new Budget(
    () => perHour,
    () => 0,
    () => now,
  );
  const C = new PlayerCredit({
    budget,
    perHour: () => perHour,
    sync: () => {
      budget.add(spent - seen);
      seen = spent;
    },
    charge: (usd) => void (spent += usd),
    tell: (s) => told.push(s),
    now: () => now,
  });
  return { C, budget };
}

type Reply = (init?: RequestInit) => Response | Promise<Response>;
const answer =
  (cost?: number): Reply =>
  () =>
    Response.json({ choices: [{ message: { content: "yes" } }], ...(cost === undefined ? {} : { usage: { cost } }) });

const shell = (C: PlayerCredit | undefined, reply: Reply) => obcShell(C, (q, init) => (sent.push(q), reply(init)));

test("two calls that go past the ceiling: the second is refused in clear, the player told once; the hour rolls on and it passes", async () => {
  const { C, budget } = credit(0.05);
  const run = shell(C, answer(0.0499));
  expect((await run("ai", ["one"])).code).toBe(0);
  expect(budget.lastHour()).toBeCloseTo(0.0499, 9);
  for (let i = 0; i < 3; i++) {
    const r = await run("ai", ["again"]);
    expect([r.code, r.out]).toEqual([1, ""]);
    expect(r.err).toContain("0.05 $");
    // (and what to do about it: the budget raised, or the default model)
    expect([r.err.includes("budget per hour (Settings › TARS)"), r.err.includes("GLM-5.3 Flash")]).toEqual([true, true]);
  }
  expect([sent.length, told.length]).toEqual([1, 1]);
  now += HOUR + 1;
  expect((await run("ai", ["later"])).code).toBe(0);
  expect((await run("ai", ["again"])).code).toBe(1);
  expect(told.length).toBe(2);
});

test("the ceiling said to the player again an hour later to the instant, not a moment before", () => {
  const { C } = credit(0);
  C.spentOut();
  now += HOUR - 1;
  C.spentOut();
  expect(told.length).toBe(1);
  now += 1;
  C.spentOut();
  expect(told.length).toBe(2);
});

test("one count with TARS: what he cost refuses the programs, what they cost holds his wakings", async () => {
  const his = credit(0.05);
  spent = 0.05; // (his answers and initiatives, by the same key)
  expect((await shell(his.C, answer(0))("ai", ["hello"])).code).toBe(1);
  expect(sent).toEqual([]);

  spent = seen = 0;
  const theirs = credit(0.05);
  expect(theirs.budget.canWake()).toBe(true);
  await shell(theirs.C, answer(0.06))("ai", ["hello"]);
  expect([theirs.budget.canWake(), theirs.budget.why()]).toEqual([false, "budget"]);
});

test("programs at once: together they never may cost more than the hour has, whatever each is answered", async () => {
  const { C, budget } = credit(0.05);
  let go = () => {};
  const waits = new Promise<void>((r) => (go = r));
  const run = shell(C, async () => (await waits, Response.json({ choices: [{ message: { content: "yes" } }], usage: { cost: 0.001 } })));
  const first = run("ai", ["-m", SONNET, "one"]);
  const second = run("ai", ["-m", SONNET, "two"]);
  while (sent.length < 2) await Bun.sleep(1);
  // (the second asks for a shorter answer: what is left pays for no more)
  expect(sent[1]!.max_tokens!).toBeLessThan(sent[0]!.max_tokens!);
  expect(((sent[0]!.max_tokens! + sent[1]!.max_tokens!) * 10) / 1e6).toBeLessThan(0.05);
  expect((await run("ai", ["-m", SONNET, "three"])).code).toBe(1);
  expect([sent.length, budget.lastHour()]).toEqual([2, 0]);
  go();
  expect([(await first).code, (await second).code]).toEqual([0, 0]);
  // (over: what they did cost, no more held)
  expect(C.left()).toBeCloseTo(0.048, 9);
});

test("the answer's length asked is what the hour has left pays for, never more than the ceiling", async () => {
  const { C } = credit(0.05);
  const run = shell(C, answer(0));
  await run("ai", ["-m", GLM, "hello"]);
  await run("ai", ["-m", SONNET, "hello"]);
  expect(sent.map((x) => x.max_tokens)).toEqual([ANSWER_MAX, ANSWER_MAX]);
  spent += 0.03;
  await run("ai", ["-m", SONNET, "hello"]);
  const cut = sent[2]!.max_tokens!;
  expect(cut).toBeLessThan(ANSWER_MAX);
  expect((cut * 10) / 1e6).toBeLessThan(0.02);
  // (a prompt that costs more than the hour by itself)
  expect((await run("ai", ["-m", SONNET, "x".repeat(40_000)])).code).toBe(1);
  expect(sent.length).toBe(3);
});

test("no price known, no call: refused, not free; nothing is held for it", async () => {
  const { C } = credit(1);
  const run = shell(C, answer(0));
  for (const m of ["openai/gpt-99", `${GLM}:online`, "constructor"]) {
    const r = await run("ai", ["-m", m, "hello"]);
    expect([r.code, r.err.includes(m), r.err.includes(GLM)]).toEqual([1, true, true]);
  }
  expect((await run("ai", ["hello"], { AI_MODEL: "openai/gpt-99" })).code).toBe(1);
  expect([sent.length, C.left()]).toEqual([0, 1]);
});

test("a cost not said, a program that cuts its call: counted at the most; a refusal of the service: nothing", async () => {
  const silent = credit(0.05);
  await shell(silent.C, answer())("ai", ["hello"]);
  const most = 0.05 - silent.C.left();
  expect(most).toBeGreaterThan((ANSWER_MAX * 0.5) / 1e6 - 1e-12);

  const cut = credit(0.05);
  const ctl = new AbortController();
  const run = shell(cut.C, () => {
    ctl.abort();
    throw new DOMException("aborted", "AbortError");
  });
  expect((await run("ai", ["hello"], {}, ctl.signal)).code).toBe(1);
  expect(cut.C.left()).toBeCloseTo(0.05 - most, 6);

  const no = credit(0.05);
  const r = await shell(no.C, () => new Response(`bad key ${KEY}`, { status: 401 }))("ai", ["hello"]);
  expect([r.code, r.err.includes(KEY), no.C.left()]).toEqual([1, false, 0.05]);
});

test("a guest with its own key spends its own money: not counted; the player's key given back as its own is the player's", async () => {
  const { C } = credit(0);
  const run = shell(C, answer(0.02));
  expect((await run("ai", ["-m", "openai/gpt-99", "hello"], { OPENROUTER_API_KEY: "sk-or-guest-0123456789" })).code).toBe(0);
  expect([spent, sent[0]!.key]).toEqual([0, "Bearer sk-or-guest-0123456789"]);
  expect((await run("ai", ["hello"], { OPENROUTER_API_KEY: KEY })).code).toBe(1);
  // (no credit given to the computer: his key is not used at all)
  const without = await shell(undefined, answer(0))("ai", ["hello"]);
  expect([without.code, without.err]).toEqual([1, expect.stringContaining("the player's key is not used here")]);
  expect(sent.length).toBe(1);
});

test("ai killed while it is answered: what it may have cost is counted, by programs one after another too", async () => {
  const { C } = credit(0.05);
  // (the first word written, then nothing more until the program is killed)
  const run = (signal: AbortSignal) =>
    shell(
      C,
      () =>
        new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Mach "}}]}\n\n'));
              signal.addEventListener("abort", () => c.error(new DOMException("aborted", "AbortError")));
            },
          }),
          { headers: { "content-type": "text/event-stream" } },
        ),
    )("ai", ["-m", SONNET, "hello"], {}, signal);
  let before = C.left();
  for (let i = 0; i < 12; i++) {
    const ctl = new AbortController();
    const n = sent.length;
    const r = run(ctl.signal);
    await Bun.sleep(2);
    ctl.abort();
    expect((await r).code).toBe(1);
    if (sent.length === n) break;
    const most = (sent.at(-1)!.max_tokens! * 10) / 1e6;
    expect(before - C.left()).toBeGreaterThanOrEqual(most - 1e-12);
    before = C.left();
  }
  // (soon refused, and never past the hour's)
  expect(sent.length).toBeLessThan(4);
  expect(spent).toBeLessThanOrEqual(0.05);
});

// ── `tars "question"`: his real agent, his real client of OpenRouter, the service played here ──
interface Req {
  model: string;
  max_tokens: number;
  messages: { role: string; content: string }[];
}
/** the shell with TARS online: his requests as they left (their bytes), answered by `reply` */
function online(C: PlayerCredit, reply: (q: Req, n: number, init: RequestInit) => Response | Promise<Response>, model = GLM) {
  const asked: { q: Req; bytes: number }[] = [];
  const or = new OpenRouter(
    () => KEY,
    async (_u, init) => {
      const body = String(init!.body);
      const q = JSON.parse(body) as Req;
      asked.push({ q, bytes: new TextEncoder().encode(body).length });
      return reply(q, asked.length, init!);
    },
    () => model,
  );
  const T = obcTars(or);
  undo.push(setBh(T.bh));
  return { ...T, or, asked, run: shell(C, answer(0)) };
}
const undo: (() => void)[] = [];
afterEach(() => {
  for (const f of undo.splice(0)) f();
});
const says = (content: string, cost?: number, finish = "stop") =>
  Response.json({ choices: [{ message: { content }, finish_reason: finish }], ...(cost === undefined ? {} : { usage: { cost } }) });
const calls = (name: string, args: object, cost: number) =>
  Response.json({
    choices: [
      { message: { content: null, tool_calls: [{ id: "1", type: "function", function: { name, arguments: JSON.stringify(args) } }] } },
    ],
    usage: { cost },
  });
const hangs = (init: RequestInit) =>
  new Promise<Response>((_, no) => init.signal!.addEventListener("abort", () => no(new DOMException("aborted", "AbortError"))));

test("a question to TARS from the shell: answered in the terminal, counted once; a simple order still flies with no model", async () => {
  const { C } = credit(0.05);
  const w = online(C, () => says("Mars is far.", 0.004));
  const r = await w.run("tars", ["how", "far", "is", "Mars"]);
  expect([r.code, r.out.trim(), r.err]).toEqual([0, "Mars is far.", ""]);
  // (counted by the purse, not a second time by his client)
  expect([w.or.spent, spent]).toEqual([0, 0.004]);
  expect(w.aloud).toEqual([]);
  const order = await w.run("tars", ["gear", "down"]);
  expect([order.code, w.asked.length, w.did]).toEqual([0, 1, [{ gear: true }]]);
});

test("a program's question is not the pilot's: his memory is not sent with it, one line of it is kept, and never a paid summary", async () => {
  const { C } = credit(1);
  const w = online(C, () => says("Noted.\nAnd\nmore.", 0));
  w.memory.add({ at: 1, user: "my wife is called Anna", tars: "Noted.", did: [] });
  w.memory.remember("Anna flies the A320");
  for (let i = 0; i < 40; i++) await w.run("tars", [`question ${i}: ${"long\n".repeat(200)}`]);
  expect(w.asked.length).toBe(40);
  for (const { q } of w.asked) {
    expect(JSON.stringify(q)).not.toContain("Anna");
    expect(q.messages.at(-1)!.content).toContain("No pilot is speaking");
    expect(q.messages.at(-1)!.content).not.toContain("Pilot:");
  }
  const kept = w.memory.turns.at(-1)!;
  expect(kept.user).toStartWith("(asked by a program of the on-board computer");
  expect([kept.user.length < 260, /\n/.test(kept.user + kept.tars)]).toEqual([true, false]);
  // (his memory not filled by it)
  expect([w.memory.turns.length, w.memory.turns[0]!.user]).toEqual([25, "my wife is called Anna"]);
});

test("a question over 4 KiB, or while TARS answers: refused, nothing sent; the turn under way goes on", async () => {
  const { C } = credit(0.05);
  let go = (_: Response) => {};
  const w = online(C, () => new Promise<Response>((r) => (go = r)));
  const long = await w.run("tars", ["é".repeat(2049)]);
  expect([long.code, long.err.includes("4098"), w.asked.length]).toEqual([1, true, 0]);
  const first = w.run("tars", ["x".repeat(4096)]);
  while (!w.asked.length) await Bun.sleep(1);
  const second = await w.run("tars", ["and", "Venus?"]);
  expect([second.code, second.err.includes("already"), w.asked.length]).toEqual([1, true, 1]);
  go(says("Far.", 0.001));
  expect((await first).out.trim()).toBe("Far.");
});

test("each request of his turn is set aside before it leaves: steps and retries; what is left does not pay, it does not leave", async () => {
  const { C } = credit(0.05);
  let left = Number.POSITIVE_INFINITY;
  const most = (x: { q: Req; bytes: number }) => (x.bytes * 0.1 + x.q.max_tokens * 0.5) / 1e6;
  const w = online(C, (_q, n) => {
    left = Math.min(left, C.left());
    if (n === 1) return Response.json({ error: "reasoning is mandatory" }, { status: 400 });
    if (n === 2) return says("cut sh", 0.0001, "length");
    return calls("controls", { gear: true }, 0.012);
  });
  const r = await w.run("tars", ["check", "the", "wheels"]);
  expect(r.code).toBe(1);
  expect(r.err).toContain("0.05 $");
  expect(told.length).toBe(1);
  // (the brief reasoning refused, asked again; the answer cut short, asked again longer; then his steps, until the hour is spent)
  expect(w.asked.length).toBeGreaterThan(4);
  expect(w.asked[2]!.q.max_tokens).toBeGreaterThan(w.asked[1]!.q.max_tokens);
  expect(spent).toBeLessThanOrEqual(0.05);
  expect(left).toBeGreaterThanOrEqual(0);
  expect(most(w.asked[0]!)).toBeLessThan(0.05);
});

test("cut, its program killed, the pilot asking over it, a cost not said: counted at the most it could be", async () => {
  for (const how of ["killed", "pilot", "silent"] as const) {
    spent = seen = 0;
    const { C } = credit(0.05);
    const w = online(C, (_q, n, init) => (how === "silent" || n > 1 ? says("Far.") : hangs(init)), GLM);
    const ctl = new AbortController();
    const p = w.run("tars", ["how", "far?"], {}, ctl.signal);
    while (!w.asked.length) await Bun.sleep(1);
    if (how === "killed") ctl.abort();
    if (how === "pilot") expect(await w.agent.ask("hello")).toBe("Far.");
    expect((await p).code).toBe(how === "silent" ? 0 : 1);
    expect(w.agent.busy).toBe(false);
    const x = w.asked[0]!;
    expect(spent, how).toBeGreaterThanOrEqual((x.q.max_tokens * 0.5) / 1e6);
    expect(C.left(), how).toBeCloseTo(0.05 - spent, 9);
  }
});

test("51 questions, each killed for the next: the hour's ceiling holds (28 Dec 2026: 51 requests left, none counted)", async () => {
  const { C } = credit(0.05);
  const w = online(C, (_q, _n, init) => hangs(init), SONNET);
  let most = 0;
  for (let i = 0; i < 51; i++) {
    const n = w.asked.length;
    const ctl = new AbortController();
    const p = w.run("tars", ["how", "far", "is", "Mars", String(i)], {}, ctl.signal);
    await Bun.sleep(1);
    ctl.abort();
    expect((await p).code).toBe(1);
    if (w.asked.length > n) most += (w.asked.at(-1)!.q.max_tokens * 10) / 1e6;
  }
  expect(w.asked.length).toBeGreaterThan(0);
  expect(w.asked.length).toBeLessThan(8);
  expect([most <= 0.05, spent <= 0.05, spent >= most]).toEqual([true, true, true]);
});
