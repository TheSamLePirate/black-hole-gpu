// The alarms (docs/AUDIO.md « Alarmes »): the registry, the board's step (audio/alarms.ts), the desk (alarmdesk.ts), the A320's own
// recordings named (a320/sound/alarms.ts), what the strip writes of a frame (ui/alarmstrip.ts stripOf). The behaviour over every
// sequence of actions is tests/verify/sound-explore.test.ts's; here, each rule at its edge.
import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { alarmOf, CraftAlarms, heardVoices, prefixOf } from "../src/a320/sound/alarms";
import type { CraftVoice } from "../src/a320/sound/types";
import { AlarmDesk } from "../src/audio/alarmdesk";
import { ALARM_IDS, ALARMS, AlarmBoard, EVENT_MS, HISTORY, ONCE_MS, REARM_MS } from "../src/audio/alarms";
import { FRENCH } from "../src/i18n";
import { LastAlarm, READ_MS, stripOf } from "../src/ui/alarmstrip";
import type { Alert } from "../src/ui/hud/alerts";

/** the A320's recordings, by name */
const RECORDINGS = readdirSync(`${import.meta.dir}/../assets/a320/sounds`).map((f) => f.replace(/\.ogg$/, ""));

describe("the registry", () => {
  test("each alarm has its rank, its tone if it is ours, its name, why and what to do — in both languages", () => {
    const ranks = ALARM_IDS.map((id) => ALARMS[id].rank);
    expect(new Set(ranks).size).toBe(ranks.length);
    for (const id of ALARM_IDS) {
      const A = ALARMS[id];
      for (const s of [A.name, A.why, A.todo]) {
        expect(s.length).toBeGreaterThan(3);
        expect(`${id}: ${FRENCH.has(s) ? "" : s}`).toBe(`${id}: `);
      }
      // (a recording of the A320's plays it, or a tone of ours: never both, never neither)
      expect(A.tone === null).toBe(id.startsWith("a320-"));
    }
  });
});

describe("the board", () => {
  const at = (b: AlarmBoard, now: number, live = true) => b.step({ now, live });

  test("an alarm sounds and is written while it is raised, and stops by itself", () => {
    const b = new AlarmBoard();
    b.raise("terrain", { text: "RIDGE" });
    expect(at(b, 0)).toMatchObject({ tone: "terrain", heard: "terrain", shown: [{ id: "terrain", text: "RIDGE", sounding: true }] });
    expect(at(b, 16)).toEqual({ tone: null, heard: null, shown: [] });
  });

  test("several on: the gravest alone is heard, all are written, the gravest first", () => {
    const b = new AlarmBoard();
    for (const id of ["fuel-low", "missile", "master"] as const) b.raise(id);
    const F = at(b, 0);
    expect(F.heard).toBe("missile");
    expect(F.shown.map((a) => [a.id, a.sounding])).toEqual([
      ["missile", true],
      ["master", false],
      ["fuel-low", false],
    ]);
    expect([b.quiet("fuel-low"), b.quiet("missile"), b.quiet("pull-up")]).toEqual([true, false, true]);
  });

  test("the time held: written, not heard", () => {
    const b = new AlarmBoard();
    b.raise("missile");
    expect(at(b, 0, false)).toMatchObject({ tone: null, heard: null, shown: [{ id: "missile", sounding: false }] });
  });

  test("silenced: the next one is heard; it rings again only once its condition has been over REARM_MS", () => {
    const b = new AlarmBoard();
    const both = (now: number) => {
      b.raise("pull-up");
      b.raise("fuel-low");
      return at(b, now);
    };
    b.raise("pull-up");
    at(b, 0);
    b.silence();
    expect(both(10)).toMatchObject({ heard: "fuel-low", shown: [{ id: "pull-up", silenced: true }, { silenced: false }] });
    // (a flicker: over REARM_MS exactly, not longer)
    at(b, 20);
    at(b, 10 + REARM_MS);
    expect(both(10 + REARM_MS).heard).toBe("fuel-low");
    at(b, 10 + REARM_MS + 1);
    at(b, 10 + 2 * REARM_MS + 1);
    expect(both(10 + 2 * REARM_MS + 2).heard).toBe("pull-up");
  });

  test("silenced elsewhere (keep): not silenced here", () => {
    const b = new AlarmBoard();
    b.raise("master");
    at(b, 0);
    b.silence(["master"]);
    b.raise("master");
    expect(at(b, 10).heard).toBe("master");
  });

  test("a one-shot: heard ONCE_MS, written EVENT_MS; silenced, gone; another one is heard", () => {
    const b = new AlarmBoard();
    b.event("launch", 0);
    expect(at(b, 0)).toMatchObject({ heard: "launch", shown: [{ once: true, silenced: false }] });
    expect(at(b, ONCE_MS - 1).heard).toBe("launch");
    expect(at(b, ONCE_MS)).toMatchObject({ heard: null, shown: [{ id: "launch" }] });
    expect(at(b, EVENT_MS - 1).shown.length).toBe(1);
    expect(at(b, EVENT_MS).shown).toEqual([]);
    b.event("launch", 10_000);
    at(b, 10_000);
    b.silence();
    expect(at(b, 10_010).shown).toEqual([]);
    b.event("launch", 10_020);
    expect(at(b, 10_020).heard).toBe("launch");
  });

  test("a one-shot under a graver alarm, or the time held, waits for its turn to be heard", () => {
    const b = new AlarmBoard();
    b.event("launch", 0);
    b.raise("missile");
    at(b, 0);
    expect(at(b, 2000).heard).toBe("launch");
    b.reset();
    b.event("launch", 0);
    at(b, 0, false);
    expect(at(b, 3000).heard).toBe("launch");
  });

  test("raised and happened at once: written once, as the condition it is", () => {
    const b = new AlarmBoard();
    b.event("launch", 0);
    b.raise("launch");
    expect(at(b, 0).shown).toMatchObject([{ id: "launch", once: false }]);
  });

  test("the history: when each came on and was last on, the latest first, HISTORY at most", () => {
    const b = new AlarmBoard();
    for (const t of [0, 100, 200]) {
      b.raise("terrain", { text: `${t}` });
      at(b, t);
    }
    at(b, 300);
    b.raise("fuel-low");
    at(b, 400);
    expect(b.history()).toMatchObject([
      { id: "fuel-low", at: 400 },
      { id: "terrain", at: 0, until: 200, text: "200" },
    ]);
    for (let i = 0; i < HISTORY + 5; i++) {
      at(b, 1000 + 20 * i);
      b.raise("fault");
      at(b, 1010 + 20 * i);
    }
    expect(b.history().length).toBe(HISTORY);
    b.reset();
    expect([b.frame.shown.length, b.history().length]).toEqual([0, HISTORY]);
  });

  test("reset: what was raised, silenced or happened is let go", () => {
    const b = new AlarmBoard();
    b.raise("missile");
    at(b, 0);
    b.silence();
    b.raise("pull-up");
    b.event("launch", 0);
    b.reset();
    expect(at(b, 10).shown).toEqual([]);
    b.raise("missile");
    expect(at(b, 20).heard).toBe("missile");
    // (still on through it: another time in the history, not the first one gone on)
    b.reset();
    b.raise("missile");
    at(b, 30);
    expect(b.history().map((p) => [p.id, p.at])).toEqual([
      ["missile", 30],
      ["missile", 20],
      ["missile", 0],
    ]);
  });
});

