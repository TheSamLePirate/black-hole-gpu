// PLAN-REGLAGES-MACHINES D4 (RM7) — the machine as the game sees it, each frame: its fingerprint (the adapter's identity, the cores,
// the memory, the screen and its refresh), the class it is recognised as (quality/profiles.ts), and the profile it takes in the
// environment it is in. A recognised machine always has its budget (the frame time its governors aim at); an environment it was
// measured in adds the optimiser's precision values. An unknown machine has none: the game keeps its guessed tier (tier.ts).

import type { EnvId } from "./environment";
import { type MachineClass, type MachineFingerprint, type Profile, profileFor, recogniseMachine } from "./profiles";
import { PROFILES } from "./profiles-data";

export interface MachineState {
  fingerprint: MachineFingerprint | null;
  class: MachineClass | null;
  /** the environment's measured profile (null: none — the machine's budget alone) */
  profile: Profile | null;
}

interface AdapterLike {
  vendor: string;
  architecture: string;
  description: string;
}

export class MachineNow {
  state: MachineState = { fingerprint: null, class: null, profile: null };
  private known = false;

  /** this frame's: null while the display's refresh is not yet measured, or for an unknown machine */
  update(
    adapter: AdapterLike | null | undefined,
    refreshMs: number,
    env: EnvId | null,
    tierLevel?: number,
  ): { settings: Profile["settings"] } | null {
    if (!adapter) return null;
    // (taken again while the refresh measured changes — it settles down from the boot's slow frames: quality-policy displayRefresh —,
    // or the tier — measured up or down by its governor: EW1's class is told by it)
    if (
      refreshMs > 0 &&
      (!this.known ||
        Math.abs(refreshMs - (this.state.fingerprint?.refreshMs ?? 0)) > 0.05 ||
        tierLevel !== this.state.fingerprint?.tierLevel)
    ) {
      const nav = globalThis.navigator as (Navigator & { deviceMemory?: number }) | undefined;
      const scr = globalThis.screen;
      const fp: MachineFingerprint = {
        vendor: adapter.vendor,
        architecture: adapter.architecture,
        description: adapter.description,
        cores: nav?.hardwareConcurrency ?? 0,
        memoryGB: nav?.deviceMemory ?? 0,
        screen: [scr?.width ?? 0, scr?.height ?? 0],
        dpr: globalThis.devicePixelRatio ?? 1,
        refreshMs: +refreshMs.toFixed(2),
        windows: /^win/i.test(
          (nav as (Navigator & { userAgentData?: { platform?: string } }) | undefined)?.userAgentData?.platform ?? nav?.platform ?? "",
        ),
        tierLevel,
      };
      this.state.fingerprint = fp;
      this.state.class = recogniseMachine(fp);
      this.known = true;
    }
    const c = this.state.class;
    if (!c) return null;
    this.state.profile = profileFor(c.id, env, PROFILES);
    // (one object a class: the caller tells a change of profile by identity — main.ts makes its targets again on one)
    if (this.budgetOnly?.c !== c) this.budgetOnly = { c, p: { settings: { realtimeBudget: Math.round(1000 / c.aimFps) } } };
    return this.state.profile ?? this.budgetOnly.p;
  }
  private budgetOnly: { c: MachineClass; p: { settings: Profile["settings"] } } | null = null;
}

export const machineNow = new MachineNow();
