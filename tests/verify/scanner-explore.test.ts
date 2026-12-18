// The scanner, explored on the REAL code (PLAN-SCANNER-AAA SC0, 18 Dec 2026): scanner/state.ts's Scanner, ScanGesture and
// stepGesture — the one path of ⇧@ in main.ts (scanGestureDo) — and the verbs `__bh.scanner`, TARS and the wheel call (pulse, hold,
// mode, stop: main.ts scannerApi is those, the mode written to the setting first). Every sequence of the key's gestures (a tap, two
// taps, the key held to the wheel and released, the key lost), the verbs in each mode, Backspace, the clock run on, up to the
// depth. Judged after each step and after the frame flown:
//   SCN-1  one state: the held scan wanted on ⇔ its phase « in » or « on »; off ⇔ « out » or none; `active` ⇔ a wave or a presence;
//   SCN-2  a wave ends: never older than SCAN_WAVE_MS once the frame is drawn; its presence 0…1;
//   SCN-3  Backspace (stop) leaves nothing on: no wave, the held scan off;
//   SCN-4  the key never stuck: after its up (or its loss) neither down nor the wheel open;
//   SCN-5  the mode one of the five; the verbs keep the one they were given;
//   SCN-6  a tap does what it says: the held scan on — off; else one pulse more; a double after a pulse — the held scan on.
import { describe, expect, setDefaultTimeout, test } from "bun:test";
import {
  SCAN_DOUBLE_MS,
  SCAN_HOLD_KEY_MS,
  SCAN_MODES,
  SCAN_WAVE_MS,
  ScanGesture,
  Scanner,
  type ScanMode,
  stepGesture,
} from "../../src/scanner/state";
import { type ExploreSpec, explore } from "./explorer";

setDefaultTimeout(120_000);

interface World {
  sc: Scanner;
  g: ScanGesture;
  t: number;
  /** what the page did with the wheel (opened, released) — the effects stepGesture hands it */
  wheel: boolean;
  /** the last step's verdicts to check (what the action meant) */
  expect: { mode?: ScanMode; stopped?: boolean; tapWas?: { held: boolean; pulses: number } } | null;
}

const press = (w: World, evs: ReturnType<ScanGesture["up"]>) => {
  const fx = stepGesture(w.sc, evs, w.t);
  if (fx.wheelOpen) w.wheel = true;
  if (fx.wheelRelease) w.wheel = false;
};

const tap = (w: World, gap = 80) => {
  w.g.down(w.t);
  w.t += gap;
  press(w, w.g.tick(w.t));
  press(w, w.g.up(w.t));
};

const ACTIONS: ExploreSpec<World>["actions"] = [
  {
    id: "tap",
    run: (w) => {
      w.expect = { tapWas: { held: w.sc.held, pulses: w.sc.pulses } };
      w.t += SCAN_DOUBLE_MS + 10;
      tap(w);
    },
  },
  {
    id: "double",
    run: (w) => {
      w.t += SCAN_DOUBLE_MS + 10;
      const wasHeld = w.sc.held;
      tap(w);
      w.t += 100;
      tap(w);
      w.expect = null;
      if (!wasHeld && !w.sc.held) throw new Error("a double after a pulse left the held scan off");
    },
  },
  {
    id: "hold-wheel",
    run: (w) => {
      w.g.down(w.t);
      w.t += SCAN_HOLD_KEY_MS + 20;
      press(w, w.g.tick(w.t));
      if (!w.wheel) throw new Error("the key held past SCAN_HOLD_KEY_MS left the wheel shut");
      w.t += 200;
      press(w, w.g.up(w.t));
      w.expect = null;
    },
  },
  {
    // (a slow frame: the key held long, no tick before its up — still the wheel, opened and released)
    id: "hold-no-tick",
    run: (w) => {
      w.g.down(w.t);
      w.t += SCAN_HOLD_KEY_MS + 50;
      press(w, w.g.up(w.t));
      w.expect = null;
    },
  },
  {
    id: "key-lost",
    run: (w) => {
      w.g.down(w.t);
      w.t += SCAN_HOLD_KEY_MS + 20;
      press(w, w.g.tick(w.t));
      press(w, w.g.cancel());
      w.expect = null;
    },
  },
  ...SCAN_MODES.map((m) => ({
    id: `pulse:${m}`,
    run: (w: World) => {
      w.sc.pulse(w.t, m);
      w.expect = { mode: m };
    },
  })),
  {
    id: "hold-on:load",
    run: (w) => {
      w.sc.hold(w.t, true, "load");
      w.expect = { mode: "load" };
    },
  },
  {
    id: "hold-off",
    run: (w) => {
      w.sc.hold(w.t, false);
      w.expect = null;
    },
  },
  {
    id: "mode:topo",
    run: (w) => {
      w.sc.setMode("topo");
      w.expect = { mode: "topo" };
    },
  },
  {
    id: "backspace",
    run: (w) => {
      w.sc.stop(w.t);
      w.expect = { stopped: true };
    },
  },
  {
    id: "wait-1s",
    run: (w) => {
      w.t += 1000;
      w.sc.view(w.t);
      w.expect = null;
    },
  },
  {
    id: "wait-4s",
    run: (w) => {
      w.t += 4000;
      w.sc.view(w.t);
      w.expect = null;
    },
  },
];

