// PLAN-SCANNER-AAA SC0 — the scanner's state: the grid of stage 0 become an instrument of the game (Sam, 18 Dec 2026). Pure: no
// DOM, no GPU — the renderer reads `view(now)` each frame, the inputs (⇧@, the wheel, `__bh.scanner`, TARS) call the same three
// verbs (`pulse`, `hold`, `setMode`). The scanner reads the world, it never writes the simulation.
//
// Its two forms (SQ1): the pulse — a wave leaves the craft, reveals the mode's view behind its front, then fades (SCAN_WAVE_MS) —
// and the held scan — the mode laid over the game until switched off, its coming and going eased (SCAN_HOLD_IN_MS,
// SCAN_HOLD_OUT_MS). Its five modes (SQ2): structure (stage 0's grid and mesh), load (what the craft has rebuilt of the world, and
// what it still waits for), topo (the relief: contours, slopes, the terrain against the craft's height), ident (the objects
// classified, labelled), space (orbits, the fields, the hole's surfaces).
//
// The key's gestures (§2 of the plan, after Tab's): a tap — a pulse (the held scan on: it goes off); two taps close together — the
// held scan on; held past SCAN_HOLD_KEY_MS — the modes' wheel, its release doing the sector picked (ScanGesture).

export const SCAN_MODES = ["structure", "load", "topo", "ident", "space"] as const;
export type ScanMode = (typeof SCAN_MODES)[number];
export const isScanMode = (m: unknown): m is ScanMode => typeof m === "string" && (SCAN_MODES as readonly string[]).includes(m);

/** a pulse's whole life [ms]: its front leaves the craft, crosses the view, the revealed mode fades behind it */
export const SCAN_WAVE_MS = 3600;
/** the held scan's coming in, going out [ms] (the ring of stage 0's C4 quater, over the game's image) */
export const SCAN_HOLD_IN_MS = 900;
export const SCAN_HOLD_OUT_MS = 700;
/** the key held this long opens the wheel [ms] (Tab's is 220: the scanner's tap is the commoner gesture) */
export const SCAN_HOLD_KEY_MS = 300;
/** two taps closer than this are a double [ms] */
export const SCAN_DOUBLE_MS = 350;

export interface ScanWave {
  /** when it left [ms] */
  at: number;
  mode: ScanMode;
}

/** What the renderer draws this frame. */
export interface ScanView {
  mode: ScanMode;
  /** the pulse: its age 0…1 over SCAN_WAVE_MS, its mode; null none */
  wave: { k: number; mode: ScanMode } | null;
  /** the held scan's presence 0…1 (eased in and out); 0 none */
  held: number;
  /** the held scan's phase */
  heldPhase: "in" | "on" | "out" | null;
  /** any of it on screen (the renderer's pass runs only then) */
  active: boolean;
}

export interface ScanStateSnapshot {
  mode: ScanMode;
  held: boolean;
  heldPhase: ScanView["heldPhase"];
  wave: { mode: ScanMode; ageMs: number } | null;
  active: boolean;
  pulses: number;
  /** the page's: the renderer's pass dispatched at the last frame (renderer.scanDrawn — SC1), its pipeline compiled */
  drawn?: boolean;
  ready?: boolean;
  load?: Record<string, number> | null;
  space?: {
    orbitPoints: number;
    rings: boolean;
    prograde: boolean;
    soi: number;
    ergosphere: boolean;
    field: boolean;
  } | null;
  /** the page's (SC2, SC4, SC5): the aimed point read back — its place, distance, height, its tiles' levels —, the summits and the
   *  buildings its samples found, the strip's facts */
  aim?: {
    lat: number;
    lon: number;
    d: number;
    h: number;
    relief: { z: number; state: number } | null;
    imagery: { z: number; state: number } | null;
  } | null;
  summits?: number;
  buildings?: number;
  facts?: string[];
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};

export class Scanner {
  mode: ScanMode = "structure";
  /** the held scan wanted on */
  held = false;
  /** when the held scan last changed (on or off) [ms]; −∞ never */
  private heldAt = Number.NEGATIVE_INFINITY;
  /** its presence when it last changed (a switch mid-way eases from there) */
  private heldFrom = 0;
  wave: ScanWave | null = null;
  /** pulses sent (a counter for the tests and the reports) */
  pulses = 0;
  /** what the key's last tap did (applyGesture: a double after a tap that switched the held scan off leaves it off) */
  lastTap: "pulse" | "holdOff" | null = null;

  /** A pulse in `mode` (else the current one). */
  pulse(now: number, mode?: ScanMode): void {
    if (mode) this.mode = mode;
    this.wave = { at: now, mode: this.mode };
    this.pulses++;
  }

  /** The held scan on or off (in `mode` if given). */
  hold(now: number, on: boolean, mode?: ScanMode): void {
    if (mode) this.mode = mode;
    if (on === this.held) return;
    this.heldFrom = this.heldLevel(now);
    this.held = on;
    this.heldAt = now;
  }

  setMode(mode: ScanMode): void {
    this.mode = mode;
  }

  /** The next mode in turn (or the previous one). */
  cycle(dir: 1 | -1 = 1): ScanMode {
    const i = SCAN_MODES.indexOf(this.mode);
    this.mode = SCAN_MODES[(i + dir + SCAN_MODES.length) % SCAN_MODES.length]!;
    return this.mode;
  }

  /** Everything off at once (Backspace: 100 % of the automatisms cut — the scan's own state too). */
  stop(now: number): void {
    this.hold(now, false);
    this.wave = null;
  }

