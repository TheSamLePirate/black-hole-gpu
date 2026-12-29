// A panel, its cable and a small game to command, for the tests: the real host (src/pupitre/host.ts), the real port reader on real streams,
// the board's own code (src/pupitre/board.ts, the twin of the program on the hardware) at the other end. Nothing of the page.
import { AT_REST, Board, type Fingers } from "../src/pupitre/board";
import { type DemoCraft, demoView } from "../src/pupitre/demo";
import { PupitreHost, TICK_MS } from "../src/pupitre/host";
import { CONTACTS, type Contact } from "../src/pupitre/link";
import type { SerialLike, SerialPortLike } from "../src/pupitre/web-serial";
import type { Do, PupitreMode, View } from "../src/pupitre/view";

/** Adafruit's board on a cable: pulled out, its program stopped, its lines spoilt. */
export class FakeBoard implements SerialPortLike {
  readable: ReadableStream<Uint8Array> | null = null;
  writable: WritableStream<Uint8Array> | null = null;
  fingers: Fingers = { ...AT_REST, left: false };
  board: Board;
  /** its program stopped: it neither hears nor speaks */
  frozen = false;
  /** the lines it received */
  heard: string[] = [];
  opened = 0;
  private out: ReadableStreamDefaultController<Uint8Array> | null = null;
  constructor(
    private now: () => number,
    readonly vendor = 0x239a,
  ) {
    this.board = this.boot();
  }
  private boot() {
    return new Board("0123456789abcdef", (l) => this.say(`${l}\n`), undefined, this.now());
  }
  say(text: string) {
    try {
      this.out?.enqueue(new TextEncoder().encode(text));
    } catch {
      // (the reader let go)
    }
  }
  getInfo() {
    return { usbVendorId: this.vendor, usbProductId: 0x8018 };
  }
  async open() {
    if (this.readable) throw new Error("The port is already open.");
    this.opened++;
    this.readable = new ReadableStream<Uint8Array>({ start: (c) => void (this.out = c) });
    this.writable = new WritableStream<Uint8Array>({
      write: (b) => {
        if (this.frozen) return;
        const t = new TextDecoder().decode(b);
        this.heard.push(...t.split("\n").filter(Boolean));
        this.board.receive(t, this.now());
      },
    });
    this.board.port(true, this.now());
  }
  async close() {
    this.readable = this.writable = this.out = null;
    this.board.port(false, this.now());
  }
  /** the cable pulled: the browser's stream breaks */
  pull() {
    this.out?.error(new Error("The device has been lost."));
    this.out = null;
    this.board = this.boot();
  }
  step() {
    if (!this.frozen) this.board.step(this.now(), this.fingers);
  }
}

export interface Asked {
  at: number;
  what: string;
  safe: boolean;
}

export class PanelWorld {
  t = 1000;
  craft: DemoCraft = "f35";
  mode: PupitreMode = "cruise";
  alarm = false;
  hidden = false;
  on = true;
  bright = 40;
  tilt = false;
  sound = false;
  /** the game refuses everything */
  refuses = false;
  /** the page itself held up: its timer does not run */
  stuck = false;
  asked: Asked[] = [];
  views = 0;
  timers = 0;
  /** what the game changed when it took an order */
  private taken = 0;
  board: FakeBoard;
  host: PupitreHost;
  private listeners: (() => void)[] = [];
  private tickNow: (() => void) | null = null;
  allowed: FakeBoard[] = [];
  chosen: FakeBoard | null = null;

