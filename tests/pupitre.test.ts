// The Circuit Playground panel's mind and its pages (docs/PLAN-PUPITRE-CPX.md): every craft and every mode has its own, each page draws and
// acts, the grammar is one; the port opened by a click alone, one owner at a time; no light ever flashes more than three times a second.
import { describe, expect, test } from "bun:test";
import { PadControls } from "../src/input/devices";
import { KEYMAP } from "../src/input/keymap";
import { CRAFT_PAGES } from "../src/pupitre/crafts";
import { type DemoCraft, demoView } from "../src/pupitre/demo";
import { ANGLE, C, Paint } from "../src/pupitre/draw";
import { FlashGuard } from "../src/pupitre/flash-guard";
import { MODE_LINES, type ModeInput, modeOf, pagesNow } from "../src/pupitre/modes";
import { darkRing } from "../src/pupitre/protocol";
import { Reading } from "../src/pupitre/sense";
import type { Act, PupitreMode } from "../src/pupitre/view";
import { IN_USE } from "../src/pupitre/web-serial";
import type { VesselId } from "../src/vessels";
import { FakeBoard, PanelWorld, worstFlashes } from "./pupitre-world";

const CRAFTS = Object.keys(CRAFT_PAGES) as VesselId[];
const DEMOS: DemoCraft[] = [...CRAFTS, "photo-drone"];
/** the pages whose figures the demo keeps still: a craft at rest aboard */
const STILL = new Set([
  "a320/fcu",
  "ranger/board",
  "lander/board",
  "endurance/board",
  "shuttle/orbit",
  "shuttle/board",
  "drone/pack",
  "photo-drone/pack",
]);
const MODES = Object.keys(MODE_LINES) as PupitreMode[];
/** the actions the keyboard has (what a key does, a contact may) */
const KEYS = new Set(KEYMAP.flatMap((s) => s.rows.flatMap((r) => (r.bind ?? []).map((b) => (b.arg ? `${b.do}:${b.arg}` : b.do)))));

describe("the panel's pages", () => {
  test("each craft has its line: four pages at least, each with its two names and its action, a different one for each", () => {
    for (const c of CRAFTS)
      for (const set of CRAFT_PAGES[c].sets) {
        expect(set.length).toBeGreaterThanOrEqual(4);
        expect(new Set(set.map((p) => p.id)).size).toBe(set.length);
        for (const p of set) for (const n of [p.name, p.a.name]) expect([n.fr.length > 1, n.en.length > 1]).toEqual([true, true]);
      }
  });

  test("an action is a key the keyboard has, or one of the game's tools: none of its own", () => {
    const acts: Act[] = [
      ...CRAFTS.flatMap((c) => [
        ...Object.values(CRAFT_PAGES[c].pads),
        ...CRAFT_PAGES[c].sets.flat().flatMap((p) => [p.a, p.less, p.more]),
      ]),
      ...MODES.flatMap((m) => (MODE_LINES[m].own ?? []).flatMap((p) => [p.a, p.b, p.less, p.more])),
    ].filter((a): a is Act => !!a);
    for (const a of acts) {
      if ("key" in a.do)
        expect([a.name.en, KEYS.has(a.do.arg ? `${a.do.key}:${a.do.arg}` : a.do.key) || KEYS.has(a.do.key)]).toEqual([a.name.en, true]);
      // (no shot from the board: the countermeasures alone)
      expect(JSON.stringify(a.do)).not.toMatch(/"fire"|"weapon"|"lock"|eject/);
    }
  });

  test("each page draws, and moves with the figures", () => {
    for (const d of DEMOS)
      for (const p of pagesNow(demoView(d, 0)).pages) {
        const at = (s: number) => {
          const P = new Paint();
          p.draw(P, demoView(d, s));
          return Array.from(P.ring).join();
        };
        const seen = new Set([0, 1, 2, 3, 4.5, 6].map(at));
        expect([d, p.id, seen.size > 1 || STILL.has(`${d}/${p.id}`)]).toEqual([d, p.id, true]);
        expect([d, p.id, [...seen].every((r) => /[1-9]/.test(r))]).toEqual([d, p.id, true]);
      }
  });

  test("a page draws whatever the figures: nothing known, not a number, no block of the craft's", () => {
    for (const d of DEMOS)
      for (const p of pagesNow(demoView(d, 0)).pages) {
        const v = demoView(d, 1);
        const bad = { ...v.t, orbit: null, space: null, shuttle: null, jet: null, airliner: null, helicopter: null, drone: null };
        bad.nav = { target: null, runway: null };
        bad.flight = Object.fromEntries(Object.entries(bad.flight).map(([k, x]) => [k, typeof x === "number" ? Number.NaN : x])) as never;
        const P = new Paint();
        p.draw(P, { ...v, t: bad });
        expect(P.ring.length).toBe(30);
      }
  });

  test("red is the alarm's alone", () => {
    for (const d of DEMOS)
      for (const p of pagesNow(demoView(d, 0)).pages)
        for (let s = 0; s < 20; s += 0.5) {
          const P = new Paint();
          p.draw(P, demoView(d, s));
          for (let i = 0; i < 30; i += 3)
            expect([d, p.id, P.ring[i]! > 150 && P.ring[i + 1]! < 40 && P.ring[i + 2]! < 40]).toEqual([d, p.id, false]);
        }
  });

  test("each mode has a page in each craft: its own, or one of the craft's by its name", () => {
    for (const m of MODES)
      for (const d of DEMOS) {
        const { pages, forward } = pagesNow(demoView(d, 0, m));
        expect([m, d, pages[forward] !== undefined]).toEqual([m, d, true]);
        // (named, not the first by default)
        if (MODE_LINES[m].craft)
          expect([m, d, [...MODE_LINES[m].craft!, "horizon", "attitude", "phase"].some((id) => pages.some((p) => p.id === id))]).toEqual([
            m,
            d,
            true,
          ]);
      }
  });
});

