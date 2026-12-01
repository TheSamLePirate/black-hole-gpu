// The tests' film director (Sam, 1 Dec 2026: « les e2e temps réel, rends les cinématiques en créant des beaux plans caméra — full
// cinematic, mode réalisateur, plans sélectionnés sur les événements »). A flight flown in real time — an e2e, a flight-lab scenario
// flown with --realtime — is filmed with the game's own cameras, as a director cuts a broadcast:
//   - the craft flown: the Director view (cine/brain.ts — `shipMount: "director"`, its shot: chase, orbit, pass, tracking) or one of its
//     mounts (cockpit, chase, the orbit about it — `around`, its yaw, pitch, distance);
//   - another craft — a wingman, a member of the air fleet (`wing:k`), an airliner (`trf:…`) —: the free camera on it, its subject's
//     views (camera/subjectcam.ts: chase, aboard, tower, around).
// Each event the test announces (`cue`) cuts to its sequence of shots — the fleet formed (the establishing shot, wide, from behind and
// above), a craft joining (on it, then the whole flight), a take-over (the member about to be taken, the new cockpit, a fly-by, the
// craft left), a touchdown, a loss —; between them, a playlist of shots held 7–12 s, varied. Every cut said in the log; the film
// recorded (DevTools' screencast, the frames as they come) and made an .mp4 by ffmpeg when there is one.
// The page's state is not the director's to change: placing the pilot back aboard (`aboard()`) before any action that moves his craft.
// The film is the real-time raster image (Sam, 1 Dec 2026: « s'assurer de la faire en raster temps réel »): the page's own frames as
// it draws them live — never `__bh.render`'s traced stills —, `earthPipeline` set to "raster" when it starts, the pipeline actually
// drawing (`renderer.earthPipelineNow`) read at each cut and kept with it (cuts.json); a cut drawn otherwise is said.

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

/** What the director needs of the page: its JS, and its DevTools for the film (optional). */
export interface DirectorPage {
  js<T = unknown>(expr: string): Promise<T>;
  cdp?: {
    send<T = unknown>(method: string, params?: Record<string, unknown>, timeoutS?: number): Promise<T>;
    on(method: string, fn: (params: Record<string, unknown>, sessionId?: string) => void): () => void;
  };
}

export type CineShot = "chase" | "orbit" | "pass" | "tracking" | "auto";
/** A shot: the craft flown by one of its views, or another craft by the free camera. `hold` [s]. */
export type Shot =
  | { kind: "own"; mount: "director"; cine: CineShot; hold: number; label: string }
  | { kind: "own"; mount: "cockpit" | "chase"; hold: number; label: string }
  | { kind: "own"; mount: "around"; yaw: number; pitch: number; dist: number; hold: number; label: string }
  | {
      kind: "subject";
      target: string;
      view: "chase" | "aboard" | "tower" | "around";
      yaw?: number;
      pitch?: number;
      zoom?: number;
      hold: number;
      label: string;
    }
  /** from the pilot's seat, his look locked on another craft (the game's C — `lookAt` — on its target) and the lens drawn in (Sam, 1 Dec
   *  2026: « la vue cockpit avec le regard vers l'objectif et le zoom ») — its field [°] */
  | { kind: "look"; target: string; fov: number; hold: number; label: string };

/** The events a flight announces. */
export type CineEvent =
  | { kind: "start" }
  | { kind: "formed" }
  | { kind: "join"; target: string }
  | { kind: "before-takeover"; target: string }
  | { kind: "takeover"; left: string }
  | { kind: "landed" }
  | { kind: "lost"; target?: string }
  | { kind: "end" };

export interface DirectorOptions {
  /** the subject's size [m] — the formation's span: the wide shots' distance */
  span?: number;
  /** where the film goes (a folder: frames, then film.mp4); none: not recorded */
  filmDir?: string;
  log?(text: string): void;
}

const now = () => performance.now() / 1000;

/** The look and lens a « look » shot set, given back — the field the page had, the look free, its target — before any other view. */
const UNLOOK = `if (window.__filmLook) { const vc = __bh.camera.viewController(); vc.setLookAt(false); __bh.camera.setFov(window.__filmLook.fov);
  __bh.settings.target = vc.s.target = window.__filmLook.target; window.__filmLook = null; }`;

export class Director {
  /** the shots queued by the last event, then the playlist's */
  private queue: Shot[] = [];
  private current: Shot | null = null;
  private since = 0;
  private n = 0;
  /** the members to film between events (`wing:k`) */
  members: string[] = [];
  readonly cuts: { t: number; label: string; why: string; pipeline: string | null }[] = [];
  private t0 = now();
  private film: { dir: string; frames: { file: string; t: number }[]; off: () => void } | null = null;

