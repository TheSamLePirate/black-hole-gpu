// A Web Audio graph without sound (docs/VERIFICATION-FORMELLE.md §4): the nodes, their connections, their parameters' goals, the
// sources' lives on a clock moved by hand — what the game's sound engine builds, readable: where each source goes, what gain each
// bus is set to. The engine runs unchanged on it. With the page's few pieces the sound needs: timers on the same clock, the browser's
// speech, the recordings' fetch.

type Out = FakeNode | FakeParam;

export class FakeParam {
  /** where it is going: the last value asked */
  goal: number;
  /** the automations asked since the last cancelled: Chrome keeps them all while nothing runs the node */
  queued = 0;
  constructor(
    readonly owner: FakeNode,
    v: number,
    readonly minValue = -3.4e38,
    readonly maxValue = 3.4e38,
  ) {
    this.goal = v;
  }
  get value() {
    return this.goal;
  }
  set value(v: number) {
    // (Chrome: an automation too, at the current time)
    this.goal = v;
    this.queued++;
  }
  private to(v: number) {
    if (!Number.isFinite(v)) throw new TypeError("non-finite value for an AudioParam");
    this.goal = v;
    this.queued++;
    return this;
  }
  setValueAtTime(v: number, _t: number) {
    return this.to(v);
  }
  setTargetAtTime(v: number, _t: number, _tau: number) {
    return this.to(v);
  }
  linearRampToValueAtTime(v: number, _t: number) {
    return this.to(v);
  }
  exponentialRampToValueAtTime(v: number, _t: number) {
    if (v === 0) throw new RangeError("an exponential ramp to 0");
    return this.to(v);
  }
  setValueCurveAtTime(c: ArrayLike<number>, _t: number, _d: number) {
    return this.to(c[c.length - 1]!);
  }
  cancelScheduledValues(_t: number) {
    this.queued = 0;
    return this;
  }
  cancelAndHoldAtTime(_t: number) {
    return this;
  }
}

const PARAMS: Record<string, Record<string, number>> = {
  Gain: { gain: 1 },
  Oscillator: { frequency: 440, detune: 0 },
  AudioBufferSource: { playbackRate: 1, detune: 0 },
  BiquadFilter: { frequency: 350, detune: 0, Q: 1, gain: 0 },
  Panner: { positionX: 0, positionY: 0, positionZ: 0, orientationX: 1, orientationY: 0, orientationZ: 0 },
  StereoPanner: { pan: 0 },
  Delay: { delayTime: 0 },
  DynamicsCompressor: { threshold: -24, knee: 30, ratio: 12, attack: 0.003, release: 0.25 },
  AudioWorklet: {},
  ConstantSource: { offset: 1 },
};

export class FakeNode {
  readonly outs = new Set<Out>();
  constructor(
    readonly context: FakeContext,
    readonly kind: string,
    o: Record<string, unknown> = {},
  ) {
    for (const [k, v] of Object.entries(PARAMS[kind] ?? {}))
      (this as Record<string, unknown>)[k] = new FakeParam(this, typeof o[k] === "number" ? (o[k] as number) : v);
    for (const [k, v] of Object.entries(o)) if (!(k in (PARAMS[kind] ?? {}))) (this as Record<string, unknown>)[k] = v;
    context.made++;
  }
  connect(to: Out): Out {
    this.outs.add(to);
    this.context.version++;
    return to;
  }
  disconnect(to?: Out) {
    if (to) this.outs.delete(to);
    else this.outs.clear();
    this.context.version++;
  }
}

/** A source: started, stopped or over; its end told on the clock. */
export class FakeSource extends FakeNode {
  startAt = Number.NaN;
  stopAt = Number.POSITIVE_INFINITY;
  over = false;
  onended: (() => void) | null = null;
  private heard: (() => void)[] = [];
  addEventListener(_ev: "ended", f: () => void) {
    this.heard.push(f);
  }
  end() {
    this.over = true;
    this.onended?.();
    for (const f of this.heard) f();
  }
  start(at = 0) {
    if (!Number.isNaN(this.startAt)) throw new Error("a source started twice");
    this.startAt = Math.max(at, this.context.currentTime);
    const S = this as unknown as { buffer?: { duration: number }; loop?: boolean };
    if (this.kind === "AudioBufferSource" && !S.loop) this.stopAt = this.startAt + (S.buffer?.duration ?? 0);
    this.context.sources.push(this);
    this.context.started++;
  }
  stop(at = 0) {
    if (Number.isNaN(this.startAt)) throw new Error("a source stopped before its start");
    this.stopAt = Math.min(this.stopAt, Math.max(at, this.context.currentTime));
  }
  setPeriodicWave() {}
}