describe("the mode read", () => {
  const still: ModeInput = {
    ...{
      title: false,
      menu: false,
      paused: false,
      photo: false,
      ejected: false,
      lost: false,
      onFoot: false,
      follows: false,
      piloting: true,
    },
    ...{ spectating: false, inRoom: false, activity: null, refuelling: false, task: false, race: false, lesson: false, onGround: false },
    ...{ launch: false, entry: false, docking: false, blackhole: false, aircraft: true, runway: false, heightM: 3000, climbMps: 0 },
  };
  test("each from what says it, the first of them when several do", () => {
    const say = (x: Partial<ModeInput>) => modeOf({ ...still, ...x });
    expect(say({})).toBe("cruise");
    const cases: [Partial<ModeInput>, PupitreMode][] = [
      [{ title: true, menu: true, piloting: false }, "title"],
      [{ menu: true, paused: true }, "menu"],
      [{ paused: true, activity: "combat" }, "pause"],
      [{ photo: true, paused: true }, "photo"],
      [{ ejected: true, activity: "combat" }, "ejected"],
      [{ lost: true }, "crash"],
      [{ onFoot: true, spectating: true }, "foot"],
      [{ follows: true }, "follow"],
      [{ piloting: false }, "free"],
      [{ spectating: true }, "free"],
      [{ spectating: true, inRoom: true }, "room"],
      [{ refuelling: true, activity: "combat" }, "refuel"],
      [{ activity: "combat" }, "combat"],
      [{ activity: "aero" }, "aerobatics"],
      [{ activity: "course" }, "school"],
      [{ lesson: true }, "school"],
      [{ race: true }, "race"],
      [{ task: true }, "rescue"],
      [{ activity: "mission" }, "challenge"],
      [{ activity: "spaceChal" }, "challenge"],
      [{ docking: true }, "docking"],
      [{ launch: true, onGround: true }, "launch"],
      [{ entry: true }, "entry"],
      [{ blackhole: true }, "blackhole"],
      [{ onGround: true, runway: true }, "ground"],
      [{ runway: true, heightM: 300 }, "approach"],
      [{ heightM: 200, climbMps: 8 }, "takeoff"],
      [{ heightM: 200, climbMps: 8, aircraft: false }, "cruise"],
    ];
    for (const [x, m] of cases) expect([JSON.stringify(x), say(x)]).toEqual([JSON.stringify(x), m]);
    // (every mode has a way to be)
    expect(new Set([...cases.map((c) => c[1]), "cruise"])).toEqual(new Set(MODES));
  });
});

