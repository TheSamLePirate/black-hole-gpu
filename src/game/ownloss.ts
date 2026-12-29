// Our own craft lost, and another player followed (docs/PLAN-RESEAU-APPAREILS.md): his view is not ours to cover. The screen of our loss
// (ui/craftlost.ts) — or an ejection's debrief — goes off the picture while we follow somebody, and comes back as it was, with its choices, over
// our own craft given back as it was lost: following changes the craft flown to his kind, and our helicopter's wreck was set upright by it. A loss
// told meanwhile is said in a line. No page here: the drawing, the placing and the clock are the host's (main.ts), so that the explorer of the rooms
// (tests/verify/room-heli-explore.test.ts) runs this very code.
import { captureCraft, type CraftSave, restoreCraft } from "../controller/craftsave";
import type { CameraController } from "../controls";
import { fleet } from "../fleet";
import { isHeli, type VesselId } from "../vessels";
import type { Pose } from "./place";

export interface LossHost<C> {
  camera: CameraController;
  draw(card: C): void;
  erase(): void;
  /** a loss told while another is followed: a line */
  say(why: string): void;
  /** the craft flown is of this kind now, switched at once, on no runway */
  fly(kind: VesselId): void;
  placeAt(p: Pick<Pose, "X" | "vel" | "fwd" | "up">): void;
  /** the time held as it was under the screen (not in a room: the others fly on) */
  hold(): void;
}

/** our craft as it was when we began to follow somebody */
interface Kept {
  kind: VesselId;
  at: ReturnType<CameraController["netOwn"]>;
  craft: CraftSave;
  failure: string | null;
  heli: CameraController["heliRun"];
  /** our other craft, where each was left */
  free: typeof fleet.free;
}

export class OwnLoss<C extends { why: string }> {
  private card: C | null = null;
  private away = false;
  private kept: Kept | null = null;
  private owed: { kind: VesselId; f: () => void } | null = null;

  constructor(private host: LossHost<C>) {}

  /** a screen of ours is up, or waits for our return */
  get pending() {
    return !!this.card;
  }
  /** … it waits */
  get waits() {
    return !!this.card && this.away;
  }

  raise(card: C) {
    this.card = card;
    if (this.away) this.host.say(card.why);
    else this.host.draw(card);
  }

  /** what sets our craft down again after a loss in a room (no screen there): now, or at our return */
  owe(kind: VesselId, f: () => void) {
    if (this.away) this.owed = { kind, f };
    else f();
  }

  /** one of its choices taken, another flight begun: gone */
  drop() {
    this.card = this.kept = this.owed = null;
    this.host.erase();
  }

  /** Somebody followed from now — called before the craft flown becomes his kind (ui/netsession.ts setFollow). `held`: ours goes on by itself and
   *  comes back whole (game/heldcraft.ts): its screen alone is put away. */
  begin(held = false) {
    if (this.away) return;
    this.away = true;
    if (!this.card) return;
    this.host.erase();
    if (held) return;
    const c = this.host.camera;
    this.kept = {
      kind: fleet.active,
      at: c.netOwn(),
      craft: captureCraft(c),
      failure: c.airFlight.failure,
      heli: c.heliRun,
      free: { ...fleet.free },
    };
    // (out of the switch's reach: it would set the wreck upright — controller/heliflight.ts heliLeave)
    c.heliRun = null;
  }

  /** Out of the room, alone again: under the screen the time is held, as when the craft was lost. */
  left() {
    if (this.card && !this.away) this.host.hold();
  }

  /** Nobody followed any more, our own controls again. */
  end() {
    if (!this.away) return;
    this.away = false;
    const K = this.kept;
    const owed = this.owed;
    this.kept = this.owed = null;
    if (owed) {
      if (fleet.active !== owed.kind) this.host.fly(owed.kind);
      owed.f();
      return;
    }
    if (!this.card) return;
    // (an error on the way, told by the frame's guard: the screen is there all the same — its choices are the way on)
    try {
      if (K) this.giveBack(K);
    } finally {
      this.host.hold();
      this.host.draw(this.card);
    }
  }

  private giveBack(K: Kept) {
    const c = this.host.camera;
    if (fleet.active !== K.kind) this.host.fly(K.kind);
    // (refused — the craft there cannot be left —: the screen alone)
    if (fleet.active !== K.kind) return;
    // (his was never ours to leave there — a copy of it stood where he is, its hull across the next view —; ours of his kind, back)
    fleet.free = { ...K.free };
    delete fleet.free[K.kind];
    // (a helicopter left somewhere earlier, too: ours again, whatever was lost)
    if (K.heli) c.heliRun = K.heli;
    if (K.heli && isHeli(K.kind)) c.heliShow();
    else {
      const place = K.at && c.netPlaceEarth(K.at.p, K.at.v, K.at.fwd, K.at.up);
      if (place) {
        this.host.placeAt(place);
        restoreCraft(c, K.craft);
      }
    }
    c.airFlight.failure = K.failure;
  }
}