  /** the held scan's presence now, 0…1 */
  heldLevel(now: number): number {
    // (never changed: heldAt −∞, dt +∞ — off and heldFrom 0, so 0)
    const dt = now - this.heldAt;
    if (this.held) return this.heldFrom + (1 - this.heldFrom) * ease(dt / (SCAN_HOLD_IN_MS * (1 - this.heldFrom) || 1));
    return this.heldFrom * (1 - ease(dt / (SCAN_HOLD_OUT_MS * this.heldFrom || 1)));
  }

  /** The frame's view; an ended pulse forgotten. */
  view(now: number): ScanView {
    if (this.wave && now - this.wave.at >= SCAN_WAVE_MS) this.wave = null;
    const held = this.heldLevel(now);
    const heldPhase = this.held ? (held < 1 ? "in" : "on") : held > 0 ? "out" : null;
    const wave = this.wave ? { k: clamp01((now - this.wave.at) / SCAN_WAVE_MS), mode: this.wave.mode } : null;
    return { mode: this.mode, wave, held, heldPhase, active: !!wave || held > 0 };
  }

  snapshot(now: number): ScanStateSnapshot {
    const v = this.view(now);
    return {
      mode: this.mode,
      held: this.held,
      heldPhase: v.heldPhase,
      wave: this.wave ? { mode: this.wave.mode, ageMs: Math.round(now - this.wave.at) } : null,
      active: v.active,
      pulses: this.pulses,
    };
  }
}

/** What a gesture of the key asks. */
export type ScanGestureEvent = "tap" | "double" | "wheelOpen" | "wheelRelease";

/**
 * The key's gestures, decoded from its downs and ups and the frame's clock (`tick`): a tap at once on release (a pulse never waits
 * for a possible second tap — the double then turns the held scan on), the wheel once held SCAN_HOLD_KEY_MS, its release on the
 * key's. Pure; the times are the events' (KeyboardEvent.timeStamp) and the frame's, one clock.
 */
export class ScanGesture {
  private downAt = -1;
  private wheel = false;
  private lastTapAt = Number.NEGATIVE_INFINITY;

  get isDown(): boolean {
    return this.downAt >= 0;
  }
  get wheelOpen(): boolean {
    return this.wheel;
  }

  down(t: number): ScanGestureEvent[] {
    if (this.downAt >= 0) return [];
    this.downAt = t;
    return [];
  }

  /** The frame's clock: the wheel opens once the key is held long enough. */
  tick(t: number): ScanGestureEvent[] {
    if (this.downAt >= 0 && !this.wheel && t - this.downAt >= SCAN_HOLD_KEY_MS) {
      this.wheel = true;
      return ["wheelOpen"];
    }
    return [];
  }

  up(t: number): ScanGestureEvent[] {
    if (this.downAt < 0) return [];
    const held = t - this.downAt;
    this.downAt = -1;
    if (this.wheel) {
      this.wheel = false;
      this.lastTapAt = Number.NEGATIVE_INFINITY; // (a wheel between two taps: they are no double)
      return ["wheelRelease"];
    }
    // (released within the hold's time — a slow frame that let the wheel's tick pass is still a tap)
    if (held >= SCAN_HOLD_KEY_MS) {
      this.lastTapAt = Number.NEGATIVE_INFINITY;
      return ["wheelOpen", "wheelRelease"];
    }
    if (t - this.lastTapAt < SCAN_DOUBLE_MS) {
      this.lastTapAt = Number.NEGATIVE_INFINITY;
      return ["double"];
    }
    this.lastTapAt = t;
    return ["tap"];
  }

  /** The key lost (the window blurred, a menu opened): nothing pending. */
  cancel(): ScanGestureEvent[] {
    const was = this.wheel;
    this.downAt = -1;
    this.wheel = false;
    return was ? ["wheelRelease"] : [];
  }
}

/**
 * The gestures' meaning (§2): a tap — the held scan on: off; else a pulse; a double — the held scan on (its first tap's pulse
 * already left); the wheel's sectors are the caller's. Returns what was done, for a toast.
 */
export function applyGesture(sc: Scanner, ev: "tap" | "double", now: number): "pulse" | "holdOn" | "holdOff" | null {
  if (ev === "tap") {
    if (sc.held) {
      sc.hold(now, false);
      sc.lastTap = "holdOff";
      return "holdOff";
    }
    sc.pulse(now);
    sc.lastTap = "pulse";
    return "pulse";
  }
  const first = sc.lastTap;
  sc.lastTap = null;
  if (first === "pulse" && !sc.held) {
    sc.hold(now, true);
    return "holdOn";
  }
  return null;
}

/** What a batch of gestures asks of the page: the wheel opened or its release, and what the taps did (main.ts's toasts). */
export interface ScanEffects {
  wheelOpen: boolean;
  wheelRelease: boolean;
  did: ("pulse" | "holdOn" | "holdOff")[];
}

/** The gestures done on the scanner — the taps applied, the wheel's opening and release handed to the page (its sectors are its
 *  own: a mode's wave, the held scan). The one path of ⇧@ (main.ts scanGestureDo) and of the explorer (tests/verify). */
export function stepGesture(sc: Scanner, evs: readonly ScanGestureEvent[], now: number): ScanEffects {
  const out: ScanEffects = { wheelOpen: false, wheelRelease: false, did: [] };
  for (const ev of evs) {
    if (ev === "wheelOpen") out.wheelOpen = true;
    else if (ev === "wheelRelease") out.wheelRelease = true;
    else {
      const did = applyGesture(sc, ev, now);
      if (did) out.did.push(did);
    }
  }
  return out;
}