describe("the figures read", () => {
  test("whole five times a second, the attitude in between; at every beat while an answer is waited for", () => {
    let whole = 0;
    let own = true;
    const R = new Reading(
      (now) => (whole++, demoView("f35", now)),
      () => (own ? { heading_deg: 1, pitch_deg: 2, roll_deg: 3 } : null),
    );
    const beats = (from: number, n: number) => {
      whole = 0;
      for (let i = 0; i < n; i++) R.view(from + i * 0.05);
      return whole;
    };
    expect(beats(10, 20)).toBe(5);
    expect(R.view(10.96).t.attitude).toEqual({ heading_deg: 1, pitch_deg: 2, roll_deg: 3 });
    R.asked(12);
    expect(beats(12, 20)).toBe(20);
    // (a craft whose attitude is its own flight's)
    own = false;
    expect(beats(20, 20)).toBe(10);
  });
});

describe("the strokes", () => {
  test("the ring as a clock: the lights round it, none at noon nor at six", () => {
    expect(ANGLE.map(Math.round)).toEqual([330, 300, 270, 240, 210, 150, 120, 90, 60, 30]);
  });
  test("a horizon: level, the sky above; banked to the right, the ground rises on the right; nose up, more sky", () => {
    const blue = (pitch: number, roll: number) => {
      const p = new Paint();
      p.horizon(pitch, roll);
      return (i: number) => p.ring[i * 3 + 2]!;
    };
    const level = blue(0, 0);
    expect([level(0) > 200, level(9) > 200, level(4) < 40, level(5) < 40]).toEqual([true, true, true, true]);
    const right = blue(0, 40);
    // (seen from the seat, the horizon turns the other way: the lower wing's side is the ground)
    expect(right(7)).toBeLessThan(right(2));
    expect(blue(25, 0)(3)).toBeGreaterThan(level(3));
  });
  test("a gauge from seven o'clock over noon to five", () => {
    const p = new Paint();
    p.gauge(0.5, C.white, null);
    expect([4, 3, 2, 1, 0].every((i) => p.ring[i * 3] === 255)).toBe(true);
    expect([9, 8, 7, 6, 5].every((i) => p.ring[i * 3] === 0)).toBe(true);
  });
});

describe("the flashes", () => {
  test("whatever is asked, three a second at the most; a slow change goes through whole", () => {
    const G = new FlashGuard();
    const shown: { at: number; ring: Uint8Array }[] = [];
    for (let t = 0; t < 5000; t += 50) shown.push({ at: t, ring: G.pass(darkRing().fill((t / 50) % 2 ? 255 : 0), t) });
    expect(worstFlashes(shown)).toBeLessThanOrEqual(3);
    // (the witness: the same without the guard)
    expect(worstFlashes(shown.map((x, i) => ({ at: x.at, ring: darkRing().fill(i % 2 ? 255 : 0) })))).toBeGreaterThan(9);
    const slow = new FlashGuard();
    for (let t = 0; t < 4000; t += 50) {
      const v = Math.round(127 + 127 * Math.sin((2 * Math.PI * t) / 1000));
      expect(slow.pass(darkRing().fill(v), t)[0]).toBe(v);
    }
  });
});

