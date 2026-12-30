// The panel's cable as the game holds it (src/pupitre/link.ts), line by line at chosen instants: who it says it is, what a finger makes, what a
// silence, a restart or a goodbye lets go, what is sent and when. What the mutation bench found nobody looked at (30 Dec 2026: its domain's
// first score, 150 of 204).
import { describe, expect, test } from "bun:test";
import { BoardLink, LONG_MS, type PanelPort } from "../src/pupitre/link";
import { demoView } from "../src/pupitre/demo";
import { BOARD_NAME, config, darkRing, frame, greet, leave, lineOf, SILENCE_MS } from "../src/pupitre/protocol";
import { modeOf } from "../src/pupitre/modes";
import { Pupitre } from "../src/pupitre/pupitre";
import type { PupitreMode, View } from "../src/pupitre/view";
import { FakeBoard, nameOf, PanelWorld } from "./pupitre-world";

const CONF = { bright: 40, autoLight: true, tilt: false };
const HELLO = `H 1 ${BOARD_NAME} 1.0.0 abc`;

function cable(t0 = 1000) {
  const sent: string[] = [];
  const port: PanelPort & { busy: boolean } = {
    label: "test",
    busy: false,
    send(text) {
      if (this.busy) return false;
      sent.push(...text.split("\n").filter(Boolean));
      return true;
    },
    close() {},
  };
  const l = new BoardLink(port, t0);
  const say = (now: number, ...bodies: string[]) => l.receive(new TextEncoder().encode(bodies.map((b) => `${lineOf(b)}\n`).join("")), now);
  /** its state: buttons, touch pads, the switch to the left */
  const state = (now: number, b = 0, touch = 0, left = 0) => say(now, `S ${b} ${touch} ${left} 0 0 100 128 0`);
  const did = () => {
    const x = [...sent];
    sent.length = 0;
    return x;
  };
  const live = (now = t0) => {
    say(now, HELLO);
    state(now);
    l.show(darkRing(), CONF, now);
    did();
  };
  return { l, port, say, state, did, live };
}
const how = (l: BoardLink, now: number) => l.take(now).map((g) => `${g.contact} ${g.how}`);

describe("who it is", () => {
  test("another program, another protocol: said which, foreign at once, obeyed no more, what it held let go", () => {
    for (const other of ["H 1 firmata 2.5.0 abc", `H 2 ${BOARD_NAME} 9.0.0 abc`]) {
      const { l, say, state, live, did } = cable();
      live();
      state(1100, 1);
      say(1200, other);
      expect([l.phase, l.board!.version, l.state, l.held("A")]).toEqual(["foreign", other.split(" ")[3]!, null, false]);
      expect(how(l, 1200)).toEqual([]);
      l.show(darkRing(), CONF, 1300);
      expect(did()).toEqual([]);
    }
  });
  test("a state before its name: not listened to, not counted", () => {
    const { l, say, state } = cable();
    state(1000, 1);
    expect([l.phase, l.state, l.stats.lines]).toEqual(["greeting", null, 0]);
    say(1001, HELLO);
    state(1002);
    expect([l.phase, l.stats.lines]).toEqual(["live", 1]);
  });
  test("nothing heard: a stranger past three seconds, not at three", () => {
    const { l } = cable(1000);
    l.take(4000);
    expect(l.phase).toBe("greeting");
    l.take(4001);
    expect(l.phase).toBe("foreign");
  });
  test("the pads' raw readings, asked for: kept, the state as it was", () => {
    const { l, say, state, live } = cable();
    live();
    state(1100, 0, 1);
    say(1150, "V 1 2 3 4 5 6 700");
    expect([l.raw, l.state!.touch, l.held("A1")]).toEqual([[1, 2, 3, 4, 5, 6, 700], 1, true]);
  });
  test("it starts again: greeted and told all anew, its silence counted from then", () => {
    const { l, say, state, live, did } = cable();
    live();
    l.show(darkRing(), CONF, 1100);
    expect(did()).toEqual([]);
    say(2900, HELLO);
    // (its hello is a sign of life: still there two seconds after it, not two seconds after its last state)
    expect(l.phase).toBe("silent");
    state(2950);
    l.show(darkRing(), CONF, 3000);
    expect(did()).toEqual([greet(), config(40, true, false), frame(darkRing())]);
  });
});

