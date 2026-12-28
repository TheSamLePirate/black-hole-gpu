// The board itself, in the game: the twin of devices/circuit-playground/pupitre/panel.h, line for line and pixel for pixel
// (tests/pupitre-board.test.ts runs both). It is the panel shown and clicked in the settings, and the false board of the tests: a player
// without the hardware has the same thing. Integers only, as the board counts. Pure: the time and the fingers come in.
import { bodyOf, BOARD_NAME, BOARD_VERSION, LEDS, LINE_MAX, lineOf, PROTOCOL, SILENCE_MS } from "./protocol";

export const LOST_MS = 3000;
const HELLO_MS = 1000;
const BEAT_MS = 500;
const TILT_MS = 50;
export const FADE_MS = 60;
const ACK_MS = 160;
const ACK_GAP_MS = 350;
const SETTLE_MS = 20;
const LIGHT_CAP = 2300;

/** where each light lies, the USB socket up: right and up, 127 the ring's radius (0 beside the socket on the left, then round by the left) */
export const LED_X = [-63, -110, -127, -110, -63, 63, 110, 127, 110, 63] as const;
export const LED_Y = [110, 63, 0, -63, -110, -110, -63, 0, 63, 110] as const;
/** the light beside each contact: A, B, then A1 to A7 */
export const BESIDE = [2, 7, 6, 7, 8, 1, 2, 3, 4] as const;
const CONTACTS = 9;
const HUE = [
  ...[
    [150, 60, 255],
    [40, 110, 255],
    [0, 200, 220],
    [40, 220, 90],
  ],
  ...[
    [255, 150, 20],
    [255, 190, 110],
    [255, 80, 140],
    [220, 220, 255],
  ],
] as const;
const SCENES = 4;

export interface Fingers {
  buttons: number;
  touch: number;
  left: boolean;
  ax: number;
  ay: number;
  az: number;
  light: number;
}
export const AT_REST: Fingers = { buttons: 0, touch: 0, left: true, ax: 0, ay: 0, az: 100, light: 128 };
export type BoardLinkState = "idle" | "live" | "lost";

const div = (a: number, b: number) => Math.trunc(a / b);
const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);
function triangle(t: number, period: number): number {
  const x = Math.floor(((t % period) * 510) / period);
  return x <= 255 ? x : 510 - x;
}
/** the numbers after a type: exactly n, each within its bounds */
function numbers(rest: string, n: number, max: number): number[] | null {
  const f = rest.split(" ");
  if (f.length !== n + 1 || f[0] !== "") return null;
  const v = f.slice(1).map((x) => (/^\d{1,5}$/.test(x) ? Number(x) : Number.NaN));
  return v.every((x) => x <= max) ? v : null;
}

export class Board {
  link: BoardLinkState = "idle";
  bright = 40;
  autoLight = true;
  tilt = false;
  bad = 0;
  scene = 0;
  hue = 0;
  raw = [0, 0, 0, 0, 0, 0, 0];
  private open = false;
  private line = "";
  private over = false;
  private heard = 0;
  private lostAt = 0;
  private lastHello: number;
  private sentAt = 0;
  private frameAt = 0;
  private lightAt = 0;
  private light16 = 128 * 16;
  private from = new Uint8Array(LEDS * 3);
  private to = new Uint8Array(LEDS * 3);
  private held = 0;
  private left = false;
  private now: Fingers = { ...AT_REST, left: false, az: 0, light: 0 };
  private settledAt: number[];
  private ackAt: number[];

  /** `send`: a line to the game; `sound`: a short one asked (0: silence) */
  constructor(
    private id: string,
    private send: (line: string) => void,
    private sound: (hz: number, ms: number) => void = () => {},
    now = 0,
  ) {
    this.lastHello = now - HELLO_MS;
    this.settledAt = new Array<number>(CONTACTS).fill(now - SETTLE_MS);
    this.ackAt = new Array<number>(CONTACTS).fill(now - ACK_GAP_MS);
  }