  constructor(
    readonly page: DirectorPage,
    readonly o: DirectorOptions = {},
  ) {}

  private say(s: string) {
    this.o.log?.(s);
  }

  /** The wide shot's distance for the formation [m]. */
  private wide(k = 2.6) {
    return Math.max(120, (this.o.span ?? 120) * k);
  }

  /** The sequence an event cuts to. */
  shotsFor(e: CineEvent): Shot[] {
    switch (e.kind) {
      case "start":
        return [
          {
            kind: "own",
            mount: "around",
            yaw: 150,
            pitch: 16,
            dist: this.wide(3),
            hold: 7,
            label: "establishing — the flight from behind and above",
          },
          { kind: "own", mount: "director", cine: "orbit", hold: 9, label: "director: orbit" },
        ];
      case "formed":
        return [
          { kind: "own", mount: "around", yaw: 200, pitch: 10, dist: this.wide(), hold: 8, label: "the formation held, from the side" },
          { kind: "own", mount: "director", cine: "pass", hold: 9, label: "director: fly-by" },
        ];
      case "join":
        return [
          { kind: "look", target: e.target, fov: 28, hold: 5, label: `${e.target} joining — from the cockpit, the lens on it` },
          { kind: "subject", target: e.target, view: "chase", zoom: 1, hold: 6, label: `${e.target} joining — behind it` },
          { kind: "own", mount: "around", yaw: 170, pitch: 20, dist: this.wide(), hold: 7, label: "the flight, the newcomer in its place" },
        ];
      case "before-takeover":
        return [
          { kind: "look", target: e.target, fov: 20, hold: 4, label: `${e.target} — from the cockpit, zoomed on it` },
          {
            kind: "subject",
            target: e.target,
            view: "around",
            yaw: 35,
            pitch: 8,
            zoom: 1.2,
            hold: 5,
            label: `${e.target} — about to be taken over`,
          },
        ];
      case "takeover":
        return [
          { kind: "own", mount: "cockpit", hold: 4, label: "the new craft — its cockpit" },
          { kind: "look", target: e.left, fov: 30, hold: 5, label: `${e.left} — the craft left, from the new cockpit` },
          { kind: "own", mount: "director", cine: "pass", hold: 8, label: "director: fly-by of the craft taken" },
          {
            kind: "subject",
            target: e.left,
            view: "around",
            yaw: 200,
            pitch: 10,
            zoom: 1.2,
            hold: 6,
            label: `${e.left} — the craft left, flown on by the AI`,
          },
          { kind: "own", mount: "around", yaw: 140, pitch: 14, dist: this.wide(), hold: 7, label: "the flight again" },
        ];
      case "landed":
        return [{ kind: "own", mount: "director", cine: "tracking", hold: 10, label: "director: tracking the rollout" }];
      case "lost":
        return e.target
          ? [{ kind: "subject", target: e.target, view: "around", yaw: 160, pitch: 15, zoom: 2, hold: 8, label: `${e.target} — lost` }]
          : [{ kind: "own", mount: "director", cine: "tracking", hold: 8, label: "director: the loss, from afar" }];
      case "end":
        return [
          { kind: "own", mount: "around", yaw: 160, pitch: 22, dist: this.wide(3.5), hold: 6, label: "closing — the flight pulls away" },
        ];
    }
  }

  /** Between events: the director's own, a member, the flight wide, the chase — in turn, held 7–12 s. */
  private playlist(): Shot {
    const k = this.n++;
    const hold = 7 + ((k * 0.618034) % 1) * 5;
    const m = this.members.length ? this.members[k % this.members.length]! : null;
    const list: Shot[] = [
      { kind: "own", mount: "director", cine: "auto", hold, label: "director: its own choice" },
      ...(m ? [{ kind: "subject" as const, target: m, view: "chase" as const, zoom: 1, hold, label: `${m} — behind it` }] : []),
      ...(m ? [{ kind: "look" as const, target: m, fov: 24, hold, label: `${m} — from the cockpit, the lens on it` }] : []),
      {
        kind: "own",
        mount: "around",
        yaw: 120 + ((k * 47) % 120),
        pitch: 8 + ((k * 13) % 20),
        dist: this.wide(),
        hold,
        label: "the flight, wide",
      },
      { kind: "own", mount: "chase", hold, label: "the chase" },
    ];
    return list[k % list.length]!;
  }

  /** An event: its shots now (the queue's rest dropped). */
  async cue(e: CineEvent) {
    this.queue = this.shotsFor(e);
    this.say(`🎬 ${e.kind}${"target" in e && e.target ? ` ${e.target}` : ""}${"left" in e ? ` (left: ${e.left})` : ""}`);
    await this.next(e.kind);
  }

