// Video export: frames encoded with WebCodecs and written with no dependency —
//  - MP4 (H.264): a fragmented ISO BMFF, ftyp + moov (sample tables empty, mvex) + one moof/mdat fragment per
//    frame; plays in browsers, QuickTime and VLC;
//  - WebM (VP9, else VP8): a Matroska file, its seek head, info and track, clusters of simple blocks (one per
//    key frame) and the cues to seek by; plays in browsers and VLC.
// The format asked when this browser encodes it, else the other (PLAN-MODES-AAA M8: MP4 and WebM).
// PLAN-RENDU-VIDEO-AAA RV4 (5 Dec 2026): the MP4's picture spooled as it is encoded (video-file.ts — a file of the browser's own, else
// the memory) and the file put together at the end into a sink (a file the player picked, the browser's own, the memory).

import { type ByteSpool, type FilmSink, memorySink, memorySpool } from "./video-file";

const enc = new TextEncoder();

function u32(n: number) {
  return new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
}
function u16(n: number) {
  return new Uint8Array([(n >>> 8) & 255, n & 255]);
}
function u64(n: number) {
  const hi = Math.floor(n / 2 ** 32);
  return new Uint8Array([...u32(hi), ...u32(n >>> 0)]);
}
function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
function box(type: string, ...payload: Uint8Array[]) {
  const body = concat(payload);
  return concat([u32(body.length + 8), enc.encode(type), body]);
}
/** Full box: version + 24-bit flags. */
function fbox(type: string, version: number, flags: number, ...payload: Uint8Array[]) {
  return box(type, new Uint8Array([version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255]), ...payload);
}
const zeros = (n: number) => new Uint8Array(n);
const MATRIX = concat([u32(0x10000), u32(0), u32(0), u32(0), u32(0x10000), u32(0), u32(0), u32(0), u32(0x40000000)]);

const TIMESCALE = 90000;

/** An MPEG-4 descriptor (ISO 14496-1): its tag, its size (four bytes, 7 bits each), its body. */
function desc(tag: number, ...payload: Uint8Array[]) {
  const body = concat(payload);
  const n = body.length;
  return concat([new Uint8Array([tag, 0x80 | ((n >> 21) & 127), 0x80 | ((n >> 14) & 127), 0x80 | ((n >> 7) & 127), n & 127]), body]);
}

/** An AAC track's configuration (the encoder's AudioSpecificConfig, its rate, its channels, its bitrate). */
export interface AacTrack {
  asc: Uint8Array;
  sampleRate: number;
  channels: number;
  bitrate: number;
  /** the encoder's priming [samples]: decoded first, skipped by the track's edit list (its sound then in step with the picture) */
  priming: number;
}

/** AAC-LC's priming as Chrome's AudioEncoder writes it (its first packets' timestamps say nothing of it): 2 112 samples — measured by the
 *  sync witness (__bh.studio.syncProbe, studio-rv4 e2e, this Mac, 4 Dec 2026): a beep at 1.000 s decoded at 1.044 s. */
export const AAC_PRIMING = 2112;

/** A sample kept until the file is written: its bytes (the sound's) or where they lie in the spool (the picture's) and their size, its
 *  duration in its track's timescale, its start [s] (the fragments' order). */
interface Sample {
  data: Uint8Array | null;
  ref: number;
  size: number;
  duration: number;
  key: boolean;
  at: number;
}

/** AAC samples per audio fragment (~1 s at 48 kHz: 47 × 1024 samples). */
const AUDIO_PER_FRAGMENT = 47;

export class Mp4Writer {
  private video: Sample[] = [];
  private audio: Sample[] = [];
  private aac: AacTrack | null = null;
  private avcC: Uint8Array | null = null;

  constructor(
    private width: number,
    private height: number,
    private fps: number,
    /** where the picture's samples wait for the file (RV4: a file of the browser's own for a film — its memory bounded) */
    private spool: ByteSpool = memorySpool(),
  ) {}