  port(open: boolean, now: number) {
    if (open === this.open) return;
    this.open = open;
    this.line = "";
    this.over = false;
    this.lastHello = now - HELLO_MS;
    if (!open) this.leave();
  }

  receive(text: string, now: number) {
    for (const c of text) {
      if (c === "\r") continue;
      if (c !== "\n") {
        if (this.line.length < LINE_MAX) this.line += c;
        else this.over = true;
        continue;
      }
      const { line, over } = this;
      this.line = "";
      this.over = false;
      if (over || (line && !this.read(line, now))) this.bad = (this.bad + 1) & 255;
    }
  }

  step(now: number, f: Fingers) {
    if (this.link === "live" && now - this.heard > SILENCE_MS) {
      this.leave();
      this.link = "lost";
      this.lostAt = now;
    }
    if (this.link === "lost" && now - this.lostAt > LOST_MS) this.link = "idle";

    const want = (f.buttons & 3) | ((f.touch & 127) << 2);
    let pressed = 0;
    let changed = false;
    for (let i = 0; i < CONTACTS; i++) {
      const bit = 1 << i;
      if ((want & bit) === (this.held & bit) || now - this.settledAt[i]! < SETTLE_MS) continue;
      this.held ^= bit;
      this.settledAt[i] = now;
      changed = true;
      if (this.held & bit) pressed |= bit;
    }
    if (f.left !== this.left) {
      this.left = f.left;
      changed = true;
    }
    this.now = { ...f };
    if (this.link === "live") {
      for (let i = 0; i < CONTACTS; i++) if (pressed & (1 << i) && now - this.ackAt[i]! >= ACK_GAP_MS) this.ackAt[i] = now;
    } else {
      if (pressed & 1) this.hue = (this.hue + 1) % HUE.length;
      if (pressed & 2) this.scene = (this.scene + 1) % SCENES;
    }

    if (now - this.lightAt >= 50) {
      this.lightAt = now;
      const d = f.light * 16 - this.light16;
      this.light16 += div(d, 16) + Math.sign(d);
    }

    if (!this.open) return;
    if (this.link === "live") {
      const since = now - this.sentAt;
      if (changed || since >= BEAT_MS || (this.tilt && since >= TILT_MS)) this.state(now);
    } else if (now - this.lastHello >= HELLO_MS) {
      this.lastHello = now;
      this.send(lineOf(`H ${PROTOCOL} ${BOARD_NAME} ${BOARD_VERSION} ${this.id}`));
    }
  }

  /** What the eye sees, before the brightness. */
  look(now: number, out = new Uint8Array(LEDS * 3)): Uint8Array {
    const put = (i: number, c: readonly number[], l: number) => {
      for (let k = 0; k < 3; k++) out[i * 3 + k] = div(c[k]! * l, 255);
    };
    if (this.link === "live") {
      const k = Math.min(now - this.frameAt, FADE_MS);
      for (let i = 0; i < out.length; i++) out[i] = this.from[i]! + div((this.to[i]! - this.from[i]!) * k, FADE_MS);
      for (let i = 0; i < CONTACTS; i++) {
        const w = ACK_MS - (now - this.ackAt[i]!);
        if (w <= 0) continue;
        const at = BESIDE[i]! * 3;
        for (let c = at; c < at + 3; c++) out[c] = out[c]! + div((255 - out[c]!) * w, ACK_MS);
      }
      return out;
    }
    if (this.link === "lost") {
      const l = triangle(now - this.lostAt, 1000);
      for (let i = 0; i < LEDS; i++) put(i, [255, 120, 0], i % 5 === 2 ? l : div(l, 6));
      return out;
    }
    const h = HUE[this.hue]!;
    const at = Math.floor((now % 5000) / 5);
    const breath = 24 + div(triangle(now, 6000) * 200, 255);
    const { ax, ay } = this.now;
    const flat = Math.abs(ax) < 4 && Math.abs(ay) < 4;
    for (let i = 0; i < LEDS; i++) {
      if (this.scene === 0) {
        const d = (at + i * 100) % 1000;
        put(i, h, d < 500 ? 18 + div(237 * (500 - d), 500) : 18);
      } else if (this.scene === 1) put(i, h, breath);
      else if (this.scene === 2) {
        const l = div(LED_X[i]! * ax + LED_Y[i]! * ay, 127);
        if (flat) put(i, [0, 220, 90], 160);
        else put(i, h, clamp(l * 12, 0, 255));
      } else put(i, h, 230);
    }
    return out;
  }