describe("a finger", () => {
  test("down, up: a tap; held: a long one, once, at LONG_MS, and no tap after it", () => {
    const { l, state, live } = cable();
    live();
    state(1100, 1);
    expect(how(l, 1100)).toEqual(["A down"]);
    state(1200, 0);
    expect(how(l, 1200)).toEqual(["A tap"]);
    // (lifted: its time does not run on)
    expect(how(l, 1100 + LONG_MS + 500)).toEqual([]);
    state(2000, 1);
    expect(how(l, 2000 + LONG_MS - 1)).toEqual(["A down"]);
    expect(how(l, 2000 + LONG_MS)).toEqual(["A long"]);
    expect(how(l, 2000 + LONG_MS + 100)).toEqual([]);
    state(2700, 0);
    expect(how(l, 2700)).toEqual([]);
    // (the next one is told whole)
    state(2800, 1);
    state(2900, 0);
    expect(how(l, 2900)).toEqual(["A down", "A tap"]);
  });
  test("a board gone mad: thirty-two gestures at the most between two beats, the first ones", () => {
    const { l, state, live } = cable();
    live();
    for (let k = 0; k < 16; k++) {
      state(1100, 1);
      state(1100, 0);
    }
    expect(l.take(1100).length).toBe(32);
    for (let k = 0; k < 40; k++) {
      state(1200, 2);
      state(1200, 0);
    }
    expect(l.take(1200).length).toBe(32);
  });
  test("a silence past SILENCE_MS lets all go; still down when it comes back, it counts once lifted", () => {
    const { l, state, live } = cable();
    live();
    state(1100, 1);
    l.take(1100 + SILENCE_MS);
    expect([l.phase, l.held("A")]).toEqual(["live", true]);
    state(1100 + SILENCE_MS, 1, 1);
    const t = 1100 + 2 * SILENCE_MS;
    expect(how(l, t + 1)).toEqual([]);
    expect([l.phase, l.held("A"), l.state]).toEqual(["silent", false, null]);
    // (down since before: no press; no long one either, its time forgotten)
    state(t + 100, 1);
    expect(how(l, t + 100 + LONG_MS)).toEqual([]);
    state(t + 800, 0);
    state(t + 900, 1);
    expect(how(l, t + 900)).toEqual(["A down"]);
    // (and lifted: a tap, the long one of before the silence forgotten)
    state(t + 1000, 0);
    expect(how(l, t + 1000)).toEqual(["A tap"]);
  });
  test("back from a silence: its settings told again with the frame, unchanged as they are", () => {
    const { l, state, live, did } = cable();
    live();
    l.take(1000 + SILENCE_MS + 1);
    expect(l.phase).toBe("silent");
    state(4000);
    l.show(darkRing(), CONF, 4000);
    expect(did()).toEqual([config(40, true, false), frame(darkRing())]);
  });
  test("let go by the game (Backspace, the switch moved): what was waiting is dropped, no order comes of it", () => {
    const { l, state, live } = cable();
    live();
    state(1100, 1);
    l.disarm();
    expect(how(l, 1100 + LONG_MS)).toEqual([]);
    state(1800, 0);
    state(1900, 1);
    state(1950, 1, 0, 1);
    expect(how(l, 1950 + LONG_MS)).toEqual([]);
  });
});

