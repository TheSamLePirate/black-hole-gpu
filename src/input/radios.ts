// The FPV radios as the page reads them (PLAN-DRONE-SIM-AAA DS3): the first radio plugged in (input/radio.ts isRadio), read through
// its profile — the player's calibration kept in the browser, else the radio's preset (AETR, AUX1 arm, AUX2 mode, AUX3 turtle) — each
// frame. A radio is claimed: neither the pad path nor the HOTAS profiles read it (input/devices.ts).

import { sharedPad } from "../gamepad";
import { store } from "../util/storage";
import type { DeviceSnapshot } from "./axes";
import { snapshotDevices } from "./devices";
import { isRadio, type RadioProfile, type RadioRead, radioPreset, readRadio } from "./radio";

const STORE = "kerr.radios";

/** The player's radio profiles (their calibrations), by model. */
export function storedRadios(): Map<string, RadioProfile> {
  try {
    const raw = JSON.parse(store.get(STORE) ?? "[]") as RadioProfile[];
    return new Map(raw.filter((p) => p && typeof p.model === "string" && p.sticks && Array.isArray(p.aux)).map((p) => [p.model, p]));
  } catch {
    return new Map();
  }
}

export class RadioControls {
  private own = storedRadios();
  /** the controllers' screen open: the radio being set flies nothing (as PadControls.suspended) */
  suspended = false;

  constructor(private list: () => readonly Gamepad[] = () => sharedPad().list()) {}

  /** The radio plugged in now (its snapshot) and its profile (the player's, else its preset), or null. */
  find(): { d: DeviceSnapshot; p: RadioProfile } | null {
    const d = snapshotDevices(this.list()).find((x) => isRadio(x));
    if (!d) return null;
    return { d, p: this.own.get(d.model) ?? radioPreset(d) };
  }

  /** This frame's sticks and switches from the radio, or null without one. */
  read(): RadioRead | null {
    if (this.suspended) return null;
    const f = this.find();
    return f ? readRadio(f.d, f.p) : null;
  }

  /** A calibration kept (the player's, for its model). */
  save(p: RadioProfile) {
    this.own.set(p.model, p);
    store.set(STORE, JSON.stringify([...this.own.values()]));
  }

  /** A model's calibration dropped (back to its preset). */
  forget(model: string) {
    this.own.delete(model);
    store.set(STORE, JSON.stringify([...this.own.values()]));
  }
}