const buffer = (channels: number, length: number, sampleRate: number) => {
  const data = Array.from({ length: channels }, () => new Float32Array(length));
  return {
    numberOfChannels: channels,
    length,
    sampleRate,
    duration: length / sampleRate,
    getChannelData: (c: number) => data[c]!,
    copyToChannel: (d: Float32Array, c: number) => data[c]!.set(d.subarray(0, length)),
  };
};

export class FakeContext {
  /** (low: the noises the engine makes are short) */
  readonly sampleRate = 3000;
  readonly baseLatency = 0;
  readonly outputLatency = 0;
  currentTime = 0;
  state: "running" | "suspended" | "closed" = "running";
  sources: FakeSource[] = [];
  /** the topology's changes, the nodes made, the sources started so far */
  version = 0;
  made = 0;
  started = 0;
  readonly destination = new FakeNode(this, "Destination");
  readonly listener = {};
  readonly audioWorklet = { addModule: async () => {} };

  resume = async () => {
    if (this.state !== "closed") this.state = "running";
  };
  suspend = async () => {
    if (this.state !== "closed") this.state = "suspended";
  };
  close = async () => {
    this.state = "closed";
  };
  createBuffer = buffer;
  decodeAudioData = async () => buffer(1, 3000, 3000);
  createPeriodicWave = () => ({});
  createGain = () => new FakeNode(this, "Gain");
  createBiquadFilter = () => new FakeNode(this, "BiquadFilter");
  createOscillator = () => new FakeSource(this, "Oscillator");
  createBufferSource = () => new FakeSource(this, "AudioBufferSource");
  createConvolver = () => new FakeNode(this, "Convolver");
  createChannelSplitter = () => new FakeNode(this, "ChannelSplitter");
  createDynamicsCompressor = () => new FakeNode(this, "DynamicsCompressor");
  createStereoPanner = () => new FakeNode(this, "StereoPanner");
  createMediaStreamSource = () => new FakeSource(this, "MediaStream");
  createAnalyser = () =>
    Object.assign(new FakeNode(this, "Analyser"), {
      fftSize: 2048,
      getFloatTimeDomainData: (d: Float32Array) => d.fill(0),
      getFloatFrequencyData: (d: Float32Array) => d.fill(-100),
    });

  /** The clock moved on (running): the sources over told. */
  advance(s: number) {
    if (this.state !== "running") return;
    this.currentTime += s;
    const done = this.sources.filter((x) => x.stopAt <= this.currentTime);
    if (!done.length) return;
    this.sources = this.sources.filter((x) => x.stopAt > this.currentTime);
    for (const x of done) x.end();
  }

  /** The nodes a node's sound reaches, going through none of `not`. */
  reach(from: FakeNode, not: ReadonlySet<FakeNode> = new Set()): Set<FakeNode> {
    const seen = new Set<FakeNode>([from]);
    const todo = [from];
    while (todo.length) {
      for (const o of todo.pop()!.outs) {
        const n = o instanceof FakeParam ? o.owner : o;
        if (seen.has(n) || not.has(n)) continue;
        seen.add(n);
        todo.push(n);
      }
    }
    return seen;
  }
}

/** The page's pieces the sound uses, on one clock. */
export class FakePage {
  /** the wall's clock [ms] */
  now = 1000;
  ctxs: FakeContext[] = [];
  hidden = false;
  private timers: { id: number; at: number; f: () => void }[] = [];
  private nextId = 1;
  /** the browser's speech being said */
  utter: { volume: number; until: number; onend: (() => void) | null; onerror: (() => void) | null } | null = null;
  private listeners = new Map<string, (() => void)[]>();
  private kept = new Map<string, PropertyDescriptor | undefined>();

