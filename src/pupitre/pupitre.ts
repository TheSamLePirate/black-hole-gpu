// The panel's mind (docs/PLAN-PUPITRE-CPX.md §2): from the gestures and the figures to ten colours and the actions asked. One grammar in
// every craft and every mode: B turns the page (long: back to the one the game puts forward), A does what the page says (an alarm not
// acknowledged first; long: every automatism let go, as Backspace), the pads the craft's own controls, the switch on the left lets nothing
// command the craft. Every action is the game's own, asked the way its key does; what came of it is read in the figures and shown — green
// taken, amber refused. Nothing here holds a command: a board gone leaves nothing behind it. Pure: the game and the time come in.
import type { VesselId } from "../vessels";
import { CRAFT_PAGES, type CraftLine } from "./crafts";
import { beat, C, Paint, type Rgb } from "./draw";
import { EVENTS, type EventId, eventsBetween, rank } from "./events";
import { FlashGuard } from "./flash-guard";
import type { BoardLink, Gesture, LinkConfig } from "./link";
import { MODE_LINES, pagesNow } from "./modes";
import type { Ring } from "./protocol";
import { ALARM, EVENT_SOUNDS, GAP_MS, REFUSED, type Sound, TAKEN } from "./sounds";
import { type Stick, Tilt } from "./stick";
import type { Act, Do, Page, View } from "./view";

export interface PanelConfig extends LinkConfig {
  /** the board's few sounds */
  sound: boolean;
}

export interface PupitreDeps {
  view(nowS: number): View;
  /** an action asked of the game; a string: why it was not even asked */
  ask(d: Do, v: View): string | null;
  /** invented figures: what is asked is taken */
  pretend?: true;
}

/** the time a refusal is waited for [s]: the gear, the flaps answer within a frame, a tool a little later */
const ANSWER_S = 0.9;
const GREEN_S = 0.45;
/** a repeated touch, the finger kept on A5 or A6 [s] */
const REPEAT_S = 0.25;
/** a stick's order this old is no order: the panel beats twenty times a second */
const STALE_MS = 200;
const PAGE_S = 0.8;

const ACK: Act = {
  name: { fr: "Acquitter l'alarme", en: "Acknowledge the alarm" },
  do: { key: "ack" },
  seen: (v) => v.alarm.fresh,
  safe: true,
};
const RELEASE: Act = {
  name: { fr: "Rendre les commandes", en: "Take the controls back" },
  do: { key: "stopFlight" },
  // (nothing to let go is not a refusal)
  seen: () => null,
};

export interface PupitreState {
  page: string;
  /** the page is the game's choice */
  auto: boolean;
  mode: View["mode"];
  /** the switch: nothing commands the craft */
  watching: boolean;
  /** flown by the board's tilt now */
  stick: Stick | null;
  /** what just happened, shown for a moment (events.ts) */
  event: EventId | null;
  said: { act: string; how: "asked" | "taken" | "refused" | "watching" } | null;
}

/** the flown craft's own pads: only in a mode that flies it — in a menu, on foot, they do nothing */
const padsNow = (v: View): CraftLine["pads"] | null =>
  !MODE_LINES[v.mode].own && Object.hasOwn(CRAFT_PAGES, v.t.vessel_id) ? CRAFT_PAGES[v.t.vessel_id as VesselId].pads : null;

/** a craft that takes a stick: a drone's are its pilot's radio, its pad (controller/droneflight.ts) */
const tiltFlies = (v: View) => !MODE_LINES[v.mode].own && v.t.activity === "flight" && v.t.vessel_kind !== "drone";

export class Pupitre {
  readonly links = new Set<BoardLink>();
  config: PanelConfig = { bright: 40, autoLight: true, tilt: false, sound: false };
  /** the board tilted, a finger on A7: the stick's order, at the last beat [ms]; null: none */
  private flown: { stick: Stick; at: number; vessel: string } | null = null;
  private tilts = new WeakMap<BoardLink, Tilt>();
  private soundAt = Number.NEGATIVE_INFINITY;
  /** the lights given instead of the page (their test) */
  override: Ring | null = null;
  ring: Ring = new Paint().ring;
  private guard = new FlashGuard();
  /** the page the player chose, by craft or mode; none: the game's choice */
  private chosen = new Map<string, number>();
  private pageAt = -9;
  private waiting: { act: Act; before: unknown; at: number } | null = null;
  private pulse: { c: Rgb; at: number; slow: boolean } | null = null;
  private repeatAt = 0;
  private lastVessel = "";
  private said: PupitreState["said"] = null;
  private was: View | null = null;
  private event: { id: EventId; at: number } | null = null;
  private last: { v: View; page: Page } | null = null;

