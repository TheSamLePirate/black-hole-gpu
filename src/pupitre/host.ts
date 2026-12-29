// The panel in the page (docs/PLAN-PUPITRE-CPX.md): the real board on its port, the board drawn in the settings, one mind for the two
// (pupitre.ts). Nothing runs while neither is there: no timer, no figure read, nothing in the frame. Hidden, the page says good-bye — a
// timer slowed by the browser would look like a dead game — and greets again when it is back.
import { AT_REST, Board, type Fingers } from "./board";
import { type DemoCraft, demoView } from "./demo";
import { C, Paint } from "./draw";
import { BoardLink, type Contact, CONTACTS, type PanelPort } from "./link";
import { type PanelConfig, Pupitre, type PupitreDeps, type PupitreState } from "./pupitre";
import type { Stick } from "./stick";
import { ADAFRUIT, IN_USE, openPort, pageSerial, type SerialLike, type SerialPortLike, taken } from "./web-serial";

export const TICK_MS = 50;

export type PanelPhase =
  | "off" // no board connected
  | "opening"
  | "greeting"
  | "live"
  | "silent" // it was there, it says nothing
  | "foreign"; // something else answers, or nothing ever did

export interface PanelStatus {
  /** this browser has serial ports (Chrome, Edge on a computer) */
  supported: boolean;
  phase: PanelPhase;
  board: { version: string; id: string } | null;
  error: string | null;
  state: PupitreState | null;
  /** its contacts and its readings now, for who tries it */
  reads: { buttons: number; touch: number; left: boolean; ax: number; ay: number; az: number; light: number } | null;
  lines: { heard: number; false: number; sent: number; dropped: number };
  /** what one of its twenty beats a second takes of the page [ms], smoothed */
  costMs: number;
}

/** The board in the settings: the very code of the real one, its fingers the mouse's. */
export class VirtualBoard {
  readonly fingers: Fingers = { ...AT_REST, left: false };
  readonly board: Board;
  readonly link: BoardLink;
  private queue = "";
  constructor(now: number) {
    this.board = new Board("virtual", (l) => (this.queue += `${l}\n`), undefined, now);
    const port: PanelPort = {
      label: "virtual",
      send: (text) => (this.board.receive(text, this.now), true),
      close: () => this.board.port(false, this.now),
    };
    this.now = now;
    this.link = new BoardLink(port, now);
    this.board.port(true, now);
  }
  private now: number;
  /** lifted before the board had seen them down: a click is shorter than one of its beats */
  private lifting = new Set<Contact>();
  private unseen = new Set<Contact>();
  finger(c: Contact, down: boolean) {
    if (!down && this.unseen.has(c)) return void this.lifting.add(c);
    if (down) this.unseen.add(c);
    this.lifting.delete(c);
    this.put(c, down);
  }
  private put(c: Contact, down: boolean) {
    const f = this.fingers;
    const i = CONTACTS.indexOf(c);
    const set = (bits: number, b: number) => (down ? bits | b : bits & ~b);
    if (i < 2) f.buttons = set(f.buttons, 1 << i);
    else f.touch = set(f.touch, 1 << (i - 2));
  }
  step(now: number) {
    this.now = now;
    this.board.step(now, this.fingers);
    this.unseen.clear();
    for (const c of this.lifting) this.put(c, false);
    this.lifting.clear();
    // (what it sent is heard, and may be answered at once)
    for (let i = 0; this.queue && i < 4; i++) {
      const q = this.queue;
      this.queue = "";
      this.link.receive(new TextEncoder().encode(q), now);
    }
  }
}

export interface HostDeps extends PupitreDeps {
  /** the craft flown at this instant */
  vessel(): string;
  /** the player's settings: on (a known board taken up again by itself), its light */
  config(): PanelConfig & { on: boolean };
  onBright(d: number): void;
  clock?: () => number;
  serial?: SerialLike | null;
  /** the page hidden */
  hidden?: () => boolean;
  every?: (f: () => void, ms: number) => () => void;
}