  /** Stands in for the page: the globals replaced, given back by leave(). */
  enter() {
    const page = this;
    const node = (kind: string, src = false) =>
      class extends (src ? FakeSource : FakeNode) {
        constructor(ctx: FakeContext, o: Record<string, unknown> = {}) {
          super(ctx, kind, o);
        }
      };
    const set = (k: string, v: unknown) => {
      this.kept.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
      Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
    };
    set(
      "AudioContext",
      class extends FakeContext {
        constructor() {
          super();
          page.ctxs.push(this);
        }
      },
    );
    for (const k of [
      "Gain",
      "BiquadFilter",
      "Panner",
      "StereoPanner",
      "Delay",
      "DynamicsCompressor",
      "WaveShaper",
      "Convolver",
      "ChannelMerger",
    ])
      set(`${k}Node`, node(k));
    set("OscillatorNode", node("Oscillator", true));
    set("AudioBufferSourceNode", node("AudioBufferSource", true));
    set(
      "AnalyserNode",
      class extends FakeNode {
        fftSize = 2048;
        constructor(ctx: FakeContext) {
          super(ctx, "Analyser");
        }
        getFloatTimeDomainData(d: Float32Array) {
          d.fill(0);
        }
      },
    );
    set(
      "AudioWorkletNode",
      class extends FakeNode {
        parameters = new Map(["throttle", "air", "pitch"].map((k) => [k, new FakeParam(this, 0)]));
        constructor(ctx: FakeContext) {
          super(ctx, "AudioWorklet");
        }
      },
    );
    set("document", {
      documentElement: {},
      get hidden() {
        return page.hidden;
      },
      addEventListener: (ev: string, f: () => void) => page.on(ev, f),
    });
    set("addEventListener", (ev: string, f: () => void) => page.on(ev, f));
    set("location", { href: "http://localhost/", search: "" });
    set("setTimeout", (f: () => void, ms = 0) => {
      const id = this.nextId++;
      this.timers.push({ id, at: this.now + ms, f });
      return id;
    });
    set("clearTimeout", (id: number) => {
      this.timers = this.timers.filter((x) => x.id !== id);
    });
    set("fetch", async () => new Response(new ArrayBuffer(8)));
    set(
      "SpeechSynthesisUtterance",
      class {
        volume = 1;
        onend = null;
        onerror = null;
        constructor(readonly text: string) {}
      },
    );
    set("speechSynthesis", {
      getVoices: () => [],
      speak: (u: NonNullable<FakePage["utter"]>) => {
        u.until = page.now + 2000;
        page.utter = u;
      },
      cancel: () => {
        const u = page.utter;
        page.utter = null;
        u?.onend?.();
      },
    });
    // (the on-board computer's: a real one, never closed, keeps its whole runtime alive — world after world)
    set(
      "BroadcastChannel",
      class {
        onmessage = null;
        postMessage() {}
        addEventListener() {}
        removeEventListener() {}
        close() {}
      },
    );
    set("performance", { now: () => page.now });
    // (the noises, the creaks: the same every time)
    let seed = 7;
    this.kept.set("random", Object.getOwnPropertyDescriptor(Math, "random"));
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  }

  leave() {
    for (const [k, d] of this.kept) {
      const on = k === "random" ? Math : globalThis;
      if (d) Object.defineProperty(on, k, d);
      else delete (on as unknown as Record<string, unknown>)[k];
    }
    this.kept.clear();
  }

  private base: Map<string, (() => void)[]> | null = null;

  /** A new world on the same page: the last one's contexts, timers and listeners let go — kept, each held its whole graph, and
   *  thousands of worlds held gigabytes (23 Dec 2026: the CI's machine killed the suite). What the modules listen to as they
   *  load stays: all that listened at the first call. */
  reset() {
    this.base ??= new Map(this.listeners);
    this.listeners = new Map(this.base);
    this.timers = [];
    this.ctxs = [];
    this.utter = null;
  }

  private on(ev: string, f: () => void) {
    this.listeners.set(ev, [...(this.listeners.get(ev) ?? []), f]);
  }
  fire(ev: string) {
    for (const f of this.listeners.get(ev) ?? []) f();
  }

  /** `s` seconds on: the audio's clock, the timers due, the speech's end. */
  advance(s: number) {
    this.now += s * 1000;
    for (const c of this.ctxs) c.advance(s);
    const due = this.timers.filter((x) => x.at <= this.now);
    this.timers = this.timers.filter((x) => x.at > this.now);
    for (const x of due) x.f();
    const u = this.utter;
    if (u && this.now >= u.until) {
      this.utter = null;
      u.onend?.();
    }
  }
}