  /** the picture's bytes not yet on the spool's disk (the encoder held back above a bound) */
  get pendingBytes() {
    return this.spool.pending;
  }
  /** the picture's bytes so far */
  get videoBytes() {
    return this.spool.bytes;
  }

  add(chunk: EncodedVideoChunk, meta?: EncodedVideoChunkMetadata) {
    const desc = meta?.decoderConfig?.description;
    if (desc && !this.avcC) {
      this.avcC = ArrayBuffer.isView(desc)
        ? new Uint8Array(desc.buffer, desc.byteOffset, desc.byteLength).slice()
        : new Uint8Array(desc as ArrayBuffer).slice();
    }
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    const ref = this.spool.put(data);
    this.video.push({
      data: null,
      ref,
      size: data.length,
      duration: Math.round(TIMESCALE / this.fps),
      key: chunk.type === "key",
      at: this.video.length / this.fps,
    });
  }

  /** The sound's track (PLAN-RENDU-VIDEO-AAA RV4): AAC, its samples given in order (`addAudio`), each 1024 samples long. */
  setAudio(t: AacTrack) {
    this.aac = t;
  }
  addAudio(data: Uint8Array, samples = 1024) {
    if (!this.aac) throw new Error("mp4: no audio track set");
    const at = this.audio.reduce((s, a) => s + a.duration, 0) / this.aac.sampleRate;
    this.audio.push({ data, ref: 0, size: data.length, duration: samples, key: true, at });
  }
  /** the sound's length as played [s]: its samples less the priming its edit list skips */
  get audioSeconds() {
    return this.aac ? (this.audio.reduce((s, a) => s + a.duration, 0) - this.aac.priming) / this.aac.sampleRate : 0;
  }

  /** The fragments: one per video frame, one per ~1 s of sound, interleaved by their start (a player reads them as they come) —
   *  each written into the sink: its moof, its mdat's header, its samples (the picture's read back from the spool). */
  private async fragments(sink: FilmSink) {
    type Frag = { track: number; at: number; samples: Sample[]; base: number };
    const frags: Frag[] = [];
    let base = 0;
    for (const s of this.video) {
      frags.push({ track: 1, at: s.at, samples: [s], base });
      base += s.duration;
    }
    base = 0;
    for (let k = 0; k < this.audio.length; k += AUDIO_PER_FRAGMENT) {
      const samples = this.audio.slice(k, k + AUDIO_PER_FRAGMENT);
      frags.push({ track: 2, at: samples[0]!.at, samples, base });
      base += samples.reduce((s, a) => s + a.duration, 0);
    }
    // (stable: at the same start, the picture first)
    frags.sort((a, b) => a.at - b.at || a.track - b.track);
    for (let k = 0; k < frags.length; k++) {
      const f = frags[k]!;
      const video = f.track === 1;
      // trun: data offset, then per sample its duration, its size (and its flags for the picture: sync / not)
      const per = f.samples.map((s) =>
        video ? concat([u32(s.duration), u32(s.size), u32(s.key ? 0x02000000 : 0x01010000)]) : concat([u32(s.duration), u32(s.size)]),
      );
      const trun = (offset: number) => fbox("trun", 0, video ? 0x000701 : 0x000301, u32(f.samples.length), u32(offset), ...per);
      const traf = (offset: number) => box("traf", fbox("tfhd", 0, 0x020000, u32(f.track)), fbox("tfdt", 1, 0, u64(f.base)), trun(offset));
      const moofOf = (offset: number) => box("moof", fbox("mfhd", 0, 0, u32(k + 1)), traf(offset));
      // (the data offset from the start of moof: past it and the mdat's header)
      await sink.write(moofOf(moofOf(0).length + 8));
      await sink.write(concat([u32(8 + f.samples.reduce((n, s) => n + s.size, 0)), enc.encode("mdat")]));
      for (const s of f.samples) await sink.write(s.data ?? (await this.spool.read(s.ref, s.size)));
    }
  }

