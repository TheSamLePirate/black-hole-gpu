// The vector tiles' bytes read by pbf's reader, its signed numbers (every coordinate of every line and polygon) taken apart in integers.
// The library's own `num % 2 === 1 ? (num + 1) / -2 : num / 2` is compiled by Chrome's V8 for integers, thrown away when a half is not one,
// and compiled again the same: 5 800 times in one arrival at Nice, and some arrivals left the tile worker busy for 50 s under the profiler
// (28 Dec 2026). The same numbers, to the bit (tests/tile-reader.test.ts).
import { PbfReader } from "pbf";

export class TileReader extends PbfReader {
  override readSVarint(): number {
    const n = this.readVarint();
    // (past 31 bits, no tile's coordinate: the library's own sum)
    if (n >= 0x80000000) return n % 2 === 1 ? (n + 1) / -2 : n / 2;
    return (n >>> 1) ^ -(n & 1);
  }
}
