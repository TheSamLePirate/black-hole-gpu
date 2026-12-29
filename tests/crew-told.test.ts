import { expect, test } from "bun:test";
import { Shown, ToldDesk } from "../src/crew/craft/host";
import type { NetSession } from "../src/ui/netsession";

// What a crew's console is told: of the craft followed only (src/crew/craft/host.ts ToldDesk) — the spacecraft's lessons were listed for
// a helicopter up to 8 s after the change, seen on a screenshot of 28 Dec 2026 —, and a pilot on foot's figures worked out only when sent.

function desk() {
  let now = 0;
  const asked: string[] = [];
  const T = new ToldDesk(
    (to, what) => void asked.push(`${to} ${what}`),
    () => now,
  );
  return { T, asked, pass: (ms: number) => void (now += ms) };
}

test("a list is one craft's: gone at the change, asked again at once, the old one's late answer not taken for it", () => {
  const { T, asked, pass } = desk();
  expect(T.get(0, "ranger", "school:lesson", 8000)).toBeNull();
  T.heard(0, "school:lesson", ["hohmann"]);
  expect(T.get(0, "ranger", "school:lesson", 8000)).toEqual(["hohmann"]);
  expect(asked.length).toBe(1);
  // (asked again for the Ranger, and the H145 taken before the answer)
  pass(9000);
  T.get(0, "ranger", "school:lesson", 8000);
  expect(T.get(0, "h145", "school:lesson", 8000)).toBeNull();
  expect(asked.length).toBe(3);
  T.heard(0, "school:lesson", ["hohmann"]);
  expect(T.get(0, "h145", "school:lesson", 8000)).toBeNull();
  T.heard(0, "school:lesson", ["autorotation"]);
  expect(T.get(0, "h145", "school:lesson", 8000)).toEqual(["autorotation"]);
  expect(asked.length).toBe(3);
  // (another pilot's: none of it)
  expect(T.get(1, "h145", "school:lesson", 8000)).toBeNull();
});

test("an answer lost on the way: the next ones still come", () => {
  const { T, pass } = desk();
  for (let i = 0; i < 5; i++) {
    T.get(0, "f35", "heli", 3000);
    pass(3500);
  }
  T.get(0, "f35", "heli", 3000);
  T.heard(0, "heli", 1);
  expect(T.get(0, "f35", "heli", 3000)).toBe(1);
});

// (the session's module makes the page's sound engine as it loads: a stand-in for the page, for that moment only)
const page = globalThis as { document?: unknown };
const was = page.document;
page.document = { addEventListener() {}, documentElement: {} };
const Session = (await import("../src/ui/netsession")).NetSession;
if (was === undefined) delete page.document;
else page.document = was;

/** the session's own method on a room as said, its sending counted */
function session(o: { room?: boolean; screen?: boolean; piloting?: boolean }) {
  const sent: unknown[] = [];
  const members = [{ slot: 0, role: "pilot" }, ...(o.screen ? [{ slot: 1, role: "instruments" }] : [])];
  const S = Object.create(Session.prototype) as NetSession & Record<string, unknown>;
  Object.defineProperty(S, "net", { value: o.room ? { room: { slot: 0, role: "pilot", members } } : null });
  Object.assign(S, { d: { camera: { piloting: o.piloting ?? true } }, follow: null, crewSent: -Infinity });
  S.instruments = ((i: unknown) => {
    sent.push(i);
    (S as Record<string, unknown>).crewSent = performance.now();
  }) as never;
  let worked = 0;
  const frame = () => S.onFoot(() => ({ n: ++worked }) as never);
  return { frame, sent, worked: () => worked };
}

test("on foot, no crew's console: the flight's figures never worked out", () => {
  for (const o of [{}, { room: true }, { room: true, screen: true, piloting: false }]) {
    const s = session(o);
    for (let i = 0; i < 600; i++) s.frame();
    expect([o, s.worked(), s.sent.length]).toEqual([o, 0, 0]);
  }
});

test("on foot, a console there: worked out once a sending, not once a frame", async () => {
  const s = session({ room: true, screen: true });
  for (let i = 0; i < 600; i++) s.frame();
  expect([s.worked(), s.sent.length]).toEqual([1, 1]);
  await Bun.sleep(260);
  for (let i = 0; i < 600; i++) s.frame();
  expect([s.worked(), s.sent.length]).toEqual([2, 2]);
});

test("a list open under the finger: nothing comes nor goes in it; closed when an exercise begins", () => {
  const pop = { open: true };
  const el = () => ({ hidden: false, inert: false, closest: () => (pop.open ? pop : null) }) as unknown as HTMLElement;
  let race = "bourget";
  const S = new Shown();
  const leave = S.while(() => !!race, el());
  const other = S.while(() => !race, el());
  S.closes(pop as never, () => race);
  expect([leave.hidden, other.hidden]).toEqual([false, true]);
  // (the race over, the list still open: « Leave the race » in its place, no press; what gains a use waits)
  race = "";
  S.sync();
  expect([pop.open, leave.hidden, leave.inert, other.hidden]).toEqual([true, false, true, true]);
  pop.open = false;
  S.sync();
  expect([leave.hidden, leave.inert, other.hidden]).toEqual([true, false, false]);
  // (one begun: the list closed, what leaves it there at once)
  pop.open = true;
  race = "champ-de-mars";
  S.sync();
  expect([pop.open, leave.hidden, leave.inert, other.hidden]).toEqual([false, false, false, true]);
});