export function check(w: World, sc: Scanner = w.sc): { id: string; why: string }[] {
  const out: { id: string; why: string }[] = [];
  const v = sc.view(w.t);
  if (sc.held !== (v.heldPhase === "in" || v.heldPhase === "on"))
    out.push({ id: "SCN-1:ONE-STATE", why: `held ${sc.held}, phase ${v.heldPhase}` });
  if (v.active !== (!!v.wave || v.held > 0))
    out.push({ id: "SCN-1:ONE-STATE", why: `active ${v.active}, wave ${!!v.wave}, held ${v.held}` });
  if (sc.wave && w.t - sc.wave.at >= SCAN_WAVE_MS) out.push({ id: "SCN-2:WAVE-ENDS", why: `a wave ${w.t - sc.wave.at} ms old` });
  if (!(v.held >= 0 && v.held <= 1)) out.push({ id: "SCN-2:WAVE-ENDS", why: `presence ${v.held}` });
  if (w.expect?.stopped && (sc.wave || sc.held)) out.push({ id: "SCN-3:STOP", why: `after Backspace: wave ${!!sc.wave}, held ${sc.held}` });
  if (w.g.isDown || w.g.wheelOpen || w.wheel)
    out.push({ id: "SCN-4:KEY-FREE", why: `down ${w.g.isDown}, wheel ${w.g.wheelOpen}, page's wheel ${w.wheel}` });
  if (!(SCAN_MODES as readonly string[]).includes(sc.mode)) out.push({ id: "SCN-5:MODE", why: `mode ${sc.mode}` });
  if (w.expect?.mode && sc.mode !== w.expect.mode) out.push({ id: "SCN-5:MODE", why: `asked ${w.expect.mode}, kept ${sc.mode}` });
  const was = w.expect?.tapWas;
  if (was) {
    if (was.held && sc.held) out.push({ id: "SCN-6:TAP", why: "a tap left the held scan on" });
    if (!was.held && sc.pulses !== was.pulses + 1) out.push({ id: "SCN-6:TAP", why: `a tap sent ${sc.pulses - was.pulses} pulses` });
  }
  return out;
}

const spec = (depth: number): ExploreSpec<World> => ({
  setup: () => ({ sc: new Scanner(), g: new ScanGesture(), t: 1000, wheel: false, expect: null }),
  actions: ACTIONS,
  key: (w) => {
    const v = w.sc.view(w.t);
    return `${w.sc.mode}|${w.sc.held}|${v.heldPhase}|${v.wave ? Math.floor(v.wave.k * 4) : -1}|${w.sc.lastTap}`;
  },
  check: (w) => check(w),
  settle: (w) => {
    w.t += 50;
    w.sc.view(w.t);
  },
  depth,
});

describe("the scanner, explored on its real state and gestures", () => {
  test("every sequence of the key's gestures, the verbs, Backspace and the clock: SCN-1…6", () => {
    const r = explore(spec(4));
    const causes = [...new Set(r.counterexamples.map((c) => `${c.invariant}: ${c.why} (${c.path.join(" → ")})`))];
    console.log(`  ${r.states} states, ${r.transitions} transitions, ${r.ms} ms; ${causes.length} cause(s)`);
    for (const c of causes.slice(0, 20)) console.log(`  ${c}`);
    expect(r.thrown).toEqual([]);
    expect(causes).toEqual([]);
    // (every mode reached, the held scan in each of its phases)
    const keys = [...r.reached.keys()];
    for (const m of SCAN_MODES) expect(keys.some((k) => k.startsWith(`${m}|`))).toBe(true);
    for (const ph of ["in", "on", "out"]) expect(keys.some((k) => k.split("|")[2] === ph)).toBe(true);
  });

  // (rule 3: each check sees the defect it looks for, injected; and stays quiet on the real code)
  test("witnesses: a stop that keeps the wave, a wave that never ends, a tap that pulses while held — each seen", () => {
    const w: World = { sc: new Scanner(), g: new ScanGesture(), t: 1000, wheel: false, expect: null };
    expect(check(w)).toEqual([]);
    class KeepsWave extends Scanner {
      override stop(now: number) {
        this.hold(now, false);
      }
    }
    const k = new KeepsWave();
    k.pulse(w.t);
    k.stop(w.t);
    expect(check({ ...w, sc: k, expect: { stopped: true } }, k).map((x) => x.id)).toContain("SCN-3:STOP");
    class Forever extends Scanner {
      override view(now: number) {
        const keep = this.wave;
        const v = super.view(now);
        this.wave = keep;
        return v;
      }
    }
    const f = new Forever();
    f.pulse(0);
    expect(check({ ...w, t: SCAN_WAVE_MS + 1, sc: f }, f).map((x) => x.id)).toContain("SCN-2:WAVE-ENDS");
    const held = new Scanner();
    held.hold(w.t, true);
    const before = { held: true, pulses: held.pulses };
    held.pulse(w.t);
    expect(check({ ...w, sc: held, expect: { tapWas: before } }, held).map((x) => x.id)).toContain("SCN-6:TAP");
  });

  test("witness SCN-4: a key whose up is lost leaves the wheel open — seen; its cancel frees it", () => {
    const w: World = { sc: new Scanner(), g: new ScanGesture(), t: 1000, wheel: false, expect: null };
    w.g.down(w.t);
    w.t += SCAN_HOLD_KEY_MS + 10;
    press(w, w.g.tick(w.t));
    expect(check(w).map((x) => x.id)).toContain("SCN-4:KEY-FREE");
    press(w, w.g.cancel());
    expect(check(w)).toEqual([]);
  });
});
