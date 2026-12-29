import { describe, expect, test } from "bun:test";
import { deckSync, type DeckGame } from "../src/a320/deckgame";
import type { Props } from "../src/a320/rig";
import { controlStates } from "../src/cockpit/state";
import { defaultSettings } from "../src/settings";
import { describeCraftStatus, type VisualAssistSnapshot } from "../src/ui/visual-assist-pure";

describe("Visual Copilot Deck & Wheel <-> 3D Cockpit Bijection (V1–V3)", () => {
  test("A320 plain-language status & contextual coaching across flight phases", () => {
    const base: VisualAssistSnapshot = {
      kind: "a320",
      vesselName: "A320-214",
      onGround: true,
      aglFt: 0,
      iasKt: 0,
      anyAuto: false,
      a320: {
        ap: false,
        athr: false,
        fd1: true,
        fd2: true,
        loc: false,
        appr: false,
        exped: false,
        vert: "SRS",
        lat: "RWY",
        spd: 250,
        spdManaged: true,
        mach: null,
        hdg: 270,
        alt: 5000,
        vs: 0,
        fpa: null,
        flapLever: 0,
        gearDown: true,
        speedBrake: 0,
        spoilersArmed: false,
        autobrake: 0,
        reverse: false,
        park: true,
        easyTakeoff: false,
        route: true,
        throttle: 0,
      },
    };
    const gnd = describeCraftStatus(base);
    expect(gnd.summary.fr).toContain("Frein de parc serré");
    expect(gnd.nextTip?.fr).toContain("Décollage facile");

    const lowClimb = describeCraftStatus({ ...base, onGround: false, aglFt: 60, iasKt: 155 });
    expect(lowClimb.nextTip?.fr).toContain("100 ft");

    const apOn = describeCraftStatus({
      ...base,
      onGround: false,
      aglFt: 3200,
      iasKt: 250,
      anyAuto: true,
      a320: { ...base.a320!, ap: true, athr: true, lat: "NAV", vert: "OP CLB", gearDown: false },
    });
    expect(apOn.summary.fr).toContain("AP1 engagé");
    expect(apOn.summary.fr).toContain("OP CLB");
    expect(apOn.nextTip?.fr).toContain("Pousser = mode géré");
  });

  test("F-35 and Spacecraft plain-language status", () => {
    const f35 = describeCraftStatus({
      kind: "f35",
      vesselName: "F-35B",
      onGround: false,
      aglFt: 4500,
      iasKt: 380,
      anyAuto: true,
      f35: {
        ap: true,
        athr: true,
        hdg: 180,
        alt: 1500,
        spd: 195,
        nav: true,
        ils: false,
        stovl: false,
        ab: false,
        gearDown: false,
        flaps: 0,
        airBrake: 0,
        recovering: false,
        autoTakeoff: false,
      },
    });
    expect(f35.summary.fr).toContain("NAV");
    expect(f35.summary.fr).toContain("HDG 180°");

    const sp = describeCraftStatus({
      kind: "space",
      vesselName: "Ranger",
      onGround: false,
      aglFt: 999999,
      iasKt: 0,
      anyAuto: true,
      space: {
        sas: true,
        assist: true,
        hold: "prograde",
        auto: "circularize",
        rcsMode: "translate",
        hasRing: false,
        ringRpm: 0,
        recovering: false,
        docked: false,
      },
    });
    expect(sp.summary.fr).toContain("SAS");
    expect(sp.summary.fr).toContain("Translation");
  });

  test("V1 bijection: deckSync writes wheel/keyboard A320 levers & switches back to 3D cockpit Props", () => {
    const P: Props = {};
    const game = {
      settings: { navLights: true, strobeLights: true, landingLights: false, cabinLight: 0.5 },
      craft: {
        gearDown: true,
        pilot: { throttle: 0.6 },
        airBrake: 0.5,
        a320Splr: "armed",
        a320Reverse: 1,
        a320Park: true,
        a320: { autobrake: 2 } as unknown as DeckGame["craft"]["a320"],
        onWheels: () => true,
      },
      setGear: () => {},
      fmgc: () => ({ F: { exped: true, deckProps: () => ({ "it-autoflight/output/ap1": 1 }) } as never, i: null }),
      mcdu: () => null,
      flaps: () => {},
      toast: () => {},
      changed: () => {},
    } satisfies DeckGame;

    deckSync(game, P);
    expect(P["controls/flight/speedbrake"]).toBe(0.5);
    expect(P["controls/flight/speedbrake-arm"]).toBe(1);
    expect(P["controls/gear/brake-parking"]).toBe(1);
    expect(P["controls/gear/gear-down"]).toBe(1);
    expect(P["controls/engines/engine/reverser"]).toBe(1);
    expect(P["controls/autobrake/mode"]).toBe(2);
    expect(P["it-autoflight/output/exped"]).toBe(1);
    expect(P["it-autoflight/output/ap1"]).toBe(1);
  });

  test("V1 bijection: 3D cockpit apOff lights up for ANY active aircraft or spacecraft automation", () => {
    const s = defaultSettings();
    const makeCam = (overrides: Record<string, unknown> = {}) =>
      ({
        pilot: { auto: "none", hold: "none", assist: false, sas: false },
        airFlight: { cfg: { flaps: 0 } },
        airInfo: () => ({ gearWarn: false }),
        gearDown: false,
        gearExt: 0,
        airBrake: 0,
        rcsMode: "rotate",
        systemsInfo: () => ({ failures: [] }),
        nav: { on: { l: false, v: false } },
        jetModes: { alt: null, hdg: null, spd: null },
        ...overrides,
      }) as never;

    expect(controlStates(makeCam(), s).apOff!.lit).toBe(0);
    expect(controlStates(makeCam({ a320To: { phase: "roll" } }), s).apOff!.lit).toBeGreaterThan(0);
    expect(controlStates(makeCam({ warAuto: true }), s).apOff!.lit).toBeGreaterThan(0);
    expect(controlStates(makeCam({ spaceRecover: {} }), s).apOff!.lit).toBeGreaterThan(0);
    expect(controlStates(makeCam({ a320Fmgc: { ap: true, athr: false } }), s).apOff!.lit).toBeGreaterThan(0);
  });
});