describe("the grammar", () => {
  test("B turns the pages and comes back, held it gives them back to the game", async () => {
    const w = await new PanelWorld().connected();
    const first = w.host.status().state!;
    expect([first.page, first.auto]).toEqual(["horizon", true]);
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      await w.press("B");
      seen.push(w.host.status().state!.page);
    }
    expect(seen).toEqual(["thrust", "load", "final", "combat", "horizon"]);
    expect(w.host.status().state!.auto).toBe(false);
    await w.press("B", 700);
    expect(w.host.status().state!.auto).toBe(true);
    // (the mode changes, the page follows; the player's own choice does not move)
    w.mode = "combat";
    await w.run(100);
    expect(w.host.status().state!.page).toBe("threats");
    expect(w.asked).toEqual([]);
  });

  test("A does what the page says, an alarm first; held, every automatism let go", async () => {
    const w = await new PanelWorld().connected();
    await w.press("A");
    await w.run(50);
    expect(w.names()).toEqual(["jetSystem:ap"]);
    expect(w.host.status().state!.said).toEqual({ act: "Autopilot", how: "taken" });
    w.alarm = true;
    await w.run(100);
    await w.press("A");
    await w.press("A");
    expect(w.names()).toEqual(["jetSystem:ap", "ack", "jetSystem:ap"]);
    await w.press("A", 700);
    expect(w.names().at(-1)).toBe("stopFlight");
  });

  test("the switch to the left: the pages turn, the alarm is acknowledged, nothing commands the craft", async () => {
    const w = await new PanelWorld().connected();
    w.board.fingers.left = true;
    await w.run(100);
    for (const c of ["A", "A1", "A2", "A3", "A4", "A5"] as const) await w.press(c);
    await w.press("A", 700);
    expect(w.asked).toEqual([]);
    expect(w.host.status().state).toMatchObject({ watching: true, said: { how: "watching" } });
    w.alarm = true;
    await w.run(100);
    await w.press("A");
    await w.press("B");
    expect([w.names(), w.host.status().state!.page]).toEqual([["ack"], "thrust"]);
  });

  test("a refusal is seen as one: amber, never green", async () => {
    const w = await new PanelWorld().connected();
    w.refuses = true;
    const greens = () =>
      Array.from({ length: 10 }, (_, i) => w.board.board.look(w.t).slice(i * 3, i * 3 + 3)).filter(
        (c) => c[1]! > 150 && c[0]! < 90 && c[2]! < 120,
      ).length;
    let green = 0;
    await w.press("A1");
    await w.run(1600, () => (green = Math.max(green, greens())));
    expect(w.names()).toEqual(["gear"]);
    expect([w.host.status().state!.said!.how, green < 10]).toEqual(["refused", true]);
    w.refuses = false;
    await w.press("A1", 50);
    await w.run(25);
    expect(w.host.status().state!.said!.how).toBe("taken");
    expect(greens()).toBeGreaterThan(5);
  });

  test("A5 and A6 set what the page shows, held they repeat; without it, the board's light", async () => {
    const w = await new PanelWorld().connected();
    await w.press("A6", 1100);
    // (one at once, one half a second later, then four a second)
    expect(w.names().length).toBeGreaterThanOrEqual(3);
    expect(w.names().length).toBeLessThanOrEqual(5);
    expect(new Set(w.names())).toEqual(new Set(["jet_autopilot"]));
    w.asked = [];
    w.host.page("final");
    const was = w.bright;
    await w.press("A5");
    expect([w.names(), w.bright]).toEqual([[], was - 10]);
  });

  test("in a menu, on foot: the pads do nothing, A and B are the menu's", async () => {
    const w = new PanelWorld();
    w.mode = "title";
    await w.connected();
    for (const c of ["A1", "A2", "A3", "A4", "A7", "A", "B"] as const) await w.press(c);
    expect(w.names()).toEqual(["menu:ok", "menu:next"]);
  });
});

