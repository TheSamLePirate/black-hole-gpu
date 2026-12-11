// The Parrot Flypad as one of the game's controllers (Sam, 11 Dec 2026: « On va ajouter le Flypad comme manette, en général dans
// le jeu »). The Flypad is a Bluetooth LE pad the browser cannot read; Flypad Studio (Sam's macOS app,
// ~/Documents/DEV/physicIA/flypad-studio) reads it and shares it on the local network — a WebSocket, `ws://HOST:4747/ws`, one JSON
// `state` a frame (~16 Hz, the pad's own rate): its two sticks in [-1, 1] (y up +, its calibration applied), its nine buttons (L2, L1,
// R1, R2, 1, 2, A, B, Start), the presses and releases of the frame, its link, its battery.
//
// Here it is turned into a pad of the standard mapping (gamepad.ts reads it as it reads a browser's pad or a WebHID one): every
// craft, the menus' pad, the drone's layout read it unchanged.
//
//   left stick  → axes 0, 1 (standard: y down +)      right stick → axes 2, 3
//   A → A (0)    B → B (1)    1 → X (2)    2 → Y (3)    L1 → LB (4)    R1 → RB (5)    L2 → LT (6)    R2 → RT (7)    Start → Menu (9)
//
// It has no D-pad, no View, no stick presses, and its L2 / R2 are buttons (0 or 1): the drone's throttle is then its left stick's
// (controller/lens.ts: the trigger's throttle needs travel). A press shorter than the game's frame is held for FLYPAD_TAP_MS so the
// pad's edge detection (gamepad.ts, dronepad.ts) never misses it (the server's `down` lists every press of its frame).
//
// The link is off unless the player turns it on (settings.flypad: a socket tried on every page would fail and retry for everyone);
// its address is kept in the browser (`kerr.flypad.url`, default ws://localhost:4747/ws), set by `__bh.flypad.connect(url)` — as a
// radio's profile is.

/** One state of Flypad Studio's protocol (protocol 1: its README). */
export interface FlypadState {
  connected: boolean;
  left: { x: number; y: number };
  right: { x: number; y: number };
  buttons: Record<string, boolean>;
  down?: string[];
  up?: string[];
  battery?: number | null;
  seq?: number;
}

/** The Flypad's buttons on the standard mapping's. */
export const FLYPAD_TO_STANDARD: Readonly<Record<string, number>> = {
  A: 0,
  B: 1,
  "1": 2,
  "2": 3,
  L1: 4,
  R1: 5,
  L2: 6,
  R2: 7,
  Start: 9,
};

export const FLYPAD_DEFAULT_URL = "ws://localhost:4747/ws";
/** a press held at least this long for the game's frame to see it [ms] */
export const FLYPAD_TAP_MS = 60;
/** no state for this long: the pad taken as gone [ms] (the server sends ~16 a second) */
export const FLYPAD_STALE_MS = 1500;
export const FLYPAD_ID = "Parrot Flypad (Flypad Studio)";

const clamp1 = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);

/** A state's sticks and buttons on the standard mapping (17 buttons, 4 axes; the y axes turned: standard is down +). `tapped`: the
 *  buttons pressed within FLYPAD_TAP_MS, read as held. Pure. */
export function flypadToStandard(
  s: FlypadState,
  tapped: ReadonlySet<string> = new Set(),
): { axes: number[]; buttons: { pressed: boolean; value: number }[] } {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  for (const [name, i] of Object.entries(FLYPAD_TO_STANDARD)) {
    const on = !!s.buttons?.[name] || tapped.has(name);
    buttons[i] = { pressed: on, value: on ? 1 : 0 };
  }
  const y = (v: unknown) => {
    const c = clamp1(v);
    return c === 0 ? 0 : -c;
  };
  return { axes: [clamp1(s.left?.x), y(s.left?.y), clamp1(s.right?.x), y(s.right?.y)], buttons };
}

/** A gamepad-shaped object fed by Flypad Studio (gamepad.ts lists it with the browser's pads). */
export class FlypadPad {
  readonly id = FLYPAD_ID;
  readonly mapping = "standard";
  readonly index = 1001;
  axes = [0, 0, 0, 0];
  buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  connected = false;
  timestamp = 0;
}