  constructor(private d: PupitreDeps) {}

  /** `now`: the wall's clock [ms]. */
  tick(now: number): void {
    const s = now / 1000;
    const v = this.d.view(s);
    if (v.t.vessel_id !== this.lastVessel) {
      // (another craft: a finger left on a pad does not work the new one's)
      if (this.lastVessel) this.letGo();
      this.lastVessel = v.t.vessel_id;
      this.waiting = null;
    }
    for (const l of this.links) for (const g of l.take(now)) this.gesture(g, l, v, s);
    this.repeat(v, s);
    this.answer(v, s);
    const flies = this.config.tilt && tiltFlies(v);
    this.tilt(flies, v.t.vessel_id, now);
    this.ring = this.guard.pass(this.override ?? this.draw(v, s), now);
    for (const l of this.links) l.show(this.ring, { ...this.config, tilt: flies }, now);
  }

  private tilt(flies: boolean, vessel: string, now: number) {
    this.flown = null;
    for (const l of this.links) {
      const T = this.tilts.get(l) ?? new Tilt();
      this.tilts.set(l, T);
      const stick = T.read(flies && l.phase === "live" && l.held("A7") && l.state?.left === false, l.state);
      if (stick) this.flown = { stick, at: now, vessel };
    }
  }
  /** Everything the boards hold, let go now, not at the next beat: Backspace, another craft, the page gone. */
  letGo() {
    this.flown = null;
    for (const l of this.links) l.disarm();
  }
  /** The stick's order now, for this craft; null: none — no finger on A7, the panel's beats held up, another craft since: nothing old is flown. */
  stick(now: number, vessel: string): Stick | null {
    const F = this.flown;
    return F && F.vessel === vessel && now - F.at <= STALE_MS ? F.stick : null;
  }

  private play(x: Sound | undefined, now: number) {
    if (!x || !this.config.sound || now - this.soundAt < GAP_MS) return;
    this.soundAt = now;
    for (const l of this.links) l.sound(...x);
  }

  private key(v: View) {
    return `${v.t.vessel_id}/${pagesNow(v).pages[0]?.id}`;
  }
  private now(v: View): { page: Page; at: number; n: number; auto: boolean } {
    const { pages, forward } = pagesNow(v);
    const mine = this.chosen.get(this.key(v));
    const at = (mine ?? forward) % pages.length;
    return { page: pages[at]!, at, n: pages.length, auto: mine === undefined };
  }

  private gesture(g: Gesture, l: BoardLink, v: View, s: number) {
    const watching = l.state?.left ?? true;
    const { page, at, n } = this.now(v);
    if (g.contact === "B") {
      if (g.how === "tap" && page.b) return this.do(page.b, v, s, watching);
      if (g.how === "tap" && n > 1) this.chosen.set(this.key(v), (at + 1) % n);
      else if (g.how === "long") this.chosen.delete(this.key(v));
      else if (g.how === "down") return;
      this.pageAt = s;
      return;
    }
    if (g.contact === "A") {
      if (g.how === "tap") this.do(v.alarm.fresh ? ACK : page.a, v, s, watching);
      else if (g.how === "long") {
        this.do(RELEASE, v, s, watching);
        this.letGo();
      }
      return;
    }
    if (g.how !== "down") return;
    if (g.contact === "A5" || g.contact === "A6") {
      this.repeatAt = s + 2 * REPEAT_S;
      this.adjust(g.contact, page, v, s, watching);
    } else if (g.contact !== "A7") {
      const pads = padsNow(v);
      if (pads) this.do(pads[g.contact], v, s, watching);
    }
  }

  private adjust(c: "A5" | "A6", page: Page, v: View, s: number, watching: boolean) {
    const a = c === "A5" ? page.less : page.more;
    if (a) this.do(a, v, s, watching);
    else this.onBright?.(c === "A5" ? -10 : 10);
  }
  /** the brightness asked from the board: the page has nothing else for A5 and A6 */
  onBright: ((d: number) => void) | null = null;

  private repeat(v: View, s: number) {
    if (s < this.repeatAt) return;
    for (const l of this.links)
      for (const c of ["A5", "A6"] as const)
        if (l.held(c)) {
          this.repeatAt = s + REPEAT_S;
          this.adjust(c, this.now(v).page, v, s, l.state?.left ?? true);
          return;
        }
  }

