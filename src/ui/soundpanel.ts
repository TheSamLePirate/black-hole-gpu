// The sound panel: the one mixer's console (audio/mixer.ts, audio/console.ts). The whole sound on or off and its volume; a fader, a
// meter, a mute and a solo per channel; the music, the headphones; and the alarms — those on now, the last ones with what they meant,
// and every one of them to listen to, so that it is known before it rings. Opened by the top bar's ⋯, the alarm strip, TARS.

import { ALARMS, type AlarmId } from "../audio/alarms";
import { FADERS, type Fader, type SoundConsole } from "../audio/console";
import { CHANNEL_DEFS, type Channel, type Mix } from "../audio/mixer";
import { t, tf } from "../i18n";
import { onEscape } from "./keys";
import { el as h } from "./kit";
import { wm } from "./wm/window-manager";
import "./soundpanel.css";

export interface SoundPanelDeps {
  console: SoundConsole;
  /** each channel's level now [dBFS] (audio/engine.ts channelLevels) */
  levels: () => Mix;
  /** the music panel opened */
  openMusic: () => void;
  toast: (text: string) => void;
}

interface Row {
  range: HTMLInputElement;
  value: HTMLElement;
  meter: HTMLElement;
  mute: HTMLButtonElement;
  solo: HTMLButtonElement | null;
  el: HTMLElement;
}

/** the meters' range [dBFS]: −60 empty, 0 full */
const meterOf = (db: number) => Math.min(Math.max((db + 60) / 60, 0), 1);

/** How long ago, in short. */
const ago = (ms: number) => (ms < 60_000 ? tf("{0} s ago", Math.round(ms / 1000)) : tf("{0} min ago", Math.round(ms / 60_000)));

export class SoundPanel {
  readonly el = h("div");
  private rows = new Map<Fader, Row>();
  private toggles: { b: HTMLButtonElement; on: () => boolean; state: HTMLElement }[] = [];
  private nowEl = h("div", "sd-alarms");
  private nowSig = "";
  private unEscape?: () => void;
  private raf = 0;
  private metersAt = 0;

  constructor(private d: SoundPanelDeps) {
    this.el.id = "sound-pop";
    this.el.hidden = true;
    this.el.dataset.testid = "sound-panel";
    document.body.append(this.el);
    wm.attach({
      id: "sound-panel",
      el: this.el,
      handle: ".sd-head",
      minW: 340,
      minH: 260,
      lazyPosition: true,
      isOpen: () => !this.el.hidden,
    });
  }

  get open() {
    return !this.el.hidden;
  }