describe("flown by the tilt", () => {
  const lean = (w: PanelWorld, ax: number, ay: number) => Object.assign(w.board.fingers, { ax, ay });
  const flying = async () => {
    const w = new PanelWorld();
    w.tilt = true;
    await w.connected();
    // (lying askew on the table: that is the middle)
    lean(w, 12, -8);
    await w.run(200);
    expect(w.host.stick()).toBeNull();
    w.finger("A7", true);
    await w.run(150);
    expect(w.host.stick()).toEqual({ pitch: 0, roll: 0 });
    return w;
  };

  test("a finger on A7: the way it lies is the middle, right side down banks right, the socket up raises the nose; the finger lifted, nothing", async () => {
    const w = await flying();
    lean(w, 12 - 40, -8);
    await w.run(150);
    const right = w.host.stick()!;
    expect([right.roll > 0.3, right.roll < 1, Math.abs(right.pitch)]).toEqual([true, true, 0]);
    lean(w, 12, -8 + 80);
    await w.run(150);
    expect(w.host.stick()).toEqual({ pitch: 1, roll: 0 });
    // (a tremble is no order)
    lean(w, 12 + 8, -8 - 8);
    await w.run(150);
    expect([w.host.stick()!.pitch, w.host.stick()!.roll].map(Math.abs)).toEqual([0, 0]);
    lean(w, 80, 80);
    w.finger("A7", false);
    await w.run(100);
    expect(w.host.stick()).toBeNull();
    // (touched again: the middle is where it lies now)
    w.finger("A7", true);
    await w.run(150);
    expect(w.host.stick()).toEqual({ pitch: 0, roll: 0 });
    expect(w.asked).toEqual([]);
  });

  test("whatever stops it stops the stick: the switch, Backspace, the cable, a mute board, a page held up, a drone, the option", async () => {
    const stops: [string, (w: PanelWorld) => void | Promise<void>, number][] = [
      ["the switch on « I watch »", (w) => void (w.board.fingers.left = true), 100],
      ["Backspace", (w) => w.host.pilotTakes(), 100],
      ["the cable out", async (w) => (w.board.pull(), await flushAll(w)), 25],
      ["a board gone mute", (w) => void (w.board.frozen = true), 2100],
      ["the page held up", (w) => void (w.stuck = true), 250],
      ["a drone taken", (w) => void (w.craft = "drone"), 100],
      ["the option off", (w) => void (w.tilt = false), 100],
      ["a menu", (w) => void (w.mode = "title"), 100],
    ];
    for (const [what, stop, ms] of stops) {
      const w = await flying();
      lean(w, -60, -8);
      await w.run(150);
      expect([what, w.host.stick()!.roll]).toEqual([what, 1]);
      await stop(w);
      await w.run(ms);
      expect([what, w.host.stick()]).toEqual([what, null]);
      if (what !== "Backspace") continue;
      // (the finger still there: nothing until it is lifted)
      await w.run(500);
      expect(w.host.stick()).toBeNull();
    }
  });

  test("a stick among the player's own: added to them, never past the full", () => {
    const P = new PadControls(() => []);
    P.panel = () => ({ pitch: 0.4, roll: -1 });
    expect(P.read().commands.axes).toEqual({ pitch: 0.4, roll: -1 });
    P.panel = () => null;
    expect(P.read().commands.axes).toEqual({});
    P.panel = () => ({ pitch: 1, roll: 1 });
    P.suspended = true;
    expect(P.read().commands.axes).toEqual({});
  });
});

describe("the sounds", () => {
  test("none unless asked for; then short, one at a time", async () => {
    const heard = async (on: boolean) => {
      const w = new PanelWorld();
      w.sound = on;
      await w.connected();
      for (let i = 0; i < 6; i++) await w.press("A1", 50);
      w.refuses = true;
      await w.press("A1", 50);
      await w.run(1200);
      return w.board.heard.filter((l) => l.startsWith(">T"));
    };
    expect(await heard(false)).toEqual([]);
    const on = await heard(true);
    expect([on.length > 2, on.length <= 7, on.at(-1)!.startsWith(">T 196 140")]).toEqual([true, true, true]);
  });
});

describe("the board drawn in the settings", () => {
  test("a click shorter than a beat is one press; its cable is its own, gone with the screen", async () => {
    const w = new PanelWorld();
    const V = w.host.openVirtual();
    await w.run(1200);
    expect([V.link.phase, w.host.status().phase, w.host.status().state!.page]).toEqual(["live", "off", "horizon"]);
    V.finger("B", true);
    V.finger("B", false);
    await w.run(300);
    expect(w.host.status().state!.page).toBe("thrust");
    V.finger("A", true);
    V.finger("A", false);
    await w.run(300);
    expect(w.names()).toEqual(["jetSystem:athr"]);
    // (a craft looked at: its figures invented, the game asked nothing)
    w.host.show("h145");
    await w.run(200);
    V.finger("A", true);
    V.finger("A", false);
    await w.run(300);
    expect([w.names().length, w.host.status().state!.said!.how, w.host.pages().length]).toEqual([1, "taken", 5]);
    w.host.closeVirtual();
    expect([w.timers, w.host.drawn]).toEqual([0, false]);
  });
});