  /** The sound's trak: an mp4a sample entry, its esds carrying the AudioSpecificConfig. */
  private audioTrak(t: AacTrack) {
    const tkhd = fbox(
      "tkhd",
      0,
      3,
      u32(0),
      u32(0),
      u32(2),
      zeros(4),
      u32(0),
      zeros(8),
      u16(0),
      u16(1),
      u16(0x100),
      zeros(2),
      MATRIX,
      u32(0),
      u32(0),
    );
    const mdhd = fbox("mdhd", 0, 0, u32(0), u32(0), u32(t.sampleRate), u32(0), u16(0x55c4), u16(0));
    const hdlr = fbox("hdlr", 0, 0, u32(0), enc.encode("soun"), zeros(12), enc.encode("Kerr game sound\0"));
    const smhd = fbox("smhd", 0, 0, u16(0), u16(0));
    const dinf = box("dinf", fbox("dref", 0, 0, u32(1), fbox("url ", 0, 1)));
    const esds = fbox(
      "esds",
      0,
      0,
      desc(
        0x03,
        u16(2),
        new Uint8Array([0]),
        // (MPEG-4 audio 0x40, an audio stream 0x05 « upstream 0, reserved 1 »: 0x15; the buffer, the max and mean bitrates)
        desc(0x04, new Uint8Array([0x40, 0x15, 0, 0, 0]), u32(t.bitrate), u32(t.bitrate), desc(0x05, t.asc)),
        desc(0x06, new Uint8Array([2])),
      ),
    );
    const mp4a = box("mp4a", zeros(6), u16(1), zeros(8), u16(t.channels), u16(16), u16(0), u16(0), u32(t.sampleRate * 65536), esds);
    const stbl = box(
      "stbl",
      fbox("stsd", 0, 0, u32(1), mp4a),
      fbox("stts", 0, 0, u32(0)),
      fbox("stsc", 0, 0, u32(0)),
      fbox("stsz", 0, 0, u32(0), u32(0)),
      fbox("stco", 0, 0, u32(0)),
    );
    // (the edit list: the track begins `priming` samples into its media — its duration in the movie's timescale, 1000)
    const total = this.audio.reduce((s, a) => s + a.duration, 0);
    const shown = Math.max(0, Math.round(((total - t.priming) / t.sampleRate) * 1000));
    const edts = box("edts", fbox("elst", 0, 0, u32(1), u32(shown), u32(t.priming), u16(1), u16(0)));
    return box("trak", tkhd, ...(t.priming > 0 ? [edts] : []), box("mdia", mdhd, hdlr, box("minf", smhd, dinf, stbl)));
  }

  /** its spool let go (a film stopped or failed: its file in the browser's own file system removed) */
  dispose() {
    return this.spool.dispose();
  }