  constructor() {
    this.board = new FakeBoard(() => this.t);
    this.chosen = this.board;
    const serial: SerialLike = {
      requestPort: async () => {
        if (!this.chosen) throw Object.assign(new Error("No port selected by the user."), { name: "NotFoundError" });
        if (!this.allowed.includes(this.chosen)) this.allowed.push(this.chosen);
        return this.chosen;
      },
      getPorts: async () => this.allowed,
      addEventListener: (type, f) => void (type === "connect" && this.listeners.push(f)),
    };
    this.host = new PupitreHost({
      view: (s) => this.view(s),
      ask: (d, _v) => {
        this.asked.push({ at: this.t, what: nameOf(d), safe: "menu" in d || nameOf(d) === "ack" });
        if (this.refuses) return null;
        if (nameOf(d) === "ack") this.alarm = false;
        this.taken++;
        return null;
      },
      config: () => ({ on: this.on, bright: this.bright, autoLight: true, tilt: this.tilt, sound: this.sound }),
      onBright: (x) => (this.bright = Math.min(Math.max(this.bright + x, 1), 255)),
      vessel: () => (this.craft === "photo-drone" ? "drone" : this.craft),
      clock: () => this.t,
      serial,
      hidden: () => this.hidden,
      every: (f) => {
        this.timers++;
        this.tickNow = f;
        return () => {
          this.timers--;
          this.tickNow = null;
        };
      },
    });
  }
  /** the figures: the demo's, still, but for what an order changes */
  view(s: number): View {
    this.views++;
    const v = demoView(this.craft, 3, this.mode);
    v.now = s;
    const k = this.taken;
    v.t.systems = {
      ...v.t.systems,
      gear: k % 2,
      flaps: k,
      autopilot: `a${k}`,
      hold: `h${k}`,
      sas: k % 2 === 0,
      throttle: (k % 90) / 100,
      rcs_mode: `r${k}`,
    };
    if (v.t.jet) v.t.jet = { ...v.t.jet, ap_alt_m: k, ap_heading_deg: k % 360, ap_speed_mps: k, stores: `s${k}` };
    if (v.t.airliner)
      v.t.airliner = {
        ...v.t.airliner,
        ap: `p${k}`,
        autothrust: k % 2 === 0,
        heading_deg: k % 360,
        heading_managed: k % 2 === 0,
        parking_brake: k % 2 === 0,
      };
    v.airBrake = k;
    v.lights = k % 2 === 0;
    v.mount = `m${k}`;
    v.law = `l${k}`;
    if (this.alarm) v.alarm = { level: "warning", fresh: true };
    return v;
  }
  /** the time run on, the board and the page each at its pace; what is under way on the streams let through */
  async run(ms: number, each?: () => void) {
    for (const end = this.t + ms; this.t < end; ) {
      this.t += 25;
      this.board.step();
      await flush();
      if (!this.stuck && this.t % TICK_MS === 0) this.tickNow?.();
      await flush();
      each?.();
    }
  }
  finger(c: Contact, down: boolean) {
    const f = this.board.fingers;
    const i = CONTACTS.indexOf(c);
    if (i < 2) f.buttons = down ? f.buttons | (1 << i) : f.buttons & ~(1 << i);
    else f.touch = down ? f.touch | (1 << (i - 2)) : f.touch & ~(1 << (i - 2));
  }
  async press(c: Contact, ms = 100) {
    this.finger(c, true);
    await this.run(ms);
    this.finger(c, false);
    await this.run(75);
  }
  async connected() {
    const why = await this.host.connect();
    if (why) throw new Error(why);
    await this.run(200);
    return this;
  }
  /** the cable back: the browser says so */
  plugged() {
    for (const f of this.listeners) f();
  }
  names() {
    return this.asked.map((a) => a.what);
  }
}

export const nameOf = (d: Do): string =>
  "key" in d ? (d.arg ? `${d.key}:${d.arg}` : d.key) : "tool" in d ? d.tool : "cockpit" in d ? d.cockpit : `menu:${d.menu}`;

export const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};

/** how many times a light flashed in the worst second of what was shown: counted on its own, from the definition (a flash: a rise and a fall
 *  of a tenth of the range at least), not as the guard does it */
export function worstFlashes(shown: readonly { at: number; ring: Uint8Array }[]): number {
  let worst = 0;
  const n = shown[0]?.ring.length ?? 0;
  for (let c = 0; c < n; c++) {
    let lo = 256;
    let hi = -1;
    let dir = 0;
    const turns: number[] = [];
    for (const { at, ring } of shown) {
      const x = ring[c]!;
      if (dir >= 0) {
        hi = Math.max(hi, x);
        if (hi - x >= 26) dir > 0 && turns.push(at), (dir = -1), (lo = x);
      }
      if (dir <= 0) {
        lo = Math.min(lo, x);
        if (x - lo >= 26) dir < 0 && turns.push(at), (dir = 1), (hi = x);
      }
    }
    for (let i = 0; i < turns.length; i++) {
      let k = i;
      while (k < turns.length && turns[k]! - turns[i]! < 1000) k++;
      worst = Math.max(worst, (k - i) / 2);
    }
  }
  return worst;
}