  /** The clock's turn (called each second or so): the shot held its time — the next. */
  async tick() {
    if (!this.current || now() - this.since >= this.current.hold) await this.next("its time");
  }

  private async next(why: string) {
    let s = this.queue.shift() ?? this.playlist();
    // (a look from the cockpit only where its windows look — Sam, 1 Dec 2026: « qu'on regarde seulement par les fenêtres en A320 » —:
    // a craft behind or above the airliner's windscreen and side windows is filmed from outside instead)
    if (s.kind === "look" && !(await this.seenThroughWindows(s.target))) {
      this.say(`🎬 ${s.target} not in the cockpit's windows — from outside instead`);
      s = {
        kind: "subject",
        target: s.target,
        view: "around",
        yaw: 30,
        pitch: 8,
        zoom: 1.2,
        hold: s.hold,
        label: `${s.target} — from outside (not in the windows)`,
      };
    }
    await this.apply(s).catch((e) => this.say(`🎬 shot failed (${s.label}): ${e}`));
    this.current = s;
    this.since = now();
    const pipeline = await this.pipeline();
    this.cuts.push({ t: Math.round((now() - this.t0) * 10) / 10, label: s.label, why, pipeline });
    this.say(`🎬 cut → ${s.label}${pipeline && pipeline !== "raster" ? ` ⚠ drawn ${pipeline}, not raster` : ""}`);
  }

  /** Whether the craft `target` (`wing:k`) lies in the pilot's windows: its bearing and elevation on his craft's own axes within his
   *  cockpit's glass — the A320's windscreen and side windows (±115°, −12° … +18°), the F-35's bubble canopy (±150°, −20° … +80°). */
  seenThroughWindows(target: string) {
    return this.page
      .js<boolean>(`(() => {
        const o = __bh.camera.netOwn(), k = Number(${JSON.stringify(target)}.replace(/^wing:/, ""));
        const w = __bh.camera.wing?.list.find((x) => x.k === k);
        if (!o || !w) return false;
        const d = [0, 1, 2].map((i) => w.jet.p[i] - o.p[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        const f = dot(d, o.fwd), r = dot(d, o.right), u = dot(d, o.up);
        const az = Math.abs(Math.atan2(r, f)) * 180 / Math.PI, el = Math.atan2(u, Math.hypot(f, r)) * 180 / Math.PI;
        return __bh.fleet.active === "a320" ? az <= 115 && el >= -12 && el <= 18 : az <= 150 && el >= -20 && el <= 80;
      })()`)
      .catch(() => false);
  }

  /** The near Earth's pipeline drawing now ("raster" | "trace"; null: not known). */
  private pipeline() {
    return this.page
      .js<string | null>(`(() => { try { return String(__bh.renderer.earthPipelineNow(__bh.settings)); } catch { return null; } })()`)
      .catch(() => null);
  }

  /** The pilot's own view, before an action that moves his craft (a take-over, a placing): his look and lens given back too. */
  async aboard() {
    await this.page.js(`(() => { if (__bh.camera.spectating) __bh.spectate(false); ${UNLOOK} return true; })()`);
  }

  private apply(s: Shot) {
    if (s.kind === "look")
      return this.page.js(`(() => {
        if (__bh.camera.spectating) __bh.spectate(false);
        const vc = __bh.camera.viewController();
        window.__filmLook ??= { fov: __bh.settings.fov, target: vc.s.target };
        __bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset();
        __bh.settings.target = vc.s.target = ${JSON.stringify(s.target)}; vc.setLookAt(true); __bh.camera.setFov(${s.fov});
        return true; })()`);
    if (s.kind === "subject")
      return this.page.js(`(() => { ${UNLOOK}
        __bh.spectate(true); const vc = __bh.camera.viewController();
        __bh.settings.target = vc.s.target = ${JSON.stringify(s.target)}; __bh.settings.subjectView = vc.s.subjectView = ${JSON.stringify(s.view)};
        __bh.camera.setSpectatorFollow?.(false);
        vc.subject.yaw = ${s.yaw ?? 0}; vc.subject.pitch = ${s.pitch ?? 0}; vc.subject.zoom = ${s.zoom ?? 1};
        return true; })()`);
    const extra =
      s.mount === "director"
        ? `__bh.settings.cineShot = ${JSON.stringify(s.cine)};`
        : s.mount === "around"
          ? `Object.assign(__bh.camera.outside, { yaw: ${s.yaw}, pitch: ${s.pitch}, dist: ${s.dist} });`
          : "";
    // (the mount set as the game sets it, its look reset; the outside view's angles after the reset)
    return this.page.js(`(() => { ${UNLOOK}
      if (__bh.camera.spectating) __bh.spectate(false);
      __bh.settings.shipMount = ${JSON.stringify(s.mount)}; __bh.refresh(); __bh.camera.viewReset();
      ${extra} return true; })()`);
  }