  /** The file put together into `sink` (default the memory): its Blob (a File on disk for a file's sink). The spool sealed, then let
   *  go — the writer is done with. */
  async finish(sink: FilmSink = memorySink()): Promise<Blob> {
    if (!this.avcC) throw new Error("no decoder configuration from the encoder");
    await this.spool.seal();
    const w = this.width;
    const h = this.height;
    const aac = this.aac && this.audio.length ? this.aac : null;
    const ftyp = box("ftyp", enc.encode("isom"), u32(0x200), enc.encode("isomiso6avc1mp41"));
    const mvhd = fbox(
      "mvhd",
      0,
      0,
      u32(0),
      u32(0),
      u32(1000),
      u32(0),
      u32(0x10000),
      u16(0x100),
      zeros(10),
      MATRIX,
      zeros(24),
      u32(aac ? 3 : 2),
    );
    const tkhd = fbox(
      "tkhd",
      0,
      3,
      u32(0),
      u32(0),
      u32(1),
      zeros(4),
      u32(0),
      zeros(8),
      u16(0),
      u16(0),
      u16(0),
      zeros(2),
      MATRIX,
      u32(w << 16),
      u32(h << 16),
    );
    const mdhd = fbox("mdhd", 0, 0, u32(0), u32(0), u32(TIMESCALE), u32(0), u16(0x55c4), u16(0));
    const hdlr = fbox("hdlr", 0, 0, u32(0), enc.encode("vide"), zeros(12), enc.encode("Kerr ray tracer\0"));
    const vmhd = fbox("vmhd", 0, 1, zeros(8));
    const dinf = box("dinf", fbox("dref", 0, 0, u32(1), fbox("url ", 0, 1)));
    const avc1 = box(
      "avc1",
      zeros(6),
      u16(1),
      zeros(16),
      u16(w),
      u16(h),
      u32(0x480000),
      u32(0x480000),
      zeros(4),
      u16(1),
      zeros(32),
      u16(0x18),
      u16(0xffff),
      box("avcC", this.avcC),
    );
    const stbl = box(
      "stbl",
      fbox("stsd", 0, 0, u32(1), avc1),
      fbox("stts", 0, 0, u32(0)),
      fbox("stsc", 0, 0, u32(0)),
      fbox("stsz", 0, 0, u32(0), u32(0)),
      fbox("stco", 0, 0, u32(0)),
    );
    const minf = box("minf", vmhd, dinf, stbl);
    const trak = box("trak", tkhd, box("mdia", mdhd, hdlr, minf));
    const trex = (id: number) => fbox("trex", 0, 0, u32(id), u32(1), u32(0), u32(0), u32(0));
    const mvex = aac ? box("mvex", trex(1), trex(2)) : box("mvex", trex(1));
    const moov = aac ? box("moov", mvhd, trak, this.audioTrak(aac), mvex) : box("moov", mvhd, trak, mvex);
    try {
      await sink.write(ftyp);
      await sink.write(moov);
      await this.fragments(sink);
      return await sink.close("video/mp4");
    } catch (e) {
      await sink.abort();
      throw e;
    } finally {
      await this.spool.dispose();
    }
  }
}

// ------------------------------------------------------------------ WebM (Matroska)

/** An EBML element's size as a variable-length integer: the shortest that holds it (all ones is "unknown"). */
export function ebmlSize(n: number): Uint8Array {
  for (let len = 1; len <= 8; len++) {
    if (n < 2 ** (7 * len) - 1) {
      const out = new Uint8Array(len);
      let v = n;
      for (let i = len - 1; i >= 0; i--) {
        out[i] = v % 256;
        v = Math.floor(v / 256);
      }
      out[0]! |= 1 << (8 - len);
      return out;
    }
  }
  throw new Error(`EBML size too large: ${n}`);
}
/** An unsigned integer's big-endian bytes, `len` of them (else the fewest). */
function uint(n: number, len?: number): Uint8Array {
  let l = len ?? 1;
  if (len === undefined) while (n >= 2 ** (8 * l)) l++;
  const out = new Uint8Array(l);
  let v = n;
  for (let i = l - 1; i >= 0; i--) {
    out[i] = v % 256;
    v = Math.floor(v / 256);
  }
  return out;
}
const idBytes = (id: number) => uint(id);
/** An EBML element: its ID, its size, its payload. */
function ebml(id: number, ...payload: Uint8Array[]): Uint8Array {
  const body = concat(payload);
  return concat([idBytes(id), ebmlSize(body.length), body]);
}
const ebmlUint = (id: number, n: number, len?: number) => ebml(id, uint(n, len));
const ebmlString = (id: number, x: string) => ebml(id, enc.encode(x));
function ebmlFloat(id: number, x: number) {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setFloat64(0, x);
  return ebml(id, b);
}
const W = {
  EBML: 0x1a45dfa3,
  Segment: 0x18538067,
  SeekHead: 0x114d9b74,
  Seek: 0x4dbb,
  SeekID: 0x53ab,
  SeekPosition: 0x53ac,
  Info: 0x1549a966,
  Tracks: 0x1654ae6b,
  Cluster: 0x1f43b675,
  Cues: 0x1c53bb6b,
} as const;

