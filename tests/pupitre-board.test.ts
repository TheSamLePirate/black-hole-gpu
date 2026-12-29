// The panel's board (docs/PLAN-PUPITRE-CPX.md): the program put on the hardware — devices/circuit-playground/pupitre/panel.h, compiled for
// this computer — and its twin in the game (src/pupitre/board.ts), the same script given to both: the same lines sent, the same lights, the
// same sounds. A script holds everything a cable can do: fingers, bounces, false lines, silences, a port closed at any moment.
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { type Fingers, Board } from "../src/pupitre/board";
import { config, crc8, darkRing, diagnose, frame, fromBoard, greet, leave, lineOf, LineReader, tone } from "../src/pupitre/protocol";

const DIR = `${import.meta.dir}/../devices/circuit-playground`;
const compiler = Bun.which("c++") ?? Bun.which("g++") ?? Bun.which("clang++");

/** a small generator, the same script every time */
function dice(seed: number) {
  let s = seed;
  return (n: number) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return Math.floor((s / 2 ** 32) * n);
  };
}

function script(seed: number, steps: number): string[] {
  const d = dice(seed);
  const out = ["o 5"];
  let t = 10;
  const f = { b: 0, t: 0, l: 1, ax: 0, ay: 0, az: 100, li: 128 };
  const ring = darkRing();
  for (let n = 0; n < steps; n++) {
    // (often a frame's time, now and then a silence that makes the board let go)
    t += d(60) === 0 ? 1500 + d(3000) : 1 + d(40);
    const k = d(20);
    if (k < 8) {
      if (d(3) === 0) f.b ^= 1 << d(2);
      if (d(3) === 0) f.t ^= 1 << d(7);
      if (d(12) === 0) f.l ^= 1;
      if (d(2) === 0) [f.ax, f.ay, f.az, f.li] = [d(201) - 100, d(201) - 100, d(201) - 100, d(256)];
      out.push(`i ${t} ${f.b} ${f.t} ${f.l} ${f.ax} ${f.ay} ${f.az} ${f.li}`);
    } else if (k < 12) {
      for (let i = 0; i < 30; i++) ring[i] = d(2) ? d(256) : ring[i]!;
      out.push(`r ${t} ${frame(ring)}`);
    } else if (k < 14) out.push(`r ${t} ${greet()}`);
    else if (k === 14) out.push(`r ${t} ${d(4) ? config(d(256), d(2) === 1, d(2) === 1) : tone(100 + d(3000), 1 + d(1000))}`);
    else if (k === 15) {
      const good = frame(ring);
      const wrong = [
        ...[
          good.slice(0, d(good.length)),
          `${good}0`,
          `x${"y".repeat(d(200))}`,
          "",
          ">",
          lineOf("F 12"),
          lineOf("C 1 2"),
          lineOf("C 256 0 0"),
        ],
        ...[
          lineOf("T 50 10"),
          lineOf("T 440 0"),
          lineOf("G 2"),
          lineOf("Q"),
          lineOf("C 1  0"),
          good.toUpperCase(),
          lineOf("Z "),
          lineOf("T 440 1001"),
        ],
      ];
      out.push(`r ${t} ${wrong[d(wrong.length)]}`);
    } else if (k === 16) out.push(`r ${t} ${d(3) ? diagnose() : leave()}`);
    else if (k === 17 && d(8) === 0) out.push(`c ${t}`, `o ${t + 1 + d(200)}`);
    else out.push(`p ${t}`);
    if (out.at(-1)!.startsWith("o")) t = Number(out.at(-1)!.split(" ")[1]);
  }
  return out;
}

