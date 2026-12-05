// PLAN-RENDU-VIDEO-AAA RV4 — a film's sound: a recording tapes its game sound into the frame it keeps next (FilmTape.openAt), cut for a
// film of [from, to] of it (recordingCalls: the engines' state before the cut at 0, the events past left out), and written as the MP4's
// second track (Mp4Writer: an AAC trak, two trex, its fragments interleaved with the picture's by their start).
import { expect, test } from "bun:test";
import { FilmTape, recordingCalls, type TapeRec } from "../src/audio/film-sound";
import { Mp4Writer } from "../src/video";

test("a recording's tape: every pass tapes into the frame kept next — a pass not drawn into the next one drawn", () => {
  const T = new FilmTape();
  T.openAt(0);
  T.rec("update", [{ throttle: 0.1 }]);
  T.rec("play", ["transonic", 0]);
  // (a pass whose frame is not kept: still frame 0 — its update the last, its event kept)
  T.openAt(0);
  T.rec("update", [{ throttle: 0.2 }]);
  T.rec("boomAt", [0.5, 0.1]);
  T.openAt(1);
  T.rec("update", [{ throttle: 0.3 }]);
  expect(T.recs.map((r) => [r.f, r.m])).toEqual([
    [0, "update"],
    [0, "play"],
    [0, "boomAt"],
    [1, "update"],
  ]);
  expect(T.recs[0]!.a[0]).toEqual({ throttle: 0.2 });
  expect(T.taken).toBe(2);
  // (the films' own pass after it: closed until opened again)
  T.pass();
  T.rec("update", [{ throttle: 0.4 }]);
  expect(T.recs).toHaveLength(4);
});

test("the recording's sound cut for [from, to]: times less `from`, the engines' last state before it at 0, the events before left out", () => {
  const recs: TapeRec[] = [
    { f: 0, m: "update", a: [1] },
    { f: 0, m: "craftFrame", a: [1] },
    { f: 1, m: "boomAt", a: [1, 0] },
    { f: 2, m: "update", a: [2] },
    { f: 3, m: "update", a: [3] },
    { f: 3, m: "play", a: ["crash", 0] },
    { f: 5, m: "update", a: [5] },
  ];
  const T = [0, 0.1, 0.2, 0.3, 0.4, 0.5];
  const c = recordingCalls(recs, (f) => T[f]!, 0.25, 0.45);
  expect(c.map((x) => [Number(x.t.toFixed(3)), x.r.m, x.r.a[0]])).toEqual([
    [0, "craftFrame", 1],
    [0, "update", 2],
    [0.05, "update", 3],
    [0.05, "play", "crash"],
  ]);
  // (the whole recording: every call at its frame's time)
  expect(recordingCalls(recs, (f) => T[f]!, 0, 0.5)).toHaveLength(recs.length);
});

/** The boxes in a span of an ISO BMFF file: their type, their start, their size. */
function boxes(b: Uint8Array, from = 0, to = b.length) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const out: { type: string; at: number; size: number }[] = [];
  for (let at = from; at < to; ) {
    const size = v.getUint32(at);
    out.push({ type: String.fromCharCode(...b.subarray(at + 4, at + 8)), at, size });
    at += size;
  }
  return out;
}
const child = (b: Uint8Array, parent: { at: number; size: number }, skip = 8) => boxes(b, parent.at + skip, parent.at + parent.size);

