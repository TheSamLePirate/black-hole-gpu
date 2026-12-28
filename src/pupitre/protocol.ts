// The lines the game and its panel exchange (docs/PLAN-PUPITRE-CPX.md §5): the same as the board's own code, which writes them down —
// devices/circuit-playground/pupitre/panel.h. Pure.

export const PROTOCOL = 1;
export const BOARD_NAME = "pupitre-cpx";
/** the program this game carries (panel.h VERSION) */
export const BOARD_VERSION = "1.0.0";
export const LEDS = 10;
export const LINE_MAX = 95;
/** one side mute this long: the other lets go of all it held of it */
export const SILENCE_MS = 2000;

/** ten colours, red green blue 0…255 each */
export type Ring = Uint8Array;
export const darkRing = (): Ring => new Uint8Array(LEDS * 3);

/** What the board says of itself: hundredths of g, 0…255 for the light. */
export interface BoardState {
  /** 1 A · 2 B */
  buttons: number;
  /** 1 A1 … 64 A7 */
  touch: number;
  /** the switch to the left */
  left: boolean;
  ax: number;
  ay: number;
  az: number;
  light: number;
  /** false lines the board has had, modulo 256 */
  bad: number;
}

export type FromBoard =
  | { type: "hello"; protocol: number; name: string; version: string; id: string }
  | { type: "state"; state: BoardState }
  | { type: "raw"; pads: number[] };

export function crc8(s: string): number {
  let c = 0;
  for (let i = 0; i < s.length; i++) {
    c ^= s.charCodeAt(i) & 0xff;
    for (let b = 0; b < 8; b++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 0xff : (c << 1) & 0xff;
  }
  return c;
}
const hex2 = (n: number) => n.toString(16).padStart(2, "0");
export const lineOf = (body: string): string => `>${body}*${hex2(crc8(body))}`;

/** A line's body, its checksum right; else null. */
export function bodyOf(line: string): string | null {
  if (line.length < 5 || line.length > LINE_MAX || line[0] !== ">" || line[line.length - 3] !== "*") return null;
  const body = line.slice(1, -3);
  return /^[0-9a-f]{2}$/.test(line.slice(-2)) && crc8(body) === Number.parseInt(line.slice(-2), 16) ? body : null;
}

export const greet = () => lineOf(`G ${PROTOCOL}`);
export const leave = () => lineOf("Z");
export const diagnose = () => lineOf("D");
export const frame = (r: Ring) => lineOf(`F ${Array.from(r, hex2).join("")}`);
export const config = (bright: number, autoLight: boolean, tilt: boolean) =>
  lineOf(`C ${Math.min(Math.max(Math.round(bright), 0), 255)} ${autoLight ? 1 : 0} ${tilt ? 1 : 0}`);
export const tone = (hz: number, ms: number) =>
  lineOf(`T ${Math.min(Math.max(Math.round(hz), 100), 4000)} ${Math.min(Math.max(Math.round(ms), 1), 1000)}`);

const int = (s: string | undefined, min: number, max: number): number | null => {
  if (s === undefined || !/^-?\d{1,5}$/.test(s)) return null;
  const n = Number(s);
  return n >= min && n <= max ? n : null;
};

/** What a line of the board's says; null: false, too long, unknown. */
export function fromBoard(line: string): FromBoard | null {
  const body = bodyOf(line);
  if (body === null) return null;
  const f = body.split(" ");
  switch (f[0]) {
    case "H": {
      const protocol = int(f[1], 0, 99);
      if (
        f.length !== 5 ||
        protocol === null ||
        !/^[\w.-]{1,24}$/.test(f[2]!) ||
        !/^[\w.-]{1,12}$/.test(f[3]!) ||
        !/^\w{1,16}$/.test(f[4]!)
      )
        return null;
      return { type: "hello", protocol, name: f[2]!, version: f[3]!, id: f[4]! };
    }
    case "S": {
      if (f.length !== 9) return null;
      const lim = [3, 127, 1, 0, 0, 0, 255, 255];
      const v = lim.map((m, i) => (m ? int(f[i + 1], 0, m) : int(f[i + 1], -400, 400)));
      if (v.includes(null)) return null;
      const [buttons, touch, left, ax, ay, az, light, bad] = v as number[];
      return {
        type: "state",
        state: { buttons: buttons!, touch: touch!, left: left === 1, ax: ax!, ay: ay!, az: az!, light: light!, bad: bad! },
      };
    }
    case "V": {
      const v = f.slice(1).map((x) => int(x, 0, 65_535));
      return v.length === 7 && !v.includes(null) ? { type: "raw", pads: v as number[] } : null;
    }
  }
  return null;
}

/** The bytes of a port cut into lines: a line too long is thrown away whole, never kept growing. */
export class LineReader {
  private text = "";
  private over = false;
  /** the lines the next `take` gives, bounded: a board that talks without end is heard no more than this */
  constructor(private most = 64) {}
  /** false lines and lost ones */
  bad = 0;

  feed(chunk: Uint8Array): FromBoard[] {
    const out: FromBoard[] = [];
    let lines = 0;
    for (const b of chunk) {
      if (b === 13) continue;
      if (b !== 10) {
        if (this.text.length < LINE_MAX) this.text += String.fromCharCode(b);
        else this.over = true;
        continue;
      }
      const line = this.text;
      const over = this.over;
      this.text = "";
      this.over = false;
      if (!line && !over) continue;
      const m = over || ++lines > this.most ? null : fromBoard(line);
      if (m) out.push(m);
      else this.bad++;
    }
    return out;
  }
}