/** One encoded frame for the WebM writer: its bytes, whether it is a key frame, its time [µs]. */
export interface WebmChunk {
  data: Uint8Array;
  key: boolean;
  timestampUs: number;
}

/**
 * The WebM writer: the encoded frames kept, the file built at the end (sizes known: no "unknown size" to patch) —
 * a cluster from each key frame (and every 30 s at most: a block's time is 16 bits of milliseconds from its
 * cluster's), the cues pointing at them.
 */
export class WebmWriter {
  private frames: WebmChunk[] = [];

  constructor(
    private width: number,
    private height: number,
    private fps: number,
    private codec: "V_VP9" | "V_VP8",
  ) {}

  add(c: WebmChunk) {
    this.frames.push({ data: c.data.slice(), key: c.key, timestampUs: c.timestampUs });
  }

  finish(): Blob {
    if (!this.frames.length) throw new Error("no frames to write");
    const ms = (us: number) => Math.round(us / 1000);
    const header = ebml(
      W.EBML,
      ebmlUint(0x4286, 1),
      ebmlUint(0x42f7, 1),
      ebmlUint(0x42f2, 4),
      ebmlUint(0x42f3, 8),
      ebmlString(0x4282, "webm"),
      ebmlUint(0x4287, 4),
      ebmlUint(0x4285, 2),
    );
    const frameMs = 1000 / this.fps;
    const info = ebml(
      W.Info,
      ebmlUint(0x2ad7b1, 1_000_000),
      ebmlString(0x4d80, "Kerr ray tracer"),
      ebmlString(0x5741, "Kerr ray tracer"),
      ebmlFloat(0x4489, ms(this.frames[this.frames.length - 1]!.timestampUs) + frameMs),
    );
    const tracks = ebml(
      W.Tracks,
      ebml(
        0xae,
        ebmlUint(0xd7, 1),
        ebmlUint(0x73c5, 1),
        ebmlUint(0x83, 1),
        ebmlUint(0x9c, 0),
        ebmlString(0x86, this.codec),
        ebmlUint(0x23e383, Math.round(1e9 / this.fps)),
        ebml(0xe0, ebmlUint(0xb0, this.width), ebmlUint(0xba, this.height)),
      ),
    );
    // the clusters
    const clusters: { time: number; bytes: Uint8Array }[] = [];
    let cur: { time: number; blocks: Uint8Array[] } | null = null;
    const close = () => cur && clusters.push({ time: cur.time, bytes: ebml(W.Cluster, ebmlUint(0xe7, cur.time), ...cur.blocks) });
    for (const f of this.frames) {
      const t = ms(f.timestampUs);
      if (!cur || f.key || t - cur.time > 30_000) {
        close();
        cur = { time: t, blocks: [] };
      }
      const rel = t - cur.time;
      const head = new Uint8Array([0x81, (rel >> 8) & 255, rel & 255, f.key ? 0x80 : 0]);
      cur.blocks.push(ebml(0xa3, head, f.data));
    }
    close();
    // (the seek head's size fixed — 8-byte positions — so the positions after it are known before it is written)
    const seekEntry = (id: number, pos: number) => ebml(W.Seek, ebml(W.SeekID, idBytes(id)), ebmlUint(W.SeekPosition, pos, 8));
    const seekLen = ebml(W.SeekHead, seekEntry(W.Info, 0), seekEntry(W.Tracks, 0), seekEntry(W.Cues, 0)).length;
    const infoAt = seekLen;
    const tracksAt = infoAt + info.length;
    let at = tracksAt + tracks.length;
    const cuePoints: Uint8Array[] = [];
    for (const c of clusters) {
      cuePoints.push(ebml(0xbb, ebmlUint(0xb3, c.time), ebml(0xb7, ebmlUint(0xf7, 1), ebmlUint(0xf1, at))));
      at += c.bytes.length;
    }
    const cues = ebml(W.Cues, ...cuePoints);
    const seekHead = ebml(W.SeekHead, seekEntry(W.Info, infoAt), seekEntry(W.Tracks, tracksAt), seekEntry(W.Cues, at));
    const segment = ebml(W.Segment, seekHead, info, tracks, ...clusters.map((c) => c.bytes), cues);
    return new Blob([header, segment] as BlobPart[], { type: "video/webm" });
  }
}