  private do(a: Act, v: View, s: number, watching: boolean) {
    const name = a.name.en;
    if (watching && !a.safe) {
      this.refused(name, "watching", s);
      return;
    }
    const before = a.seen(v);
    if (this.d.ask(a.do, v) !== null) {
      this.refused(name, "refused", s);
      this.waiting = null;
      return;
    }
    this.said = { act: name, how: "asked" };
    // (nothing to compare: asked is taken)
    if (before === null || this.d.pretend) this.taken(s);
    else this.waiting = { act: a, before, at: s };
  }
  private refused(act: string, how: "refused" | "watching", s: number) {
    this.said = { act, how };
    this.pulse = { c: C.amber, at: s, slow: true };
    this.play(REFUSED, s * 1000);
  }
  private taken(s: number) {
    this.play(TAKEN, s * 1000);
    this.said = this.said && { ...this.said, how: "taken" };
    this.pulse = { c: C.green, at: s, slow: false };
    this.waiting = null;
  }
  private answer(v: View, s: number) {
    const W = this.waiting;
    if (!W) return;
    if (!Object.is(W.act.seen(v), W.before)) this.taken(s);
    else if (s - W.at > ANSWER_S) {
      this.waiting = null;
      this.refused(W.act.name.en, "refused", s);
    }
  }

  private draw(v: View, s: number): Ring {
    const p = new Paint();
    const { page, at, n } = this.now(v);
    this.last = { v, page };
    page.draw(p, v);
    // (the page just turned: where one is among them)
    const turned = s - this.pageAt;
    if (turned < PAGE_S && n > 1) {
      p.all([0, 0, 0], 0.85 * (1 - turned / PAGE_S) + 0.1);
      for (let i = 0; i < n; i++) p.mix(9 - ((i + 1) % 10), i === at ? C.blue : C.dim, 1 - turned / PAGE_S);
    }
    // (what just happened, for a moment)
    for (const id of this.was ? eventsBetween(this.was, v) : [])
      if (!this.event || rank(id) >= rank(this.event.id) || s - this.event.at > EVENTS[this.event.id].s) this.event = { id, at: s };
    if (this.event?.at === s) this.play(EVENT_SOUNDS[this.event.id], s * 1000);
    if (v.alarm.fresh && this.was?.alarm.fresh === false) this.play(ALARM, s * 1000);
    this.was = v;
    const E = this.event;
    if (E) {
      const k = (s - E.at) / EVENTS[E.id].s;
      if (k >= 1 || k < 0) this.event = null;
      else EVENTS[E.id].draw(p, k);
    }
    // (flown by the tilt: where it leans, over the page dimmed)
    const T = this.flown?.stick;
    if (T) {
      p.all([0, 0, 0], 0.55);
      p.offset(T.roll, T.pitch, C.white, C.blue);
    }
    const P = this.pulse;
    if (P) {
      const dt = s - P.at;
      const long = P.slow ? 1 : GREEN_S;
      if (dt >= long || dt < 0) this.pulse = null;
      else p.all(P.c, 0.75 * (P.slow ? beat(dt, 2) : 1 - dt / long));
    }
    // (the alarm over everything, on four lights: the page still read on the others)
    const A = v.alarm;
    if (A.level) for (const i of [0, 9, 4, 5]) p.mix(i, A.level === "warning" ? C.red : C.amber, A.fresh ? 0.35 + 0.65 * beat(s, 1) : 0.5);
    return p.ring;
  }

  /** The page put on from elsewhere (the settings, TARS, `__bh`): its id; null: the game's choice again. False: no such page now. */
  show(id: string | null, now: number): boolean {
    const v = this.d.view(now / 1000);
    if (id === null) this.chosen.delete(this.key(v));
    else {
      const i = pagesNow(v).pages.findIndex((p) => p.id === id);
      if (i < 0) return false;
      this.chosen.set(this.key(v), i);
    }
    this.pageAt = now / 1000;
    return true;
  }

  state(): PupitreState | null {
    if (!this.last) return null;
    const { v, page } = this.last;
    return {
      page: page.id,
      auto: this.now(v).auto,
      mode: v.mode,
      watching: [...this.links].every((l) => l.state?.left ?? true),
      stick: this.flown?.stick ?? null,
      event: this.event?.id ?? null,
      said: this.said,
    };
  }

  /** What each contact does now: the page, the craft's own pads. */
  legend(): { page: Page | null; pads: CraftLine["pads"] | null; auto: boolean } {
    if (!this.last) return { page: null, pads: null, auto: true };
    const { v, page } = this.last;
    return { page, pads: padsNow(v), auto: this.now(v).auto };
  }

  /** The pages of now, for who describes the panel. */
  pages(): { id: string; name: Page["name"]; does: Act["name"] }[] {
    return this.last ? pagesNow(this.last.v).pages.map((p) => ({ id: p.id, name: p.name, does: p.a.name })) : [];
  }
}