export class PupitreHost {
  private readonly mind: Pupitre;
  private demo: Pupitre | null = null;
  private real: { link: BoardLink; port: PanelPort } | null = null;
  private virtual: VirtualBoard | null = null;
  private stop: (() => void) | null = null;
  private opening = false;
  private error: string | null = null;
  private away = false;
  private testUntil = 0;
  private cost = 0;
  /** the port the player let go of himself: not taken up again until he asks */
  private letGo = false;
  /** told at each change of what the settings show */
  onChange: (() => void) | null = null;
  private lastPhase: PanelPhase = "off";
  readonly serial: SerialLike | null;

  constructor(private d: HostDeps) {
    this.mind = new Pupitre(d);
    this.mind.onBright = (x) => d.onBright(x);
    this.serial = d.serial === undefined ? pageSerial() : d.serial;
    this.serial?.addEventListener?.("connect", () => void this.resume());
  }
  private now() {
    return this.d.clock?.() ?? performance.now();
  }

  /** The player's click: the browser asks him which port. */
  async connect(): Promise<string | null> {
    if (!this.serial) return "This browser has no serial ports: Chrome or Edge on a computer";
    if (this.real || this.opening) return "The panel is connected already";
    let port: SerialPortLike;
    try {
      port = await this.serial.requestPort({ filters: [{ usbVendorId: ADAFRUIT }] });
    } catch (e) {
      return (e as Error)?.name === "NotFoundError" ? "No port chosen" : e instanceof Error ? e.message : String(e);
    }
    this.letGo = false;
    return this.take(port);
  }

  /** A board already allowed, taken up again: the setting on, and none there. */
  async resume(): Promise<void> {
    if (!this.serial || this.real || this.opening || this.letGo || !this.d.config().on) return;
    const ports = await this.serial.getPorts().catch(() => []);
    const p = ports.find((x) => x.getInfo?.().usbVendorId === ADAFRUIT && !taken(x));
    if (p) await this.take(p);
  }

  private async take(port: SerialPortLike): Promise<string | null> {
    if (this.real || this.opening) return "The panel is connected already";
    if (taken(port)) return (this.error = IN_USE);
    this.opening = true;
    this.error = null;
    try {
      let mine: BoardLink | null = null;
      const early: Uint8Array[] = [];
      let dead = false;
      const p = await openPort(
        port,
        (b) => (mine ? mine.receive(b, this.now()) : early.push(b)),
        (why) => {
          dead = true;
          this.error = why;
          if (mine) this.drop(mine);
        },
      );
      if (dead) return this.error ?? "The port closed";
      mine = new BoardLink(p, this.now());
      for (const b of early) mine.receive(b, this.now());
      this.real = { link: mine, port: p };
      this.mind.links.add(mine);
      this.demo?.links.add(mine);
      this.run();
      return null;
    } catch (e) {
      return (this.error = e instanceof Error ? e.message : String(e));
    } finally {
      this.opening = false;
      this.changed();
    }
  }

  private drop(l: BoardLink) {
    l.letGo();
    this.mind.letGo();
    this.mind.links.delete(l);
    this.demo?.links.delete(l);
    if (this.real?.link === l) this.real = null;
    this.rest();
    this.changed();
  }

  async disconnect(): Promise<void> {
    this.letGo = true;
    const r = this.real;
    if (!r) return;
    r.link.bye();
    this.drop(r.link);
    await r.port.close();
  }

  /** the settings show the board: the game under them is what it shows */
  get drawn() {
    return this.virtual !== null;
  }
  /** The board of the settings, on or off. */
  openVirtual(): VirtualBoard {
    if (!this.virtual) {
      this.virtual = new VirtualBoard(this.now());
      this.mind.links.add(this.virtual.link);
      this.run();
    }
    return this.virtual;
  }
  closeVirtual() {
    const V = this.virtual;
    if (!V) return;
    V.link.letGo();
    this.mind.links.delete(V.link);
    this.virtual = null;
    this.show(null);
    this.rest();
  }

