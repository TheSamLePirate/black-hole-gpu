// PLAN-RENDU-VIDEO-AAA RV4 (5 Dec 2026): a film's file written as it is made — the MP4's picture spooled (video-file.ts), the file put
// together at the end into a sink. The same bytes whatever the spool and the sink; the spool let go after; the rates by bits per pixel.
import { expect, test } from "bun:test";
import { Mp4Writer, VIDEO_RATES, VideoWriter } from "../src/video";
import { type ByteSpool, type FilmSink, memorySpool } from "../src/video-file";

const chunk = (n: number, key: boolean, fill: number) =>
  ({ byteLength: n, type: key ? "key" : "delta", copyTo: (d: Uint8Array) => d.fill(fill) }) as unknown as EncodedVideoChunk;

/** a film of 48 frames of 3–14 bytes (each its own fill) and 2 s of sound */
function film(spool?: ByteSpool) {
  const W = new Mp4Writer(64, 32, 24, spool);
  W.add(chunk(10, true, 1), { decoderConfig: { codec: "avc1", description: new Uint8Array([1, 2, 3]) } });
  for (let k = 1; k < 48; k++) W.add(chunk(3 + (k % 12), k % 24 === 0, (k * 7) & 255));
  W.setAudio({ asc: new Uint8Array([0x11, 0x90]), sampleRate: 48000, channels: 2, bitrate: 192000, priming: 2112 });
  for (let k = 0; k < 94; k++) W.addAudio(new Uint8Array(20).fill(k & 255));
  return W;
}

/** a spool on a slow « disk »: each write and read resolved later, its reads copies (as a file's slices) */
function slowSpool() {
  const store: number[] = [];
  let pending = 0;
  let chain: Promise<void> = Promise.resolve();
  let sealed = false;
  let disposed = false;
  const s: ByteSpool & { disposed(): boolean; sealed(): boolean } = {
    put(b) {
      const at = store.length;
      for (let i = 0; i < b.length; i++) store.push(-1);
      pending += b.length;
      chain = chain.then(async () => {
        await new Promise((r) => setTimeout(r, 1));
        b.forEach((x, i) => {
          store[at + i] = x;
        });
        pending -= b.length;
      });
      return at;
    },
    get pending() {
      return pending;
    },
    get bytes() {
      return store.length;
    },
    async seal() {
      await chain;
      sealed = true;
    },
    async read(at, length) {
      if (!sealed) throw new Error("read before seal");
      await new Promise((r) => setTimeout(r, 0));
      return Uint8Array.from(store.slice(at, at + length));
    },
    async dispose() {
      disposed = true;
    },
    disposed: () => disposed,
    sealed: () => sealed,
  };
  return s;
}

/** a sink that keeps its writes (how many, their bytes) */
function keptSink() {
  const parts: Uint8Array[] = [];
  let type = "";
  const s: FilmSink & { parts: Uint8Array[]; type(): string } = {
    kind: "browser",
    name: "film-test.mp4",
    async write(b) {
      parts.push(b.slice());
    },
    async close(t) {
      type = t;
      return new Blob(parts as BlobPart[], { type: t });
    },
    async abort() {},
    parts,
    type: () => type,
  };
  return s;
}

test("the MP4 the same, byte for byte, through a spool on a slow disk and a file's sink as in memory", async () => {
  const mem = new Uint8Array(await (await film().finish()).arrayBuffer());
  const spool = slowSpool();
  const sink = keptSink();
  const W = film(spool);
  expect(spool.bytes).toBe(10 + Array.from({ length: 47 }, (_, k) => 3 + ((k + 1) % 12)).reduce((a, b) => a + b, 0));
  const blob = await W.finish(sink);
  const disk = new Uint8Array(await blob.arrayBuffer());
  expect(disk.length).toBe(mem.length);
  expect(Buffer.from(disk).equals(Buffer.from(mem))).toBe(true);
  expect(sink.type()).toBe("video/mp4");
  // (the spool sealed before its reads, let go after)
  expect(spool.sealed()).toBe(true);
  expect(spool.disposed()).toBe(true);
  // (many writes — ftyp, moov, a moof, an mdat header and its samples a fragment —: the file sink batches them)
  expect(sink.parts.length).toBeGreaterThan(100);
});

test("the memory spool reads back each put where it lies", async () => {
  const s = memorySpool();
  const a = s.put(new Uint8Array([1, 2, 3]));
  const b = s.put(new Uint8Array([4, 5]));
  const c = s.put(new Uint8Array([6, 7, 8, 9]));
  expect([a, b, c]).toEqual([0, 3, 5]);
  await s.seal();
  expect([...(await s.read(b, 2))]).toEqual([4, 5]);
  expect([...(await s.read(c, 4))]).toEqual([6, 7, 8, 9]);
  expect([...(await s.read(a, 3))]).toEqual([1, 2, 3]);
  expect(s.bytes).toBe(9);
});

test("a failed sink aborted, the spool let go all the same", async () => {
  const spool = slowSpool();
  let aborted = false;
  const sink: FilmSink = {
    kind: "picked",
    name: "x.mp4",
    async write() {
      throw new Error("disk full");
    },
    async close() {
      return new Blob();
    },
    async abort() {
      aborted = true;
    },
  };
  await expect(film(spool).finish(sink)).rejects.toThrow("disk full");
  expect(aborted).toBe(true);
  expect(spool.disposed()).toBe(true);
});

test("the rates: bits per pixel by size and rate, within 4 and 200 Mb/s; the Studio's choices", () => {
  expect(VideoWriter.bitrate(1920, 1080, 24)).toBe(Math.round(0.25 * 1920 * 1080 * 24));
  expect(VideoWriter.bitrate(1920, 1080, 24, 0.5)).toBe(Math.round(0.5 * 1920 * 1080 * 24));
  expect(VideoWriter.bitrate(3840, 2160, 60, 1)).toBe(200e6);
  expect(VideoWriter.bitrate(320, 180, 24, 0.25)).toBe(4e6);
  expect(VIDEO_RATES.high).toEqual({ bpp: 0.5 });
  expect(VIDEO_RATES.constant).toEqual({ qp: 14 });
});