function twin(lines: readonly string[]): string[] {
  const out: string[] = [];
  let tone: string | null = null;
  const b = new Board(
    "0123456789abcdef",
    (l) => out.push(`< ${l}`),
    (hz, ms) => (tone = `tone ${hz} ${ms}`),
  );
  const hex = (a: Uint8Array) => Array.from(a, (x) => x.toString(16).padStart(2, "0")).join("");
  for (const l of lines) {
    const t = Number(l.split(" ")[1]);
    const rest = l.slice(3 + String(t).length);
    if (l[0] === "o" || l[0] === "c") b.port(l[0] === "o", t);
    else if (l[0] === "i") {
      const [buttons, touch, left, ax, ay, az, light] = rest.split(" ").map(Number) as [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      b.step(t, { buttons, touch, left: left === 1, ax, ay, az, light } satisfies Fingers);
      if (tone !== null) out.push(tone);
      tone = null;
    } else if (l[0] === "r") b.receive(`${rest}\n`, t);
    else out.push(`${{ idle: 0, live: 1, lost: 2 }[b.link]} ${hex(b.look(t))} ${hex(b.pixels(t))} ${b.bad}`);
  }
  return out;
}

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

describe("the panel's board and its twin", () => {
  // (a machine without a compiler: the twin is still held to what the board's code answered, written down below)
  test.skipIf(!compiler)(
    "the board's own code, on this computer: the same lines, the same lights",
    () => {
      const dir = mkdtempSync(`${tmpdir()}/pupitre-`);
      try {
        const exe = `${dir}/panel`;
        const c = Bun.spawnSync([compiler!, "-std=c++11", "-Wall", "-Wextra", "-Werror", "-O1", "-o", exe, `${DIR}/host/panel-host.cpp`]);
        expect(c.stderr.toString()).toBe("");
        let seen = "";
        for (const s of SEEDS) {
          const lines = script(s, 1500);
          const r = Bun.spawnSync([exe], { stdin: Buffer.from(`${lines.join("\n")}\n`) });
          const real = r.stdout.toString().trim().split("\n");
          expect(twin(lines)).toEqual(real);
          seen += r.stdout.toString();
        }
        // (the script went through every state, every kind of line)
        for (const re of [/^0 /m, /^1 /m, /^2 /m, /^< >H/m, /^< >S/m, /^< >V/m, /^tone [1-9]/m, /^tone 0/m]) expect(seen).toMatch(re);
      } finally {
        rmSync(dir, { recursive: true });
      }
    },
    60_000,
  );

  test("what the board's code answered, written down", async () => {
    const told = new Bun.CryptoHasher("sha256").update(SEEDS.map((s) => twin(script(s, 1500)).join("\n")).join("\n")).digest("hex");
    expect(told).toBe((await Bun.file(`${DIR}/host/answers.sha256`).text()).trim());
  });
});

describe("the panel's lines", () => {
  test("a checksum known elsewhere", () => {
    // (CRC-8, polynomial 07, no reflection: the usual check word)
    expect(crc8("123456789")).toBe(0xf4);
  });

  test("a state is read, and nothing false is", () => {
    const good = lineOf("S 1 64 1 -12 5 99 200 3");
    expect(fromBoard(good)).toEqual({
      type: "state",
      state: { buttons: 1, touch: 64, left: true, ax: -12, ay: 5, az: 99, light: 200, bad: 3 },
    });
    for (let i = 0; i < good.length; i++)
      expect(fromBoard(good.slice(0, i) + (good[i] === "7" ? "8" : "7") + good.slice(i + 1))).toBeNull();
    for (const b of ["S 4 0 1 0 0 0 0 0", "S 0 128 1 0 0 0 0 0", "S 0 0 1 999 0 0 0 0", "S 0 0 1 0 0 0 0", "H 1 a b", "Q 1", "V 1 2 3"])
      expect(fromBoard(lineOf(b))).toBeNull();
  });

  test("a port that talks without end keeps nothing growing, and is heard no more than its share", () => {
    const r = new LineReader(10);
    const bytes = (s: string) => new TextEncoder().encode(s);
    expect(r.feed(bytes("z".repeat(1_000_000)))).toEqual([]);
    expect(r.feed(bytes(`\n${`${lineOf("S 0 0 1 0 0 0 0 0")}\n`.repeat(500)}`)).length).toBe(10);
    expect(r.bad).toBe(491);
    // (cut anywhere, a line is a line)
    const l = `${lineOf("S 1 0 1 0 0 0 0 0")}\r\n`;
    expect([...l].flatMap((c) => r.feed(bytes(c))).length).toBe(1);
  });
});