type Sock = {
  readyState: number;
  onopen: ((e: unknown) => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: ((e: unknown) => void) | null;
  onerror: ((e: unknown) => void) | null;
  close(): void;
};

export type FlypadStatus = "off" | "connecting" | "server" | "connected";

/** The link to Flypad Studio: its socket (reconnected with a backoff, 0.25 s to 4 s), the pad it feeds, its state said. */
export class FlypadLink {
  readonly pad = new FlypadPad();
  url = FLYPAD_DEFAULT_URL;
  /** the server's link to the pad (« connected », « scanning »…), its battery [%], its last state's time [ms] */
  link: string | null = null;
  battery: number | null = null;
  lastAt = 0;
  states = 0;
  private ws: Sock | null = null;
  private on = false;
  private backoff = 250;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private last: FlypadState | null = null;
  private tapAt = new Map<string, number>();

  constructor(
    private makeSocket: (url: string) => Sock = (u) => new WebSocket(u) as unknown as Sock,
    private now: () => number = () => (typeof performance !== "undefined" ? performance.now() : Date.now()),
  ) {}

  /** Linked to `url` (the same one kept if already), or let go (null). */
  set(url: string | null) {
    if (url === null) return this.stop();
    if (this.on && url === this.url) return;
    this.stop();
    this.url = url;
    this.on = true;
    this.open();
  }

  stop() {
    this.on = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onclose = ws.onmessage = ws.onerror = ws.onopen = null;
      try {
        ws.close();
      } catch {}
    }
    this.link = null;
    this.last = null;
    this.pad.connected = false;
  }

  get status(): FlypadStatus {
    if (!this.on) return "off";
    if (this.ws?.readyState !== 1) return "connecting";
    return this.live() ? "connected" : "server";
  }

  /** The pad, live (the server open, the pad on it, a state within FLYPAD_STALE_MS), refreshed for this frame; else null. */
  read(): FlypadPad | null {
    if (!this.live()) {
      this.pad.connected = false;
      return null;
    }
    const t = this.now();
    const tapped = new Set<string>();
    for (const [n, at] of this.tapAt) if (t - at < FLYPAD_TAP_MS) tapped.add(n);
    const m = flypadToStandard(this.last!, tapped);
    this.pad.axes = m.axes;
    this.pad.buttons = m.buttons;
    this.pad.connected = true;
    return this.pad;
  }

  private live(): boolean {
    return (
      this.on &&
      this.ws?.readyState === 1 &&
      this.link === "connected" &&
      !!this.last?.connected &&
      this.now() - this.lastAt < FLYPAD_STALE_MS
    );
  }

  private open() {
    if (!this.on) return;
    let ws: Sock;
    try {
      ws = this.makeSocket(this.url);
    } catch {
      return this.retry();
    }
    this.ws = ws;
    ws.onopen = () => {
      this.backoff = 250;
    };
    ws.onmessage = (e) => {
      if (typeof e.data === "string") this.message(e.data);
    };
    ws.onclose = () => {
      this.ws = null;
      this.link = null;
      this.pad.connected = false;
      this.retry();
    };
    ws.onerror = () => {};
  }

  private retry() {
    if (!this.on || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.open();
    }, this.backoff);
    this.backoff = Math.min(this.backoff * 2, 4000);
  }

  /** One message of the protocol (exported for the tests through the socket). */
  private message(text: string) {
    let m: { type?: string; status?: string; level?: number } & Partial<FlypadState>;
    try {
      m = JSON.parse(text);
    } catch {
      return;
    }
    if (m.type === "link") this.link = typeof m.status === "string" ? m.status : null;
    else if (m.type === "battery") this.battery = typeof m.level === "number" ? m.level : null;
    else if (m.type === "state") {
      const s = m as FlypadState;
      this.last = s;
      this.lastAt = this.now();
      this.states++;
      // (a state while the link was not said yet: the pad is there if the state says so)
      if (s.connected && this.link === null) this.link = "connected";
      if (typeof s.battery === "number") this.battery = s.battery;
      for (const n of s.down ?? []) this.tapAt.set(n, this.lastAt);
    }
  }
}

/** The page's one link (gamepad.ts lists its pad; main.ts sets it from settings.flypad). */
export const flypadLink = new FlypadLink();

/** The address kept in the browser (`kerr.flypad.url`), else the default. */
export function flypadUrl(): string {
  try {
    const u = localStorage.getItem("kerr.flypad.url");
    if (u && /^wss?:\/\//.test(u)) return u;
  } catch {}
  return FLYPAD_DEFAULT_URL;
}

/** An address kept (a ws:// or wss:// URL; null: back to the default). False when it is not one. */
export function setFlypadUrl(url: string | null): boolean {
  if (url !== null && !/^wss?:\/\/[^\s/]+/.test(url)) return false;
  try {
    if (url === null) localStorage.removeItem("kerr.flypad.url");
    else localStorage.setItem("kerr.flypad.url", url);
  } catch {}
  return true;
}

/** (`__bh.flypad`) What the game knows of the Flypad and its link, its address, turned on and off as the setting does. */
export function flypadApi(h: { on: () => boolean; set: (on: boolean) => void }) {
  return {
    state: () => {
      const p = flypadLink.read();
      return {
        on: h.on(),
        status: flypadLink.status,
        url: flypadUrl(),
        link: flypadLink.link,
        battery: flypadLink.battery,
        states: flypadLink.states,
        axes: p ? [...p.axes] : null,
        pressed: p ? p.buttons.flatMap((b, i) => (b.pressed ? [i] : [])) : [],
      };
    },
    /** linked (settings.flypad on), at `url` when given (kept in the browser); false: not a ws:// or wss:// address */
    connect: (url?: string) => {
      if (url !== undefined && !setFlypadUrl(url)) return false;
      h.set(true);
      // (the address changed while on: linked anew at once)
      flypadLink.set(flypadUrl());
      return true;
    },
    disconnect: () => {
      h.set(false);
      flypadLink.set(null);
      return true;
    },
  };
}
