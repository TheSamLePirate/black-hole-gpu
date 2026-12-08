/**
 * Visual Copilot Deck ("Assisté Visuel") — interactive, plain-language autopilot
 * & cockpit control strip for A320, F-35B/C, and Spacecraft (Ranger/Lander/Endurance).
 *
 * Connected 1:1 to the real cockpit/wheel/controller actions: clicking here updates
 * the 3D cockpit, radial wheel, HUD and FMA simultaneously; hovering an A320 control
 * explains Push (Managed) vs Pull (Selected) and its keyboard shortcut.
 */
import "./visual-assist.css";
import { t, tr } from "../i18n";
import { el, h } from "./kit";
import { onEscape } from "./keys";
import { describeCraftStatus, type VisualAssistSnapshot } from "./visual-assist-pure";
import type { WindowManager } from "./wm/window-manager";

export interface VisualAssistActions {
  read(): VisualAssistSnapshot | null;
  releaseAll(): void;
  close(): void;
  // A320
  a320Nasal(fn: string, ...args: (number | string)[]): void;
  a320Exped(): void;
  a320EasyTakeoff(): void;
  a320Nav(): void;
  a320Gear(): void;
  a320FlapsCycle(): void;
  a320SpoilersArm(): void;
  a320Autobrake(): void;
  a320Park(): void;
  a320Reverse(): void;
  // F-35
  f35Toggle(mode: "hdg" | "alt" | "spd" | "nav" | "ab" | "stovl" | "gear" | "flaps" | "airBrake" | "ils" | "recover" | "autoTakeoff"): void;
  // Spacecraft
  spaceToggle(
    mode:
      | "sas"
      | "assist"
      | "prograde"
      | "retrograde"
      | "target"
      | "hover"
      | "orbit"
      | "approach"
      | "land"
      | "entry"
      | "rcsMode"
      | "ringDown"
      | "ringUp",
  ): void;
}

const FLAP_LABELS = ["UP", "1+F", "2", "3", "FULL"];
const AB_LABELS = ["OFF", "LO", "MED", "MAX"];

export class VisualAssistDeck {
  private root: HTMLDivElement | null = null;
  private body!: HTMLDivElement;
  private statusEl!: HTMLSpanElement;
  private releaseBtn!: HTMLButtonElement;
  private tipEl!: HTMLDivElement;
  private unEscape: (() => void) | null = null;
  private unWm: (() => void) | null = null;
  private lastSig = "";

  constructor(
    private act: VisualAssistActions,
    private wm?: WindowManager,
  ) {}

  get isOpen() {
    return !!this.root;
  }

  open() {
    if (this.root) return;
    this.statusEl = el("span", "va-status", "");
    this.releaseBtn = h(
      "button",
      {
        class: "va-release",
        "data-testid": "va-release",
        title: t("Disengage EVERY autopilot, autothrottle and flight automation (Backspace)"),
        onclick: () => {
          this.act.releaseAll();
          this.refresh(true);
        },
      },
      `⛔ ${t("Manual (Backspace)")}`,
    ) as HTMLButtonElement;
    const closeBtn = h(
      "button",
      {
        class: "va-close",
        "data-testid": "va-close",
        title: t("Close Visual Copilot Deck (Esc)"),
        onclick: () => this.act.close(),
      },
      "✕",
    );
    const head = h("div", { class: "va-head" }, el("span", "va-title", t("Visual Copilot")), this.statusEl, this.releaseBtn, closeBtn);
    this.tipEl = el("div", "va-tip", "");
    this.body = el("div", "va-body");
    this.root = h(
      "div",
      {
        class: "va-deck",
        role: "region",
        "aria-label": t("Visual Copilot Deck"),
        "data-testid": "visual-assist",
      },
      head,
      this.tipEl,
      this.body,
    ) as HTMLDivElement;
    document.body.append(this.root);
    this.unWm = this.wm?.attach({ id: "visual-assist", el: this.root, handle: head, lazyPosition: true, noResize: true }) ?? null;
    // (a window of the WindowManager: on the stack with its element — its z is its layer, V5c)
    this.unEscape = onEscape(() => this.act.close(), this.root);
    this.lastSig = "";
    this.refresh(true);
  }

