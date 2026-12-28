import { afterEach, beforeEach, expect, test } from "bun:test";
import { Budget } from "../src/ai/budget";
import { openRouterKey } from "../src/ai/openrouter";
import { ANSWER_MAX, PlayerCredit } from "../src/obc/ai-credit";
import { type Asked, obcShell } from "./helpers/obc-shell";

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
  }
  expect([sent.length, told.length]).toEqual([1, 1]);
  now += HOUR + 1;
  expect((await run("ai", ["later"])).code).toBe(0);
  expect((await run("ai", ["again"])).code).toBe(1);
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
  expect((await shell(undefined, answer(0))("ai", ["hello"])).code).toBe(1);
  expect(sent.length).toBe(1);
});

test("tars from the shell: the same ceiling, looked at before each step; an order he knows without a model still flies", async () => {
  const g = globalThis as unknown as { __bh?: unknown };
  const prev = g.__bh;
  const asked: number[] = [];
  const did: unknown[] = [];
  g.__bh = {
    tars: {
      agent: { ask: async (_q: string, o: { guest: { left(): number } }) => (asked.push(o.guest.left()), "answered") },
      tools: () => [{ name: "jet_autopilot", description: "", run: (a: unknown) => (did.push(a), "done") }],
    },
  };
  try {
    const { C } = credit(0.05);
    const run = shell(C, answer(0));
    expect((await run("tars", ["how", "far", "is", "Mars"])).code).toBe(0);
    expect(asked).toEqual([0.05]);
    spent += 0.05;
    const r = await run("tars", ["how", "far", "is", "Mars"]);
    expect([r.code, asked.length, told.length]).toEqual([1, 1, 1]);
    expect(r.err).toContain("0.05 $");
  } finally {
    g.__bh = prev;
  }
});
