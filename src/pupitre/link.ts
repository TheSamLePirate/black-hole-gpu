// One board on one port, as the game holds it (docs/PLAN-PUPITRE-CPX.md §5): greeted when it says who it is, its state read, the colours
// sent to it — only when they change, twenty times a second at most, a word twice a second so it knows the game is there. The board mute,
// unplugged, restarted: everything it held is let go at once, and what was under a finger then does nothing until the finger is lifted.
// Pure: the port and the time come in (web-serial.ts, the board of the settings, a test's).
import {
  type BoardState,
  BOARD_NAME,
  config,
  frame,
  type FromBoard,
  greet,
  leave,
  LineReader,
  PROTOCOL,
  type Ring,
  SILENCE_MS,
  tone,
} from "./protocol";

/** A cable: the bytes go out as text, and are dropped rather than queued when it does not follow. */
export interface PanelPort {
  label: string;
  /** false: not sent, the port busy or gone */
  send(text: string): boolean;
  close(): void | Promise<void>;
}

/** nothing heard yet · it answers · it was heard, it is mute · what is there is not our board */
export type LinkPhase = "greeting" | "live" | "silent" | "foreign";

export const CONTACTS = ["A", "B", "A1", "A2", "A3", "A4", "A5", "A6", "A7"] as const;
export type Contact = (typeof CONTACTS)[number];
/** a finger put down; A and B lifted before LONG_MS (`tap`) or still there after it (`long`, once) */
export interface Gesture {
  contact: Contact;
  how: "down" | "tap" | "long";
}

export const LONG_MS = 600;
const FRAME_MS = 45;
const BEAT_MS = 500;
/** a board of ours says who it is within a second */
const FOREIGN_MS = 3000;

export interface LinkConfig {
  bright: number;
  autoLight: boolean;
  tilt: boolean;
}

export class BoardLink {
  phase: LinkPhase = "greeting";
  /** what the board said it is; null: nothing yet */
  board: { name: string; version: string; id: string } | null = null;
  state: BoardState | null = null;
  /** the touch pads' raw readings, when asked */
  raw: number[] | null = null;
  stats = { lines: 0, frames: 0, dropped: 0 };
  readonly reader = new LineReader();
  private heardAt: number;
  private openedAt: number;
  private sentAt = 0;
  private last = "";
  private lastConfig = "";
  private greeted = false;
  /** it spoke up: answered at the next drawing, never by a page that draws nothing — hidden, held up —, whose board would stay dark */
  private toGreet = false;
  /** contacts down when the board came: they count once lifted */
  private stale = 0;
  private down = 0;
  private since = new Map<Contact, number>();
  private told = new Set<Contact>();
  private gestures: Gesture[] = [];

  constructor(
    readonly port: PanelPort,
    now: number,
  ) {
    this.openedAt = this.heardAt = now;
  }

  receive(chunk: Uint8Array, now: number) {
    for (const m of this.reader.feed(chunk)) this.hear(m, now);
  }

  private hear(m: FromBoard, now: number) {
    if (m.type === "hello") {
      if (m.name !== BOARD_NAME || m.protocol !== PROTOCOL) {
        this.board = { name: m.name, version: m.version, id: m.id };
        this.letGo();
        this.phase = "foreign";
        return;
      }
      // (it speaks up: it starts, or it had lost the game — either way nothing of before holds)
      this.board = { name: m.name, version: m.version, id: m.id };
      this.letGo();
      this.greeted = this.toGreet = true;
      this.last = this.lastConfig = "";
      this.heardAt = now;
      return;
    }
    if (!this.greeted) return;
    this.heardAt = now;
    this.stats.lines++;
    if (m.type === "raw") {
      this.raw = m.pads;
      return;
    }
    const s = m.state;
    const bits = s.buttons | (s.touch << 2);
    if (this.phase !== "live") {
      this.phase = "live";
      this.stale = bits;
      // (back from a silence, or just greeted: what it shows is told anew)
      this.last = this.lastConfig = "";
    }
    // (the switch moved with a finger down — « I watch », then back —: a new hand is needed, the throttle's as the stick's)
    if (this.state && this.state.left !== s.left) this.disarm();
    this.state = s;
    this.stale &= bits;
    this.fingers(bits & ~this.stale, now);
  }

  private fingers(bits: number, now: number) {
    CONTACTS.forEach((c, i) => {
      const is = (bits >> i) & 1;
      const was = (this.down >> i) & 1;
      if (is && !was) {
        this.since.set(c, now);
        this.gestures.push({ contact: c, how: "down" });
      } else if (!is && was) {
        if (!this.told.delete(c)) this.gestures.push({ contact: c, how: "tap" });
        this.since.delete(c);
      }
    });
    this.down = bits;
    // (nobody taps so fast: a board gone mad is not obeyed for ever)
    if (this.gestures.length > 32) this.gestures.length = 32;
  }

  /** Everything it held, let go: no tap comes of it. */
  letGo() {
    this.stale |= this.down;
    this.down = 0;
    this.since.clear();
    this.told.clear();
    this.gestures.length = 0;
    this.state = null;
    if (this.phase === "live") this.phase = "silent";
  }

  /** What is held now stops counting until it is lifted (the pilot took everything back, another craft flown, the switch moved). */
  disarm() {
    this.stale |= this.down;
    this.down = 0;
    this.since.clear();
    this.told.clear();
    this.gestures.length = 0;
  }

  held(c: Contact): boolean {
    return ((this.down >> CONTACTS.indexOf(c)) & 1) === 1;
  }

  /** The gestures since the last call. */
  take(now: number): Gesture[] {
    this.listen(now);
    for (const [c, t] of this.since)
      if (now - t >= LONG_MS && !this.told.has(c)) {
        this.told.add(c);
        this.gestures.push({ contact: c, how: "long" });
      }
    return this.gestures.splice(0);
  }

  private listen(now: number) {
    if (this.phase === "live" && now - this.heardAt > SILENCE_MS) this.letGo();
    if (this.phase === "greeting" && now - this.openedAt > FOREIGN_MS) this.phase = "foreign";
  }

  /** The colours, the settings: sent when they changed, or as a sign of life. */
  show(ring: Ring, c: LinkConfig, now: number) {
    this.listen(now);
    if (this.toGreet && this.port.send(`${greet()}\n`)) this.toGreet = false;
    if (this.phase !== "live") return;
    if (now - this.sentAt < FRAME_MS) return;
    const f = frame(ring);
    const g = config(c.bright, c.autoLight, c.tilt);
    const text = `${g === this.lastConfig ? "" : `${g}\n`}${f === this.last && now - this.sentAt < BEAT_MS ? "" : `${f}\n`}`;
    if (!text) return;
    this.sentAt = now;
    if (!this.port.send(text)) {
      this.stats.dropped++;
      return;
    }
    this.last = f;
    this.lastConfig = g;
    this.stats.frames++;
  }

  sound(hz: number, ms: number) {
    if (this.phase === "live") this.port.send(`${tone(hz, ms)}\n`);
  }

  /** The game leaves: the board goes back to its own lights at once. */
  bye() {
    if (this.greeted) this.port.send(`${leave()}\n`);
    this.letGo();
    this.greeted = this.toGreet = false;
    this.phase = "greeting";
    this.last = this.lastConfig = "";
  }
}
