import { expect, test } from "bun:test";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { TileReader } from "../src/system/tile-reader";

/** numbers written as a tile writes them: 7 bits a byte, the lowest first */
function varints(list: number[]): Uint8Array {
  const out: number[] = [];
  for (let n of list) {
    for (; n >= 128; n = Math.floor(n / 128)) out.push((n % 128) | 128);
    out.push(n);
  }
  return new Uint8Array(out);
}

test("signed numbers are the library's, to the bit, below and past 31 bits; a reader that forgets the sign is seen", () => {
  const list = [
    0,
    1,
    2,
    3,
    127,
    128,
    129,
    16383,
    16384,
    2 ** 28 - 1,
    2 ** 28,
    2 ** 31 - 2,
    2 ** 31 - 1,
    2 ** 31,
    2 ** 31 + 1,
    2 ** 32 - 1,
    2 ** 40 + 1,
  ];
  for (let i = 0; i < 3000; i++) list.push(Math.floor(2 ** (((i * 0.618034) % 1) * 40)));
  const bytes = varints(list);
  const read = (r: PbfReader) => list.map(() => r.readSVarint());
  const theirs = read(new PbfReader(bytes));
  expect(Bun.deepEquals(read(new TileReader(bytes)), theirs, true)).toBe(true);
  class Unsigned extends PbfReader {
    override readSVarint() {
      return this.readVarint() >>> 1;
    }
  }
  expect(Bun.deepEquals(read(new Unsigned(bytes)), theirs, true)).toBe(false);
});

test("real tiles' geometry is the library's", async () => {
  for (const path of ["tests/fixtures/overture/2026-10-21.0-14-7936-6432.mvt", "tests/fixtures/bdtopo/15-16971-12014.pbf"]) {
    const bytes = await Bun.file(path).bytes();
    const geometry = (r: PbfReader) =>
      Object.values(new VectorTile(r).layers).flatMap((l) => Array.from({ length: l.length }, (_, i) => l.feature(i).loadGeometry()));
    const ours = geometry(new TileReader(bytes));
    expect(ours.length).toBeGreaterThan(0);
    expect(ours).toEqual(geometry(new PbfReader(bytes)));
  }
});