  close() {
    if (!this.root) return;
    this.unEscape?.();
    this.unEscape = null;
    this.unWm?.();
    this.unWm = null;
    this.root.remove();
    this.root = null;
    this.lastSig = "";
  }

  refresh(force = false) {
    if (!this.root) return;
    const snap = this.act.read();
    if (!snap) {
      this.root.style.display = "none";
      return;
    }
    this.root.style.display = "";
    const sig = JSON.stringify(snap);
    if (!force && sig === this.lastSig) return;
    this.lastSig = sig;

    const desc = describeCraftStatus(snap);
    this.statusEl.textContent = `${snap.vesselName} · ${tr(desc.summary)}`;
    this.releaseBtn.classList.toggle("hot", snap.anyAuto);
    if (desc.nextTip) {
      this.tipEl.textContent = tr(desc.nextTip);
      this.tipEl.style.display = "";
    } else {
      this.tipEl.style.display = "none";
    }

    const btn = (label: string, on: boolean, tip: string, onclick: () => void, testid?: string, armed = false) =>
      h(
        "button",
        {
          class: `va-btn${on ? " on" : armed ? " armed" : ""}`,
          title: tip,
          ...(testid ? { "data-testid": testid } : {}),
          onclick: () => {
            onclick();
            this.refresh(true);
          },
        },
        label,
      );

    this.body.replaceChildren();

    if (snap.kind === "a320" && snap.a320) {
      const a = snap.a320;
      const apRow = h(
        "div",
        { class: "va-row" },
        el("span", "va-group-label", t("Autopilot")),
        btn(
          "AP1",
          a.ap,
          t("Autopilot 1: flies route, heading & altitude (available >100 ft AGL)"),
          () => this.act.a320Nasal("fcu.FCUController.AP1"),
          "va-a320-ap1",
        ),
        btn(
          "A/THR",
          a.athr,
          t("Autothrust: automatically regulates engine thrust to hold target speed"),
          () => this.act.a320Nasal("fcu.FCUController.ATHR"),
          "va-a320-athr",
        ),
        btn(
          "FD",
          a.fd,
          t("Flight Director: green guidance bars on the PFD"),
          () => this.act.a320Nasal("fcu.FCUController.FD", 0),
          "va-a320-fd",
        ),
        btn("NAV", a.lat === "NAV", t("Managed lateral navigation along your flight plan"), () => this.act.a320Nav(), "va-a320-nav"),
        btn("LOC", a.loc, t("Localizer: captures the runway centerline"), () => this.act.a320Nasal("fcu.FCUController.LOC")),
        btn("APPR", a.appr, t("Approach: captures ILS localizer + glide slope"), () => this.act.a320Nasal("fcu.FCUController.APPR")),
        btn("EXPED", a.exped, t("Expedite climb or descent to target altitude"), () => this.act.a320Exped()),
        ...(snap.onGround || a.easyTakeoff
          ? [
              btn(
                t("Easy T/O (U)"),
                a.easyTakeoff,
                t("Guided takeoff: CONF 1+F, TOGA, rotation at VR, gear up, AP1, CL"),
                () => this.act.a320EasyTakeoff(),
                "va-a320-easyto",
              ),
            ]
          : []),
      );

      const knob = (
        name: string,
        val: string,
        minusLabel: string,
        plusLabel: string,
        onMinus: () => void,
        onPlus: () => void,
        onPush: () => void,
        onPull: () => void,
        pushTip: string,
        pullTip: string,
      ) =>
        h(
          "div",
          { class: "va-knob" },
          h("div", { class: "va-knob-top" }, el("span", "va-knob-name", name), el("span", "va-knob-val", val)),
          h(
            "div",
            { class: "va-knob-acts" },
            btn(minusLabel, false, `${name} ${minusLabel}`, onMinus),
            btn(plusLabel, false, `${name} ${plusLabel}`, onPlus),
            btn(t("Push"), false, pushTip, onPush),
            btn(t("Pull"), false, pullTip, onPull),
          ),
        );

      const fcu = h(
        "div",
        { class: "va-fcu" },
        knob(
          "SPD",
          `${Math.round(a.spd)} kt${a.spdManaged ? " ●" : ""}`,
          "−10",
          "+10",
          () => this.act.a320Nasal("fcu.FCUController.SPDAdjust", -10),
          () => this.act.a320Nasal("fcu.FCUController.SPDAdjust", 10),
          () => this.act.a320Nasal("fcu.FCUController.SPDPush"),
          () => this.act.a320Nasal("fcu.FCUController.SPDPull"),
          t("Push (Managed): FMGC chooses optimal speed"),
          t("Pull (Selected): holds your chosen speed"),
        ),
        knob(
          "HDG",
          `${String(Math.round(a.hdg)).padStart(3, "0")}°${a.lat === "NAV" ? " ●" : ""}`,
          "−10°",
          "+10°",
          () => this.act.a320Nasal("fcu.FCUController.HDGAdjust", -10),
          () => this.act.a320Nasal("fcu.FCUController.HDGAdjust", 10),
          () => this.act.a320Nasal("fcu.FCUController.HDGPush"),
          () => this.act.a320Nasal("fcu.FCUController.HDGPull"),
          t("Push (Managed NAV): follows flight plan route"),
          t("Pull (Selected HDG): turns to your selected heading"),
        ),
        knob(
          "ALT",
          `${Math.round(a.alt)} ft`,
          "−1000",
          "+1000",
          () => this.act.a320Nasal("fcu.FCUController.ALTAdjust", -1),
          () => this.act.a320Nasal("fcu.FCUController.ALTAdjust", 1),
          () => this.act.a320Nasal("fcu.FCUController.ALTPush"),
          () => this.act.a320Nasal("fcu.FCUController.ALTPull"),
          t("Push (Managed CLB/DES): respects route altitude constraints"),
          t("Pull (Open OP CLB/OP DES): climbs/descends directly to target altitude"),
        ),
        knob(
          "V/S",
          `${a.vs >= 0 ? "+" : ""}${Math.round(a.vs)}`,
          "−500",
          "+500",
          () => this.act.a320Nasal("fcu.FCUController.VSAdjust", -5),
          () => this.act.a320Nasal("fcu.FCUController.VSAdjust", 5),
          () => this.act.a320Nasal("fcu.FCUController.VSPush"),
          () => this.act.a320Nasal("fcu.FCUController.VSPull"),
          t("Push (Level Off): immediately levels off at 0 fpm"),
          t("Pull (Selected V/S): holds your chosen climb/descent rate"),
        ),
      );

      const cfgRow = h(
        "div",
        { class: "va-row" },
        el("span", "va-group-label", t("Config")),
        btn(`${t("Gear")} ${a.gearDown ? "DN" : "UP"} (G)`, a.gearDown, t("Landing gear (G)"), () => this.act.a320Gear(), "va-a320-gear"),
        btn(`${t("Flaps")} ${FLAP_LABELS[a.flapLever] ?? a.flapLever} (P)`, a.flapLever > 0, t("Cycle flaps notch (P)"), () =>
          this.act.a320FlapsCycle(),
        ),
        btn(
          t("Spoilers"),
          a.spoilersArmed,
          t("Arm ground spoilers for landing"),
          () => this.act.a320SpoilersArm(),
          undefined,
          a.spoilersArmed,
        ),
        btn(`A/BRK ${AB_LABELS[a.autobrake] ?? "OFF"} (⇧B)`, a.autobrake > 0, t("Autobrake OFF / LO / MED / MAX (⇧B)"), () =>
          this.act.a320Autobrake(),
        ),
        btn(t("Park Brake"), a.park, t("Toggle parking brake"), () => this.act.a320Park(), undefined, a.park),
        btn(`${t("Rev")} (⇧Z)`, a.reverse, t("Thrust reversers on ground (⇧Z)"), () => this.act.a320Reverse()),
      );

      this.body.append(apRow, fcu, cfgRow);
      return;
    }

    if (snap.kind === "f35" && snap.f35) {
      const f = snap.f35;
      this.body.append(
        h(
          "div",
          { class: "va-row" },
          el("span", "va-group-label", t("Autopilot")),
          btn("HDG", f.hdg !== null, t("Hold current heading"), () => this.act.f35Toggle("hdg"), "va-f35-hdg"),
          btn("ALT", f.alt !== null, t("Hold current altitude"), () => this.act.f35Toggle("alt"), "va-f35-alt"),
          btn("SPD", f.spd !== null, t("Hold current airspeed (A/THR)"), () => this.act.f35Toggle("spd"), "va-f35-spd"),
          btn("NAV", f.nav, t("Follow flight plan route"), () => this.act.f35Toggle("nav")),
          btn("ILS", f.ils, t("Auto ILS approach"), () => this.act.f35Toggle("ils")),
          btn(t("Recover"), f.recovering, t("Wings level & safe climb recovery"), () => this.act.f35Toggle("recover")),
          ...(snap.onGround
            ? [btn(t("Auto T/O (U)"), f.autoTakeoff, t("Automatic runway/carrier take-off (U)"), () => this.act.f35Toggle("autoTakeoff"))]
            : []),
        ),
        h(
          "div",
          { class: "va-row" },
          el("span", "va-group-label", t("Systems")),
          btn("STOVL (⇧B)", f.stovl, t("Vertical lift fan / hover mode (⇧B)"), () => this.act.f35Toggle("stovl")),
          btn("A/B (⇧Z)", f.ab, t("Afterburner (⇧Z)"), () => this.act.f35Toggle("ab")),
          btn(`${t("Gear")} ${f.gearDown ? "DN" : "UP"} (G)`, f.gearDown, t("Landing gear (G)"), () => this.act.f35Toggle("gear")),
          btn(`${t("Flaps")} ${Math.round(f.flaps * 100)}% (P)`, f.flaps > 0, t("Flaps (P)"), () => this.act.f35Toggle("flaps")),
          btn(`${t("Airbrake")} ${Math.round(f.airBrake * 100)}% (⇧P)`, f.airBrake > 0, t("Speedbrake (⇧P)"), () =>
            this.act.f35Toggle("airBrake"),
          ),
        ),
      );
      return;
    }

    if (snap.kind === "space" && snap.space) {
      const sp = snap.space;
      this.body.append(
        h(
          "div",
          { class: "va-row" },
          el("span", "va-group-label", t("Guidance")),
          btn("SAS (T)", sp.sas, t("Stability Augmentation System: damps rotation (T)"), () => this.act.spaceToggle("sas"), "va-sp-sas"),
          btn(t("Assist (F4)"), sp.assist, t("Flight assistance (F4)"), () => this.act.spaceToggle("assist")),
          btn("Prograde (1)", sp.hold === "prograde", t("Orient nose along velocity vector (1)"), () => this.act.spaceToggle("prograde")),
          btn("Retrograde (2)", sp.hold === "retrograde", t("Orient nose opposite velocity vector (2)"), () =>
            this.act.spaceToggle("retrograde"),
          ),
          btn("Target (3)", sp.hold === "target", t("Point nose at selected target (3)"), () => this.act.spaceToggle("target")),
        ),
        h(
          "div",
          { class: "va-row" },
          el("span", "va-group-label", t("Autopilots")),
          btn("Hover (8)", sp.auto === "hover", t("Hover over surface (8)"), () => this.act.spaceToggle("hover")),
          btn("Orbit (9)", sp.auto === "circularize" || sp.auto === "orbit", t("Circularize orbit (9)"), () =>
            this.act.spaceToggle("orbit"),
          ),
          btn("Approach (0)", sp.auto === "approach", t("Automated orbital approach (0)"), () => this.act.spaceToggle("approach")),
          btn("Land (L)", sp.auto === "land", t("Automated landing (L)"), () => this.act.spaceToggle("land")),
          btn("Entry (⇧G)", sp.auto === "entry", t("Atmospheric re-entry guidance (⇧G)"), () => this.act.spaceToggle("entry")),
          btn(
            `RCS ${sp.rcsMode === "translate" ? "TRANS" : "ROT"} (⇧9)`,
            sp.rcsMode === "translate",
            t("Switch RCS rotation/translation (⇧9)"),
            () => this.act.spaceToggle("rcsMode"),
          ),
          ...(sp.hasRing
            ? [
                btn(`Ring ${sp.ringRpm.toFixed(1)} −`, false, t("Decrease Endurance centrifuge spin"), () =>
                  this.act.spaceToggle("ringDown"),
                ),
                btn("Ring +", false, t("Increase Endurance centrifuge spin"), () => this.act.spaceToggle("ringUp")),
              ]
            : []),
        ),
      );
    }
  }
}
