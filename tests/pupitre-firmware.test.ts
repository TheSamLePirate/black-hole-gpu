// The file one copies on the Circuit Playground (devices/circuit-playground/pupitre-cpx.uf2): a UF2 for this board and no other, after its
// loader, built from the sources here. A source changed without a build fails: `sh devices/circuit-playground/build.sh`.
import { expect, test } from "bun:test";
import { APP_START, fromUf2, SAMD21, sourceHash, toUf2 } from "../devices/circuit-playground/uf2";
import { BOARD_NAME, BOARD_VERSION } from "../src/pupitre/protocol";

const DIR = `${import.meta.dir}/../devices/circuit-playground`;
const file = await Bun.file(`${DIR}/pupitre-cpx.uf2`).bytes();
const about = (await Bun.file(`${DIR}/pupitre-cpx.json`).json()) as { uf2: string; sources: string; bytes: number };

test("the program put on the board is the one of the sources", async () => {
  expect(about.sources).toBe(await sourceHash());
  expect(about.uf2).toBe(new Bun.CryptoHasher("sha256").update(file).digest("hex"));
});

test("it is the SAMD21's, after the loader, within the memory, with the name and the version the game knows", () => {
  const f = fromUf2(file);
  expect([f.start, f.family, f.bin.length < 256 * 1024 - APP_START]).toEqual([APP_START, SAMD21, true]);
  const text = new TextDecoder("latin1").decode(f.bin);
  expect([text.includes(`${BOARD_NAME}\0`), text.includes(`${BOARD_VERSION}\0`)]).toEqual([true, true]);
  // (its first word the stack's top, in the chip's memory; its second where it starts, in the program)
  const v = new DataView(f.bin.buffer, f.bin.byteOffset);
  expect(v.getUint32(0, true) >>> 16).toBeGreaterThanOrEqual(0x2000);
  expect(v.getUint32(4, true)).toBeGreaterThan(APP_START);
  expect(v.getUint32(4, true)).toBeLessThan(APP_START + f.bin.length);
});

test("a file written is read back; one cut, or not a UF2, is refused", () => {
  const bin = Uint8Array.from({ length: 700 }, (_, i) => i & 255);
  const back = fromUf2(toUf2(bin));
  expect([back.blocks, Array.from(back.bin.subarray(0, 700))]).toEqual([3, Array.from(bin)]);
  expect(() => fromUf2(toUf2(bin).subarray(0, 600))).toThrow();
  expect(() => fromUf2(new Uint8Array(512))).toThrow();
});