  toggle(open = this.el.hidden) {
    this.el.hidden = !open;
    this.unEscape?.();
    this.unEscape = open ? onEscape(() => this.toggle(false), this.el) : undefined;
    cancelAnimationFrame(this.raf);
    if (!open) {
      // (a solo is the panel's: closed, everything is heard again)
      this.d.console.solo(null);
      return;
    }
    this.build();
    wm.focus("sound-panel");
    const tick = (now: number) => {
      this.live(now);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private build() {
    const C = this.d.console;
    this.rows.clear();
    this.toggles = [];
    this.nowSig = "";
    const close = h("button", "", "✕") as HTMLButtonElement;
    close.title = t("Close (Esc)");
    close.setAttribute("aria-label", t("Close (Esc)"));
    close.onclick = () => this.toggle(false);
    const head = h("div", "sd-head");
    head.append(h("b", "", t("Sound")), close);

    const mix = h("div", "sd-mix");
    for (const f of FADERS) mix.append(this.fader(f));

    const more = h("div", "sd-more");
    const music = h("button", "", t("The music's panel")) as HTMLButtonElement;
    music.onclick = () => this.d.openMusic();
    more.append(
      this.switch(
        "music",
        t("Music"),
        () => C.musicOn,
        (on) => C.music(on),
      ),
      this.switch(
        "headphones",
        t("Headphones"),
        () => C.headphones,
        (on) => C.setHeadphones(on),
      ),
      music,
    );

    const all = h("details", "sd-all");
    all.append(h("summary", "", t("Every alarm, and its sound")));
    const list = h("div", "sd-list");
    for (const a of C.catalogue()) list.append(this.entry(a.id));
    all.append(list);

    this.el.replaceChildren(head, mix, more, h("h3", "", t("Alarms")), this.nowEl, all);
    this.live(performance.now());
  }

  /** A channel's line: its name, its fader and meter, its mute, its solo (the output: the sound's own on / off). */
  private fader(f: Fader): HTMLElement {
    const C = this.d.console;
    const master = f === "master";
    const name = master ? t("Everything") : t(CHANNEL_DEFS[f].label);
    const row = h("div", `sd-row${master ? " master" : ""}`);
    row.dataset.channel = f;
    const lab = h("label", "sd-name", name) as HTMLLabelElement;
    if (!master) lab.title = t(CHANNEL_DEFS[f].what);
    const range = h("input") as HTMLInputElement;
    range.type = "range";
    range.min = "0";
    range.max = "1";
    range.step = "0.01";
    range.id = `sd-${f}`;
    lab.htmlFor = range.id;
    range.oninput = () => C.level(f, Number(range.value));
    const meter = h("b");
    const bar = h("div", "sd-meter");
    bar.append(meter);
    const track = h("div", "sd-track");
    track.append(range, bar);
    const value = h("span", "sd-value");
    const mute = h("button", "sd-mute") as HTMLButtonElement;
    mute.dataset.testid = `sound-mute-${f}`;
    mute.onclick = () => {
      C.mute(f);
      this.sync();
    };
    let solo: HTMLButtonElement | null = null;
    if (!master) {
      mute.textContent = t("Mute");
      const c: Channel = f;
      solo = h("button", "sd-solo", t("Solo")) as HTMLButtonElement;
      solo.title = tf("Only this one: {0}", name);
      solo.dataset.testid = `sound-solo-${f}`;
      solo.onclick = () => {
        C.solo(C.soloed === c ? null : c);
        this.sync();
      };
    }
    row.append(lab, track, value, mute, ...(solo ? [solo] : []));
    this.rows.set(f, { range, value, meter, mute, solo, el: row });
    return row;
  }

  private switch(id: string, label: string, on: () => boolean, set: (on: boolean) => void) {
    const b = h("button", "sd-switch") as HTMLButtonElement;
    const state = h("i", "sd-state");
    b.append(label, state);
    b.dataset.testid = `sound-${id}`;
    b.onclick = () => {
      set(!on());
      this.sync();
    };
    this.toggles.push({ b, on, state });
    return b;
  }

  /** An alarm of the catalogue: its name, its meaning, its sound. */
  private entry(id: AlarmId) {
    const A = ALARMS[id];
    const e = h("div", `sd-alarm ${A.level}`);
    const words = h("div", "sd-words");
    words.append(h("b", "", t(A.name)), h("span", "", t(A.why)), h("span", "sd-todo", t(A.todo)));
    const b = h("button", "", t("Listen")) as HTMLButtonElement;
    b.dataset.testid = `alarm-listen-${id}`;
    b.setAttribute("aria-label", `${t("Listen")}: ${t(A.name)}`);
    b.onclick = () => {
      if (!this.d.console.listen(id)) this.d.toast(t("The sound or the alarms' channel is off: nothing to hear"));
    };
    e.append(words, b);
    return e;
  }

  /** The controls as the settings are, whoever changed them (the settings' page, TARS, a scene). */
  private sync() {
    const C = this.d.console;
    const off = C.muted("master");
    for (const [f, r] of this.rows) {
      const v = C.levelOf(f);
      const muted = C.muted(f);
      if (Math.abs(Number(r.range.value) - v) > 0.004) r.range.value = String(v);
      const said = muted ? (f === "master" ? t("Off") : "0") : String(Math.round(v * 100));
      if (r.value.textContent !== said) r.value.textContent = said;
      r.mute.classList.toggle("on", muted);
      r.mute.setAttribute("aria-pressed", String(muted));
      if (f === "master") {
        const w = off ? t("Turn on") : t("Mute all");
        if (r.mute.textContent !== w) r.mute.textContent = w;
      } else {
        const alone = C.soloed === f;
        r.solo!.classList.toggle("on", alone);
        r.solo!.setAttribute("aria-pressed", String(alone));
        r.el.classList.toggle("quiet", off || muted || (C.soloed !== null && !alone) || (f === "music" && !C.musicOn));
      }
    }
    for (const x of this.toggles) {
      x.b.classList.toggle("on", x.on());
      x.b.setAttribute("aria-pressed", String(x.on()));
      x.state.textContent = t(x.on() ? "On" : "Off");
    }
  }

  private live(now: number) {
    // (thirty times a second: enough for a meter)
    if (now - this.metersAt < 32) return;
    this.metersAt = now;
    this.sync();
    const L = this.d.levels();
    for (const [f, r] of this.rows) r.meter.style.transform = `scaleX(${meterOf(L[f]).toFixed(3)})`;
    this.alarms();
  }

  /** The alarms on, and the last ones: written again when they change, the ages every ten seconds. */
  private alarms() {
    const A = this.d.console.alarmsNow();
    const on = new Set(A.shown.map((a) => a.id));
    const past = A.history.filter((p) => !(on.has(p.id) && A.now - p.until < 500)).slice(0, 6);
    const sig = [
      ...A.shown.map((a) => `${a.id}${a.text ?? ""}${a.sounding}${a.silenced}`),
      ...past.map((p) => `${p.id}${p.at}`),
      Math.floor(A.now / 10_000),
    ].join("|");
    if (sig === this.nowSig) return;
    this.nowSig = sig;
    const kids: HTMLElement[] = [];
    for (const a of A.shown) {
      const D = ALARMS[a.id];
      const e = h("div", `sd-alarm on ${D.level}`);
      e.dataset.alarm = a.id;
      const w = h("div", "sd-words");
      w.append(h("b", "", a.text ? `${t(D.name)} · ${a.text}` : t(D.name)), h("span", "", a.why ?? t(D.why)));
      w.append(h("span", "sd-todo", a.todo ?? t(D.todo)));
      e.append(w, h("span", "sd-state", a.silenced ? t("Silenced") : a.sounding ? t("Sounding") : t("Still on")));
      kids.push(e);
    }
    if (A.shown.some((a) => !a.silenced)) {
      const b = h("button", "sd-silence", t("Silence")) as HTMLButtonElement;
      b.onclick = () => void this.d.console.silence();
      kids.push(b);
    }
    if (!A.shown.length) kids.push(h("p", "sd-none", past.length ? t("None on now. The last ones:") : t("None since the game started.")));
    for (const p of past) {
      const D = ALARMS[p.id];
      const e = h("div", `sd-alarm past ${D.level}`);
      const w = h("div", "sd-words");
      w.append(h("b", "", p.text ? `${t(D.name)} · ${p.text}` : t(D.name)), h("span", "", p.why ?? t(D.why)));
      e.append(w, h("span", "sd-state", ago(A.now - p.at)));
      kids.push(e);
    }
    this.nowEl.replaceChildren(...kids);
  }
}