describe("the desk", () => {
  const red = (id: string, text = id): Alert => ({ id, level: "warning", text, why: `why ${id}`, todo: `do ${id}` }) as Alert;

  test("a red alert rings the master warning with its own words, acknowledged it stops, a new one rings", () => {
    const d = new AlarmDesk();
    const heard: string[][] = [];
    d.onSilence = (ids) => heard.push(ids);
    d.flight([red("a", "HULL"), red("b", "FIRE")]);
    expect(d.step(0, true)).toMatchObject({ heard: "master", shown: [{ text: "HULL · FIRE", why: "why a", todo: "do a" }] });
    expect(d.silence()).toEqual(["master"]);
    expect(heard).toEqual([["master"]]);
    expect(d.master.sound).toBe(false);
    d.flight([red("a"), red("b")]);
    expect(d.step(10, true).heard).toBe(null);
    d.flight([red("a"), red("b"), red("c", "NEW")]);
    expect(d.step(20, true)).toMatchObject({ heard: "master", shown: [{ text: "NEW" }] });
    // (what is already silenced is not silenced twice)
    d.raise("terrain");
    d.step(30, true);
    d.silence();
    d.raise("terrain");
    d.step(40, true);
    expect(d.silence()).toEqual([]);
  });

  test("no ring asked (the A320 has its own): the lamp, no master warning; no craft flown: nothing", () => {
    const d = new AlarmDesk();
    d.flight([red("a")], false);
    expect(d.alerts.map((a) => a.id)).toEqual(["a"]);
    expect(d.master.lamp).toBe("warning");
    expect(d.step(0, true).shown).toEqual([]);
    d.noFlight();
    expect([d.alerts.length, d.master.lamp, d.master.sound]).toEqual([0, null, false]);
  });

  test("silenced the very frame it began, then over: nothing left written to read", () => {
    const d = new AlarmDesk();
    const L = new LastAlarm();
    d.raise("terrain");
    L.step(d.step(1000, true).shown, 1000, d.silencedAt);
    expect(L.step([], 1016, d.silencedAt)?.id).toBe("terrain");
    d.silence();
    expect(d.silencedAt).toBe(1000);
    expect(L.step([], 1016, d.silencedAt)).toBe(null);
  });

  test("a one-shot is dated by the desk's clock", () => {
    const d = new AlarmDesk();
    d.step(50_000, true);
    d.event("launch");
    expect(d.step(50_000 + EVENT_MS - 1, true).shown.length).toBe(1);
    expect(d.step(50_000 + EVENT_MS, true).shown.length).toBe(0);
  });
});

