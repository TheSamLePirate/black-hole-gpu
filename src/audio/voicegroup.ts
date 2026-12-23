// A group of continuous voices that sleeps (docs/AUDIO.md « Coût »): an audio graph computes every node that reaches the output,
// heard or not — the game's jet, drone, rain, station and thrusters cost 9 % of a core over an empty sky. A group is wired to its
// bus only while something in it is heard; silent for a while, it is unplugged, and the audio thread no longer sees it.

/** how long a silent group stays wired [s]: its slowest gain (0.6 s) long at rest */
export const LINGER_S = 5;

export class VoiceGroup {
  readonly out: GainNode;
  /** wired to its bus: computed */
  awake = false;
  /** the pitches its Doppler shifts */
  readonly detune: AudioParam[] = [];
  private heardAt = 0;

  constructor(
    ctx: BaseAudioContext,
    readonly to: AudioNode,
  ) {
    this.out = ctx.createGain();
  }

  /** Something in it is heard now, or not (`t`: the audio clock). Whether its voices are still to be set. */
  hear(on: boolean, t: number): boolean {
    if (on) {
      this.heardAt = t;
      if (!this.awake) {
        this.awake = true;
        this.out.connect(this.to);
      }
    } else if (this.awake && t - this.heardAt > LINGER_S) {
      this.awake = false;
      this.out.disconnect();
    }
    return this.awake;
  }
}