// ------------------------------------------------------------------ the encoder

/** The formats written: the file's container and its codec. */
export type VideoFormat = "mp4" | "webm";
export const VIDEO_EXT: Record<VideoFormat, string> = { mp4: "mp4", webm: "webm" };

/** A film's rate (PLAN-RENDU-VIDEO-AAA RV4, 5 Dec 2026): bits per pixel and frame (a bitrate by the size and the rate: 0.25, the old
 *  default, held for the live capture and the e2e), or H.264's constant quantizer (0–51, lower finer: each frame its quality, its
 *  bits as it needs — WebCodecs' `bitrateMode: "quantizer"`, where this browser has it) */
export type VideoRate = { bpp: number } | { qp: number };

/** The Studio's rates (Rendu › Vidéo « Débit »): bits per pixel, or a constant quantizer */
export const VIDEO_RATES: Record<string, VideoRate> = {
  standard: { bpp: 0.25 },
  high: { bpp: 0.5 },
  higher: { bpp: 1 },
  // (14: measured, 5 Dec 2026, studio-rv4b 1280×720 from the F-35's cockpit over Chamonix on this M1 Max, luma PSNR of frames
  // 0 / 36 / 71 — 18: 10.1 Mb/s, 44.6 / 43.7 / 43.7 dB (0.5 bit per pixel, as many bits, starves its first frame: 41.6–43.0);
  // 14: 20.4 Mb/s, 47.8 / 46.4 / 47.0; 10: 36.1 Mb/s, 51.0 / 49.4 / 49.6 — 1.8× the bits for 3 dB past what is seen)
  constant: { qp: 14 },
};

/** The encoder (H.264 into an Mp4Writer, VP9 or VP8 into a WebmWriter). Frames are RGBA8 pixel buffers. */
export class VideoWriter {
  private encoder: VideoEncoder;
  private mp4: Mp4Writer | null = null;
  private webm: WebmWriter | null = null;
  private index = 0;
  private error: Error | null = null;
  /** H.264's quantizer for each frame (a constant-quality film), null: by bitrate */
  private qp: number | null = null;

  /**
   * The encoder's configuration for a size and a rate: the format asked if this browser encodes it there, else
   * the other one (null: neither). Its format with it, and the rate it took (`rate` asked as a quantizer where this browser has no
   * quantizer mode: the bitrate of 1 bit per pixel in its place).
   */
  static async supported(width: number, height: number, fps: number, prefer: VideoFormat = "mp4", rate: VideoRate = { bpp: 0.25 }) {
    if (typeof VideoEncoder === "undefined") return null;
    const fallback = "qp" in rate ? 1 : rate.bpp;
    const bitrate = VideoWriter.bitrate(width, height, fps, fallback);
    const avc = (codec: string): VideoEncoderConfig => ({ codec, width, height, framerate: fps, bitrate, avc: { format: "avc" } });
    const tries: Record<VideoFormat, VideoEncoderConfig[]> = {
      mp4: [
        // (a constant quantizer first when asked — H.264 only)
        ...("qp" in rate
          ? ["avc1.640034", "avc1.640033"].map((codec) => {
              const { bitrate: _, ...c } = avc(codec);
              return { ...c, bitrateMode: "quantizer" as VideoEncoderBitrateMode };
            })
          : []),
        ...["avc1.640034", "avc1.640033", "avc1.640028"].map(avc),
      ],
      webm: ["vp09.00.41.08", "vp09.00.10.08", "vp8"].map((codec) => ({ codec, width, height, framerate: fps, bitrate })),
    };
    for (const format of prefer === "mp4" ? (["mp4", "webm"] as const) : (["webm", "mp4"] as const))
      for (const cfg of tries[format]) {
        try {
          if ((await VideoEncoder.isConfigSupported(cfg)).supported) {
            const q = cfg.bitrateMode === "quantizer" && "qp" in rate;
            return { ...cfg, format, rate: (q ? rate : { bpp: fallback }) as VideoRate };
          }
        } catch {
          // try the next profile, level or codec
        }
      }
    return null;
  }