  /** A craft's pages looked at with invented figures, nothing asked of the game; null: the game's own again. */
  show(craft: DemoCraft | null) {
    const from = this.demo ?? this.mind;
    this.demo = craft ? new Pupitre({ view: (s) => demoView(craft, s), ask: () => null, pretend: true }) : null;
    const to = this.demo ?? this.mind;
    for (const l of from.links) l.disarm();
    if (to !== from) for (const l of from.links) to.links.add(l);
  }

  /** The lights one after the other, then all: five seconds. */
  test() {
    if (!this.real && !this.virtual) return false;
    this.testUntil = this.now() + 5000;
    return true;
  }

  /** The page the panel is on (its id), or the game's choice again (null). */
  page(id: string | null) {
    return this.mind.show(id, this.now());
  }

  /** The pilot took the controls back: whatever a finger holds on the board counts no more. */
  pilotTakes() {
    this.mind.letGo();
  }

  /** the board tilted, for the flight's frame: none while a craft is only looked at */
  stick(): Stick | null {
    return this.stop && !this.demo ? this.mind.stick(this.now(), this.d.vessel()) : null;
  }

  private run() {
    if (this.stop) return;
    const every =
      this.d.every ??
      ((f, ms) => {
        const id = setInterval(f, ms);
        return () => clearInterval(id);
      });
    this.stop = every(() => this.tick(), TICK_MS);
  }
  private rest() {
    if (this.real || this.virtual) return;
    this.stop?.();
    this.stop = null;
  }

  tick() {
    const now = this.now();
    if (this.d.hidden?.() && !this.virtual) {
      if (!this.away) this.real?.link.bye();
      this.mind.letGo();
      this.away = true;
      return;
    }
    this.away = false;
    this.virtual?.step(now);
    const m = this.demo ?? this.mind;
    const { on: _, ...config } = this.d.config();
    m.config = config;
    m.override = now < this.testUntil ? testRing(1 - (this.testUntil - now) / 5000) : null;
    const t0 = performance.now();
    m.tick(now);
    this.cost += (performance.now() - t0 - this.cost) * 0.05;
    if (this.phase() !== this.lastPhase) {
      this.lastPhase = this.phase();
      this.changed();
    }
  }
  private changed() {
    this.onChange?.();
  }

  private phase(): PanelPhase {
    return this.opening ? "opening" : (this.real?.link.phase ?? "off");
  }

  status(): PanelStatus {
    const l = this.real?.link ?? null;
    const r = l?.state ?? null;
    return {
      supported: this.serial !== null,
      phase: this.phase(),
      board: l?.board ? { version: l.board.version, id: l.board.id } : null,
      error: this.error,
      state: this.real || this.virtual ? (this.demo ?? this.mind).state() : null,
      reads: r && { buttons: r.buttons, touch: r.touch, left: r.left, ax: r.ax, ay: r.ay, az: r.az, light: r.light },
      lines: { heard: l?.stats.lines ?? 0, false: l?.reader.bad ?? 0, sent: l?.stats.frames ?? 0, dropped: l?.stats.dropped ?? 0 },
      costMs: this.cost,
    };
  }
  pages() {
    return (this.demo ?? this.mind).pages();
  }
  /** what each contact does now */
  legend() {
    return (this.demo ?? this.mind).legend();
  }
}

/** The lights' test, `k` 0…1 of its time: one after the other in white, then red, green, blue together. */
export function testRing(k: number) {
  const p = new Paint();
  if (k < 0.6) p.mix(Math.min(9, Math.floor((k / 0.6) * 10)), C.white);
  else p.all([C.red, C.green, C.blue][Math.min(2, Math.floor((k - 0.6) / 0.134))]!, 0.7);
  return p.ring;
}