describe("the A320's own recordings", () => {
  const voice = (name: string, o: Partial<CraftVoice> = {}): CraftVoice =>
    ({ id: `${prefixOf(name)}0`, url: "", gain: 1, rate: 1, loop: true, where: "inside", ...o }) as CraftVoice;

  test("every recording of a warning is an alarm of the registry; every « a320- » alarm of a tone has its recording", () => {
    const named = new Set(RECORDINGS.map(alarmOf));
    // (the GPWS's callouts are spoken by the approach's own frame: main.ts raises it)
    expect(ALARM_IDS.filter((id) => id.startsWith("a320-") && !named.has(id))).toEqual(["a320-gpws"]);
    for (const n of RECORDINGS) if (alarmOf(n)) expect(prefixOf(n)).toBe(`alarm/${alarmOf(n)}/`);
    expect(["gpws-500", "cockpit-1000hz", "cockpit-knob", "engine-n1"].map(prefixOf)).toEqual(["gpws/", "beep/", "click/", ""]);
  });

  test("repeating: raised while heard from here; a single one: at each new shot, once", () => {
    const c = new CraftAlarms();
    const crc = voice("cockpit-crc");
    const chime = (shot: number) => voice("cockpit-chime", { loop: false, shot });
    expect(c.step([crc], true)).toEqual({ raise: ["a320-crc"], event: [] });
    expect(c.step([crc], false)).toEqual({ raise: [], event: [] });
    expect(c.step([{ ...crc, gain: 0 }], true).raise).toEqual([]);
    expect(c.step([{ ...crc, where: "both" }], false).raise).toEqual(["a320-crc"]);
    expect(c.step([chime(1)], true).event).toEqual(["a320-chime"]);
    expect(c.step([chime(1)], true).event).toEqual([]);
    expect(c.step([chime(2)], true).event).toEqual(["a320-chime"]);
    // (heard from outside: the shot is passed over, not kept for the way back in)
    expect(c.step([chime(3)], false).event).toEqual([]);
    expect(c.step([chime(3)], true).event).toEqual([]);
    expect(c.step(null, true)).toEqual({ raise: [], event: [] });
  });

  test("one alarm at a time: the others' recordings at 0, the craft's noise untouched", () => {
    const vs = [voice("cockpit-crc"), voice("cockpit-cricket"), voice("engine-n1", { id: "engine" })];
    expect(heardVoices(vs, "a320-stall").map((v) => v.gain)).toEqual([0, 1, 1]);
    expect(heardVoices(vs, null).map((v) => v.gain)).toEqual([0, 0, 1]);
  });
});

test("an alarm over before it could be read stays written READ_MS from its start, said over; silenced by the player, gone", () => {
  const shown = (id: "a320-crc" | "terrain") => [{ id, level: "warning", sounding: true, silenced: false, once: false } as const];
  const never = Number.NEGATIVE_INFINITY;
  const L = new LastAlarm();
  expect(L.step([], 0, never)).toBe(null);
  expect(L.step(shown("a320-crc"), 100, never)).toBe(null);
  expect(L.step(shown("a320-crc"), 400, never)).toBe(null);
  expect(L.step([], 500, never)).toMatchObject({ id: "a320-crc", sounding: false });
  expect(L.step([], 99 + READ_MS, never)?.id).toBe("a320-crc");
  expect(L.step([], 100 + READ_MS, never)).toBe(null);
  expect(L.step([], 200 + READ_MS, never)).toBe(null);
  // (long enough on: gone with its condition; another after it has its own time)
  L.step(shown("terrain"), 10_000, never);
  L.step(shown("terrain"), 20_000, never);
  L.step(shown("a320-crc"), 20_100, never);
  expect(L.step([], 20_200, never)?.id).toBe("a320-crc");
  expect(L.step([], 20_300, 20_250)).toBe(null);
  L.step(shown("terrain"), 30_000, never);
  L.step(shown("terrain"), 40_000, never);
  expect(L.step([], 40_016, never)).toBe(null);
});

test("the strip writes the alarm heard first, else the gravest not silenced, else the gravest", () => {
  const b = new AlarmBoard();
  b.raise("missile");
  b.step({ now: 0, live: true });
  b.silence();
  b.raise("missile");
  b.raise("fuel-low");
  const F = b.step({ now: 1, live: true });
  expect(stripOf(F.shown)).toMatchObject({ main: { id: "fuel-low" }, rest: [{ id: "missile" }] });
  b.raise("missile");
  b.raise("fuel-low");
  expect(stripOf(b.step({ now: 2, live: false }).shown).main?.id).toBe("fuel-low");
  b.raise("missile");
  expect(stripOf(b.step({ now: 3, live: true }).shown).main?.id).toBe("missile");
  expect(stripOf([])).toEqual({ main: null, rest: [] });
});