  /** `bpp` bits per pixel per frame (default 0.25: visually lossless for smooth, noise-free renders), within 4 and 200 Mb/s (H.264
   *  level 5.2's High profile: 240) */
  static bitrate(width: number, height: number, fps: number, bpp = 0.25) {
    return Math.round(Math.min(200e6, Math.max(4e6, bpp * width * height * fps)));
  }

  readonly format: VideoFormat;
  readonly rate: VideoRate;

  constructor(
    cfg: VideoEncoderConfig & { format?: VideoFormat; rate?: VideoRate },
    private fps: number,
    /** RV4: where an MP4's picture waits for the file (video-file.ts: a file of the browser's own — the memory bounded) */
    spool?: ByteSpool,
  ) {
    const { format = "mp4", rate, ...config } = cfg;
    this.format = format;
    this.rate = rate ?? { bpp: config.bitrate ? config.bitrate / (cfg.width * cfg.height * fps) : 0.25 };
    if (config.bitrateMode === "quantizer" && rate && "qp" in rate) this.qp = Math.max(0, Math.min(51, Math.round(rate.qp)));
    if (format === "mp4") this.mp4 = new Mp4Writer(cfg.width, cfg.height, fps, spool);
    else this.webm = new WebmWriter(cfg.width, cfg.height, fps, cfg.codec.startsWith("vp8") ? "V_VP8" : "V_VP9");
    this.encoder = new VideoEncoder({
      output: (chunk, meta) => {
        if (this.mp4) this.mp4.add(chunk, meta);
        else {
          const data = new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          this.webm!.add({ data, key: chunk.type === "key", timestampUs: chunk.timestamp });
        }
      },
      error: (e) => (this.error = e as Error),
    });
    this.encoder.configure(config);
  }

  async addFrame(rgba: Uint8Array, width: number, height: number) {
    if (this.error) throw this.error;
    const frame = new VideoFrame(rgba, {
      format: "RGBA",
      codedWidth: width,
      codedHeight: height,
      timestamp: Math.round((this.index * 1e6) / this.fps),
      duration: Math.round(1e6 / this.fps),
    });
    try {
      this.encoder.encode(frame, this.options());
    } finally {
      frame.close();
    }
    this.index++;
    await this.drain();
  }

  /** a frame's encoding options: a key frame every 2 s; its quantizer in a constant-quality film */
  private options(): VideoEncoderEncodeOptions {
    const keyFrame = this.index % Math.round(2 * this.fps) === 0;
    return this.qp === null ? { keyFrame } : ({ keyFrame, avc: { quantizer: this.qp } } as VideoEncoderEncodeOptions);
  }

  /** the encoder's queue kept short, and the spool's writes caught up (memory) */
  private async drain() {
    while (this.encoder.encodeQueueSize > 4 || (this.mp4?.pendingBytes ?? 0) > 64 << 20) await new Promise((r) => setTimeout(r, 5));
  }

  /** the picture's encoded bytes so far (an MP4's) */
  get videoBytes() {
    return this.mp4?.videoBytes ?? 0;
  }