describe("what the panel does of it", () => {
  /** the panel's mind on one cable, the F-35's figures still: `ask` answers for the game, the contacts by their bits */
  function mind(ask: (what: string) => string | null = () => null, mode: PupitreMode = "cruise") {
    const x = { ...cable(), asked: [] as string[], sound: false, gear: 1 };
    const view = (s: number): View => {
      const v = demoView("f35", 3, mode);
      v.now = s;
      v.t.systems = { ...v.t.systems, gear: x.gear };
      return v;
    };
    const P = new Pupitre({ view, ask: (d) => (x.asked.push(nameOf(d)), ask(nameOf(d))) });
    P.links.add(x.l);
    x.live(1000);
    const tick = (now: number) => ((P.config = { bright: 40, autoLight: true, tilt: false, sound: x.sound }), P.tick(now));
    tick(1000);
    return { ...x, x, P, tick };
  }
  const [A, B] = [1, 2];
  const A1 = 1;

  test("the game says no: amber, said refused; the order before it, still waited for, is not told over it", () => {
    let no = false;
    const w = mind(() => (no ? "not now" : null));
    w.state(1050, 0, A1);
    w.tick(1050);
    expect(w.P.state()!.said).toMatchObject({ how: "asked" });
    const first = w.P.state()!.said!.act;
    no = true;
    w.state(1100, 0, A1 | 2);
    w.tick(1100);
    const second = w.P.state()!.said!;
    expect([second.how, second.act !== first]).toEqual(["refused", true]);
    // (past the time the first was waited for)
    w.state(2200, 0, A1 | 2);
    w.tick(2200);
    expect(w.P.state()!.said).toEqual(second);
  });
  test("B: nothing turned while it goes down; lifted, the page turned and where one is among them, for a moment", () => {
    const w = mind();
    w.tick(2900);
    const still = [...w.P.ring];
    w.state(2950, B);
    w.tick(2950);
    expect([w.P.state()!.page, [...w.P.ring]]).toEqual(["horizon", still]);
    w.state(3000, 0);
    w.tick(3000);
    const turned = [...w.P.ring];
    expect([w.P.state()!.page, w.P.state()!.auto]).toEqual(["thrust", false]);
    w.state(3700);
    w.tick(3700);
    w.state(4500);
    w.tick(4500);
    w.tick(4600);
    expect([...w.P.ring]).not.toEqual(turned);
    expect(turned.filter((c) => c > 0).length).toBeGreaterThan(0);
  });
  test("a mode of one page: B leaves it the game's choice", () => {
    const w = mind(() => null, "free");
    w.state(1050, B);
    w.tick(1050);
    w.state(1100, 0);
    w.tick(1100);
    expect(w.P.state()).toMatchObject({ page: "free", auto: true });
  });
  test("A held takes everything back: another finger still down repeats no more", () => {
    const w = mind();
    // (A6, bit 5 of the pads: it repeats)
    w.state(1050, A, 32);
    for (let t = 1050; t < 1050 + LONG_MS; t += 50) w.tick(t);
    w.tick(1050 + LONG_MS);
    expect(w.asked).toContain("stopFlight");
    expect(w.l.held("A6")).toBe(false);
    const n = w.asked.length;
    for (let t = 1700; t < 2800; t += 50) {
      w.state(t, A, 32);
      w.tick(t);
    }
    expect(w.asked.length).toBe(n);
  });
  test("its sounds: two within a fifth of a second are one; at a fifth, two", () => {
    const tones = (apart: number) => {
      const w = mind(() => "no");
      w.x.sound = true;
      w.did();
      w.state(1050, 0, A1);
      w.tick(1050);
      w.state(1050 + apart, 0, A1 | 2);
      w.tick(1050 + apart);
      return w.did().filter((l) => l.startsWith(">T")).length;
    };
    expect([tones(50), tones(199), tones(200)]).toEqual([1, 1, 2]);
  });
});

describe("its limits, to the figure", () => {
  test("the stick's order flown a fifth of a second, no more, by the craft it was given to", () => {
    const P = new Pupitre({ view: () => demoView("f35", 3), ask: () => null });
    const stick = { pitch: 0.5, roll: 0 };
    (P as unknown as { flown: unknown }).flown = { stick, at: 1000, vessel: "f35" };
    expect([P.stick(1200, "f35"), P.stick(1201, "f35"), P.stick(1100, "a320")]).toEqual([stick, null, null]);
  });
  test("a take-off: climbing at more than 2 m/s, under 600 m", () => {
    const at = (heightM: number, climbMps: number) => modeOf({ piloting: true, aircraft: true, heightM, climbMps } as never);
    expect([at(599, 2.1), at(600, 2.1), at(599, 2)]).toEqual(["takeoff", "cruise", "cruise"]);
  });
});