test("the MP4 with its sound: two traks (avc1, mp4a with its esds), two trex, the fragments interleaved by their start", async () => {
  const W = new Mp4Writer(64, 32, 24);
  const chunk = (n: number, key: boolean) =>
    ({ byteLength: n, type: key ? "key" : "delta", copyTo: (d: Uint8Array) => d.fill(7) }) as unknown as EncodedVideoChunk;
  W.add(chunk(10, true), { decoderConfig: { codec: "avc1", description: new Uint8Array([1, 2, 3]) } });
  for (let k = 1; k < 48; k++) W.add(chunk(5, false));
  W.setAudio({ asc: new Uint8Array([0x11, 0x90]), sampleRate: 48000, channels: 2, bitrate: 192000, priming: 2112 });
  // (2 s of AAC: 94 packets of 1024 samples → two fragments of 47)
  for (let k = 0; k < 94; k++) W.addAudio(new Uint8Array(20).fill(9));
  expect(W.audioSeconds).toBeCloseTo((94 * 1024 - 2112) / 48000, 9);
  const b = new Uint8Array(await (await W.finish()).arrayBuffer());
  const top = boxes(b);
  expect(top.slice(0, 2).map((x) => x.type)).toEqual(["ftyp", "moov"]);
  const moov = top[1]!;
  const inMoov = child(b, moov);
  expect(inMoov.map((x) => x.type)).toEqual(["mvhd", "trak", "trak", "mvex"]);
  expect(child(b, inMoov[3]!).map((x) => x.type)).toEqual(["trex", "trex"]);
  // (the sound's edit list: the priming skipped — media_time 2112, its duration the rest in ms)
  const soundTrak = child(b, inMoov[2]!);
  expect(soundTrak.map((x) => x.type)).toEqual(["tkhd", "edts", "mdia"]);
  const elst = child(b, soundTrak[1]!)[0]!;
  const dv = new DataView(b.buffer);
  expect(dv.getUint32(elst.at + 12)).toBe(1);
  expect(dv.getUint32(elst.at + 16)).toBe(Math.round(((94 * 1024 - 2112) / 48000) * 1000));
  expect(dv.getUint32(elst.at + 20)).toBe(2112);
  const text = new TextDecoder("latin1").decode(b.subarray(moov.at, moov.at + moov.size));
  for (const s of ["avc1", "avcC", "mp4a", "esds", "soun", "smhd"]) expect(text).toContain(s);
  // (the fragments: 48 of the picture, 2 of the sound, each moof then its mdat; the sound's at 0 s after the picture's first, its
  // second at ~1 s among the picture's)
  const frags = top.slice(2);
  expect(frags.length).toBe(2 * 50);
  const tracks: number[] = [];
  const v = new DataView(b.buffer);
  for (let k = 0; k < frags.length; k += 2) {
    expect(frags[k]!.type).toBe("moof");
    expect(frags[k + 1]!.type).toBe("mdat");
    const traf = child(b, frags[k]!).find((x) => x.type === "traf")!;
    const tfhd = child(b, traf)[0]!;
    tracks.push(v.getUint32(tfhd.at + 12));
    // (each moof's sequence number: its place in the file, from 1)
    const mfhd = child(b, frags[k]!)[0]!;
    expect(v.getUint32(mfhd.at + 12)).toBe(k / 2 + 1);
  }
  expect(tracks[0]).toBe(1);
  expect(tracks[1]).toBe(2);
  const second = tracks.indexOf(2, 2);
  // (the second second of sound — 47 × 1024 / 48 000 = 1.003 s — after the picture's frame 24 at 1.000 s)
  expect(second).toBe(26);
  // (an audio fragment's mdat: its 47 packets of 20 bytes)
  const firstAudio = frags[2 * 1 + 1]!;
  expect(firstAudio.size).toBe(8 + 47 * 20);
});

test("the MP4 without sound: as before, one trak and one trex", async () => {
  const W = new Mp4Writer(64, 32, 24);
  W.add({ byteLength: 4, type: "key", copyTo: (d: Uint8Array) => d.fill(1) } as unknown as EncodedVideoChunk, {
    decoderConfig: { codec: "avc1", description: new Uint8Array([1]) },
  });
  const b = new Uint8Array(await (await W.finish()).arrayBuffer());
  const moov = boxes(b)[1]!;
  expect(child(b, moov).map((x) => x.type)).toEqual(["mvhd", "trak", "mvex"]);
});