  /** A frame from a canvas (the Studio's composed image, PLAN-RENDU-VIDEO-AAA RV2) at the writer's size. */
  async addImage(image: OffscreenCanvas | HTMLCanvasElement | ImageBitmap) {
    if (this.error) throw this.error;
    const frame = new VideoFrame(image, {
      timestamp: Math.round((this.index * 1e6) / this.fps),
      duration: Math.round(1e6 / this.fps),
    });
    try {
      this.encoder.encode(frame, this.options());
    } finally {
      frame.close();
    }
    this.index++;
    await this.drain();
  }

  /** A film's sound (PLAN-RENDU-VIDEO-AAA RV4) encoded to AAC-LC by WebCodecs and written as the MP4's second track, from 0 s — given
   *  before `finish`. The WebM gets none (its writer has one track): its reason thrown. What was written: its length, its first
   *  packet's time [µs] (the encoder's priming, when it states one), its codec and bitrate. */
  async addSound(buf: AudioBuffer, bitrate = 192_000) {
    if (!this.mp4) throw new Error("the sound is written into MP4 films only (WebM: none)");
    if (typeof AudioEncoder === "undefined") throw new Error("this browser has no AudioEncoder");
    const channels = Math.min(2, buf.numberOfChannels);
    const cfg: AudioEncoderConfig = { codec: "mp4a.40.2", sampleRate: buf.sampleRate, numberOfChannels: channels, bitrate };
    if (!(await AudioEncoder.isConfigSupported(cfg)).supported) throw new Error(`this browser cannot encode AAC at ${buf.sampleRate} Hz`);
    const mp4 = this.mp4;
    let err: Error | null = null;
    let first: number | null = null;
    let asc: Uint8Array | null = null;
    const ae = new AudioEncoder({
      output: (chunk, meta) => {
        const d = meta?.decoderConfig?.description;
        if (d && !asc) {
          asc = ArrayBuffer.isView(d)
            ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice()
            : new Uint8Array(d as ArrayBuffer).slice();
          mp4.setAudio({ asc, sampleRate: buf.sampleRate, channels, bitrate, priming: AAC_PRIMING });
        }
        if (first === null) first = chunk.timestamp;
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        mp4.addAudio(data);
      },
      error: (e) => (err = e as Error),
    });
    try {
      ae.configure(cfg);
      const step = 4800; // (0.1 s at 48 kHz)
      const planes = [...Array(channels)].map((_, c) => buf.getChannelData(c));
      for (let at = 0; at < buf.length; at += step) {
        const n = Math.min(step, buf.length - at);
        const data = new Float32Array(n * channels);
        planes.forEach((p, c) => data.set(p.subarray(at, at + n), c * n));
        const ad = new AudioData({
          format: "f32-planar",
          sampleRate: buf.sampleRate,
          numberOfFrames: n,
          numberOfChannels: channels,
          timestamp: Math.round((at / buf.sampleRate) * 1e6),
          data,
        });
        try {
          ae.encode(ad);
        } finally {
          ad.close();
        }
        while (ae.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 2));
      }
      await ae.flush();
      if (err) throw err;
      if (!asc) throw new Error("no AAC configuration from the encoder");
    } finally {
      if (ae.state !== "closed") ae.close();
    }
    return { seconds: mp4.audioSeconds, firstUs: first as number | null, codec: cfg.codec, bitrate };
  }

  /** Release native codec resources on success, cancellation, or a failed render. */
  close() {
    if (this.encoder.state !== "closed") this.encoder.close();
    void this.mp4?.dispose();
  }

  /** The film's file, put together into `sink` (default the memory): its Blob — a File on disk for a file's sink. A WebM is made in
   *  memory, then written there. */
  async finish(sink?: FilmSink): Promise<Blob> {
    try {
      await this.encoder.flush();
      if (this.error) throw this.error;
      if (this.mp4) return await this.mp4.finish(sink);
      const blob = this.webm!.finish();
      if (!sink) return blob;
      await sink.write(new Uint8Array(await blob.arrayBuffer()));
      return await sink.close("video/webm");
    } finally {
      this.close();
    }
  }
}