  /** The film started: each frame the page draws, as DevTools gives it (JPEG), kept with its time. */
  async record() {
    const dir = this.o.filmDir;
    const cdp = this.page.cdp;
    if (!dir || !cdp || this.film) return;
    rmSync(join(dir, "frames"), { recursive: true, force: true });
    mkdirSync(join(dir, "frames"), { recursive: true });
    const frames: { file: string; t: number }[] = [];
    const off = cdp.on("Page.screencastFrame", (p) => {
      const n = String(frames.length).padStart(5, "0");
      const file = join(dir, "frames", `${n}.jpg`);
      writeFileSync(file, Buffer.from(String(p.data), "base64"));
      frames.push({ file, t: Number((p.metadata as { timestamp?: number } | undefined)?.timestamp ?? now()) });
      void cdp.send("Page.screencastFrameAck", { sessionId: p.sessionId }).catch(() => {});
    });
    this.film = { dir, frames, off };
    // (the real-time raster image: the setting asked, the page running — not frozen —, what it draws said; a film's screen: the
    // interface hidden — the game's own H, body.hide-ui —, the views cut, not blended over 1.2 s — camBlend, as a director cuts)
    await this.page.js(`(() => { __bh.settings.earthPipeline = "raster"; window.__filmBlend = [__bh.settings.camBlend, __bh.settings.camBlendTime];
      __bh.settings.camBlend = "cut"; __bh.settings.camBlendTime = 0.05; document.body.classList.add("hide-ui");
      // (a film's frame: the image alone — the render and its lights' overlay —; the toasts, the status pill, the minimap, the test's banner
      // hidden while it rolls (the game's H leaves them: the first films showed them, 1 Dec 2026))
      if (!document.getElementById("film-clean")) { const st = document.createElement("style"); st.id = "film-clean";
        st.textContent = "body.film-clean > *:not(#view):not(#overlay) { visibility: hidden !important; }"; document.head.append(st); }
      document.body.classList.add("film-clean");
      __bh.freeze(false); __bh.refresh(); return true; })()`);
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 82, everyNthFrame: 1 });
    this.say(`🎬 recording → ${dir} (the page's live frames; pipeline ${await this.pipeline()})`);
  }

  /** The film ended: its frames timed as they came (ffmpeg's concat), an .mp4 at 30 images a second; the cuts' list. */
  async stop(): Promise<string | null> {
    const F = this.film;
    this.film = null;
    if (!F) return null;
    await this.page.cdp?.send("Page.stopScreencast").catch(() => {});
    F.off();
    // (the page as it was: its interface, its blends — the test goes on)
    await this.page
      .js(
        `(() => { document.body.classList.remove("hide-ui", "film-clean"); const b = window.__filmBlend; if (b) { __bh.settings.camBlend = b[0]; __bh.settings.camBlendTime = b[1]; } return true; })()`,
      )
      .catch(() => {});
    writeFileSync(join(F.dir, "cuts.json"), `${JSON.stringify(this.cuts, null, 1)}\n`);
    if (F.frames.length < 2) return null;
    const lines: string[] = [];
    for (let i = 0; i < F.frames.length; i++) {
      const d = i + 1 < F.frames.length ? Math.min(Math.max(F.frames[i + 1]!.t - F.frames[i]!.t, 0.001), 2) : 0.1;
      // (absolute: ffmpeg's concat reads a list's paths from the list's own folder)
      lines.push(`file '${resolve(F.frames[i]!.file)}'`, `duration ${d.toFixed(4)}`);
    }
    lines.push(`file '${resolve(F.frames.at(-1)!.file)}'`);
    const list = join(F.dir, "frames.txt");
    writeFileSync(list, `${lines.join("\n")}\n`);
    const out = join(F.dir, "film.mp4");
    const ff = Bun.which("ffmpeg") ?? (Bun.file("/opt/homebrew/bin/ffmpeg").size ? "/opt/homebrew/bin/ffmpeg" : null);
    if (!ff) {
      this.say(`🎬 ${F.frames.length} frames kept (no ffmpeg here): ${F.dir}/frames`);
      return null;
    }
    const r = Bun.spawnSync([
      ff,
      "-y",
      "-loglevel",
      "error",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      list,
      "-vf",
      "fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      "23",
      out,
    ]);
    if (r.exitCode !== 0) {
      this.say(`🎬 ffmpeg failed: ${r.stderr.toString().slice(0, 300)}`);
      return null;
    }
    rmSync(join(F.dir, "frames"), { recursive: true, force: true });
    rmSync(list, { force: true });
    this.say(`🎬 film: ${out} (${F.frames.length} frames, ${this.cuts.length} cuts)`);
    return out;
  }
}