describe("the port", () => {
  test("nothing runs without a board: no timer, no figure read; a click opens it, the player lets it go", async () => {
    const w = new PanelWorld();
    await w.run(1000);
    expect([w.timers, w.views, w.host.status().phase]).toEqual([0, 0, "off"]);
    await w.connected();
    expect([w.timers, w.host.status().phase, w.host.status().board?.version]).toEqual([1, "live", "1.0.0"]);
    await w.host.disconnect();
    await flushAll(w);
    // (the board back to its own lights at once, not after a silence)
    expect([w.timers, w.host.status().phase, w.board.board.link, w.board.readable]).toEqual([0, "off", "idle", null]);
    // (let go by the player: not taken up again by itself)
    w.plugged();
    await flushAll(w);
    expect(w.host.status().phase).toBe("off");
  });

  test("the chooser closed, no serial port, a port in use: said, nothing broken", async () => {
    const w = new PanelWorld();
    w.chosen = null;
    expect(await w.host.connect()).toBe("No port chosen");
    w.chosen = w.board;
    // (the Linux computer reads it)
    await w.board.open();
    expect(await w.host.connect()).toBe(IN_USE);
    expect([w.timers, w.host.status().error]).toEqual([0, IN_USE]);
  });

  test("the cable out, then back: taken up again by itself, the setting on; off, it waits for the player", async () => {
    const w = await new PanelWorld().connected();
    w.board.pull();
    await flushAll(w);
    expect([w.host.status().phase, w.timers]).toEqual(["off", 0]);
    w.on = false;
    w.plugged();
    await flushAll(w);
    expect(w.host.status().phase).toBe("off");
    w.on = true;
    w.plugged();
    await flushAll(w);
    await w.run(200);
    expect(w.host.status().phase).toBe("live");
  });

  test("a board that is not ours: said within three seconds, nothing sent to it", async () => {
    const w = new PanelWorld();
    const other = new FakeBoard(() => w.t);
    other.frozen = true;
    w.chosen = w.board = other;
    await w.host.connect();
    // (what Sam's board said on 28 Dec 2026: a Firmata greeting)
    other.say("\xf0\x79\x02\x05CircuitPlaygroundFirmata.ino\xf7");
    await w.run(3200);
    expect([w.host.status().phase, w.host.status().state?.watching]).toEqual(["foreign", true]);
    expect(other.heard).toEqual([]);
  });

  test("the page hidden: the board back to its own lights at once, and greeted again after", async () => {
    const w = await new PanelWorld().connected();
    w.hidden = true;
    await w.run(100);
    // (and it stays there: a page that draws nothing does not answer it — it lay dark, then amber, in turns)
    let others = 0;
    await w.run(6000, () => void (w.board.board.link !== "idle" && others++));
    expect(others).toBe(0);
    w.hidden = false;
    await w.run(200);
    expect([w.board.board.link, w.host.status().phase]).toEqual(["live", "live"]);
  });

  test("the rate is bounded: nothing said twice for nothing, twenty frames a second at most", async () => {
    const w = await new PanelWorld().connected();
    const n = w.board.heard.length;
    await w.run(5000);
    const lines = w.board.heard.slice(n);
    expect(lines.length).toBeLessThanOrEqual(100);
    // (still: a sign of life twice a second)
    w.host.page("final");
    w.view = () => demoView("f35", 3);
    await w.run(2000);
    const m = w.board.heard.length;
    await w.run(5000);
    expect(w.board.heard.length - m).toBeLessThanOrEqual(11);
    expect(w.board.heard.length - m).toBeGreaterThanOrEqual(9);
  });
});

const flushAll = async (_: PanelWorld) => {
  for (let i = 0; i < 60; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
};