describe("the panel's host", () => {
  const settled = async () => {
    for (let i = 0; i < 60; i++) await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  };
  type Inside = { mind: Pupitre; demo: Pupitre | null };
  test("the cable out, a craft looked at in the settings: told at once; its link kept by nobody, one link when it is back", async () => {
    const w = await new PanelWorld().connected();
    w.host.show("a320");
    const inside = w.host as unknown as Inside;
    const seen: string[] = [];
    w.host.onChange = () => void seen.push(w.host.status().phase);
    w.board.pull();
    await settled();
    expect(seen.at(-1)).toBe("off");
    expect([inside.mind.links.size, inside.demo!.links.size]).toEqual([0, 0]);
    w.plugged();
    await settled();
    expect([inside.mind.links.size, inside.demo!.links.size]).toEqual([1, 1]);
  });
  test("each change of its phase told once, none while it stays; the time of its beats measured", async () => {
    const w = new PanelWorld();
    expect(await w.host.connect()).toBeNull();
    const seen: string[] = [];
    w.host.onChange = () => void seen.push(w.host.status().phase);
    await w.run(1000);
    expect(seen).toEqual(["greeting", "live"].slice(-seen.length));
    expect(seen.at(-1)).toBe("live");
    w.board.frozen = true;
    seen.length = 0;
    await w.run(3000);
    expect(seen).toEqual(["silent"]);
    expect(w.host.status().costMs).toBeGreaterThan(0);
  });
  test("the lights' test: white going round, five seconds, then the page again", async () => {
    const w = await new PanelWorld().connected();
    w.view = () => demoView("f35", 3);
    await w.run(1500);
    const inside = w.host as unknown as Inside;
    const page = [...inside.mind.ring];
    expect(w.host.test()).toBe(true);
    await w.run(500);
    const lit = [...inside.mind.ring];
    expect(lit).not.toEqual(page);
    expect(inside.mind.override).not.toBeNull();
    await w.run(4400);
    expect(inside.mind.override).not.toBeNull();
    // (over at five seconds, not a beat later)
    await w.run(100);
    expect(inside.mind.override).toBeNull();
  });
  test("the board taken away while the one of the settings is on screen: the panel goes on beating", async () => {
    const w = await new PanelWorld().connected();
    w.host.openVirtual();
    await w.run(200);
    await w.host.disconnect();
    await settled();
    expect(w.timers).toBe(1);
    w.host.closeVirtual();
    expect(w.timers).toBe(0);
  });
  test("one that is not Adafruit's is not taken up by itself", async () => {
    const w = new PanelWorld();
    w.allowed.push(new FakeBoard(() => w.t, 0x1234));
    await w.host.resume();
    expect(w.host.status().phase).toBe("off");
  });
});

describe("what is sent", () => {
  test("a frame when it changes, 45 ms apart at the least; the same one again after half a second; the settings when they change", () => {
    const { l, state, live, did } = cable();
    live(1000);
    const red = darkRing().fill(9);
    const n = l.stats.frames;
    l.show(red, CONF, 1044);
    expect(did()).toEqual([]);
    l.show(red, CONF, 1045);
    expect([did(), l.stats.frames - n]).toEqual([[frame(red)], 1]);
    l.show(red, CONF, 1544);
    expect(did()).toEqual([]);
    l.show(red, CONF, 1545);
    expect(did()).toEqual([frame(red)]);
    state(1600);
    l.show(red, { ...CONF, bright: 90 }, 1600);
    expect(did()).toEqual([config(90, true, false)]);
  });
  test("the cable not following: said dropped, not taken as sent; mute, nothing more sent", () => {
    const { l, port, live, did } = cable();
    live(1000);
    const red = darkRing().fill(9);
    port.busy = true;
    l.show(red, CONF, 1100);
    port.busy = false;
    expect([l.stats.dropped, did()]).toEqual([1, []]);
    l.show(red, CONF, 1150);
    expect(did()).toEqual([frame(red)]);
    // (the silence seen by the drawing itself, whoever takes its gestures)
    l.show(darkRing(), CONF, 1000 + SILENCE_MS + 1);
    expect([l.phase, did()]).toEqual(["silent", []]);
  });
  test("the game's goodbye: said once, what was held let go; back only once it speaks up again, told all anew", () => {
    const { l, say, state, live, did } = cable();
    live(1000);
    state(1050, 1);
    l.bye();
    expect([did(), l.phase, l.held("A"), l.state, l.take(1060)]).toEqual([[leave()], "greeting", false, null, []]);
    l.bye();
    expect(did()).toEqual([]);
    state(1100);
    expect(l.phase).toBe("greeting");
    say(1200, HELLO);
    state(1200);
    l.show(darkRing(), CONF, 1200);
    expect(did()).toEqual([greet(), config(40, true, false), frame(darkRing())]);
  });
});