  /** What the lights are given. */
  pixels(now: number): Uint8Array {
    const out = this.look(now);
    let k = this.bright;
    if (this.autoLight) k = div(k * (64 + div(div(this.light16, 16) * 191, 255)), 255);
    if (k < 1 && this.bright > 0) k = 1;
    let sum = 0;
    for (let i = 0; i < out.length; i++) {
      const v = out[i]!;
      let p = div(div(v * v, 255) * k, 255);
      if (p === 0 && v >= 24 && k > 0) p = 1;
      out[i] = p;
      sum += p;
    }
    if (sum > LIGHT_CAP) for (let i = 0; i < out.length; i++) out[i] = div(out[i]! * LIGHT_CAP, sum);
    return out;
  }

  private leave() {
    this.link = "idle";
    this.from.fill(0);
    this.to.fill(0);
    this.tilt = false;
    this.sound(0, 0);
  }

  private state(now: number) {
    this.sentAt = now;
    const { ax, ay, az, light } = this.now;
    this.send(lineOf(`S ${this.held & 3} ${this.held >> 2} ${this.left ? 1 : 0} ${ax} ${ay} ${az} ${light} ${this.bad}`));
  }

  private read(line: string, now: number): boolean {
    const body = bodyOf(line);
    if (!body) return false;
    const rest = body.slice(1);
    switch (body[0]) {
      case "G": {
        if (numbers(rest, 1, 99)?.[0] !== PROTOCOL) return false;
        this.heard = now;
        if (this.link !== "live") {
          this.link = "live";
          this.from.fill(0);
          this.to.fill(0);
          this.frameAt = now;
        }
        if (this.open) this.state(now);
        return true;
      }
      case "Z":
        if (rest) return false;
        this.leave();
        this.lastHello = now;
        return true;
    }
    // (the rest is for a board greeted: what an older session left in the port is not obeyed)
    if (this.link !== "live") return true;
    switch (body[0]) {
      case "F": {
        if (!/^ [0-9a-f]{60}$/.test(rest)) return false;
        const k = Math.min(now - this.frameAt, FADE_MS);
        for (let i = 0; i < LEDS * 3; i++) {
          this.from[i] = this.from[i]! + div((this.to[i]! - this.from[i]!) * k, FADE_MS);
          this.to[i] = Number.parseInt(rest.slice(1 + i * 2, 3 + i * 2), 16);
        }
        this.frameAt = now;
        break;
      }
      case "C": {
        const v = numbers(rest, 3, 255);
        if (!v || v[1]! > 1 || v[2]! > 1) return false;
        this.bright = v[0]!;
        this.autoLight = v[1] === 1;
        this.tilt = v[2] === 1;
        break;
      }
      case "T": {
        const v = numbers(rest, 2, 5000);
        if (!v || v[0]! < 100 || v[1]! < 1 || v[1]! > 1000) return false;
        this.sound(v[0]!, v[1]!);
        break;
      }
      case "D":
        if (rest) return false;
        if (this.open) this.send(lineOf(`V ${this.raw.join(" ")}`));
        break;
      default:
        return false;
    }
    this.heard = now;
    return true;
  }
}
