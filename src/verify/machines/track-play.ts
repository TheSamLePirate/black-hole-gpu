// A GIS track's playback, as a declared machine (docs/PLAN-DRONE-AAA.md D2, D6): the spec of gis/track-play.ts TrackPlayer — the ▶
// of a drone flight's layer. Its states: idle (nothing shown), preparing (the ground near the track loading), playing, paused,
// ended (a single playback at its end), refused (the preparation failed, its reason said). Its events: the player's (▶, ⏸, the
// time dragged, stopped by ⌫ or the layer removed), the preparation's outcome, and the clock's step.
import { defineMachine } from "../machine";
import type { TrackPlayEvent, TrackPlayState } from "../../gis/track-play";

export const TRACK_PLAY_MACHINE = defineMachine<TrackPlayState, TrackPlayEvent>({
  id: "track-play",
  text: "A GIS track's playback (gis/track-play.ts TrackPlayer): the drone flown again along its track, ▶ in its layer",
  initial: "idle",
  states: ["idle", "preparing", "playing", "paused", "ended", "refused"],
  events: ["play", "ready", "refuse", "pause", "stop", "seek", "step"],
  transitions: [
    { from: "idle", event: "play", to: ["preparing"] },
    { from: "ended", event: "play", to: ["preparing"], note: "from the start again" },
    { from: "refused", event: "play", to: ["preparing"], note: "tried again" },
    { from: "paused", event: "play", to: ["playing"] },
    { from: "*", event: "play", to: ["="] },
    { from: "preparing", event: "ready", to: ["playing"] },
    { from: "*", event: "ready", to: ["="] },
    { from: "preparing", event: "refuse", to: ["refused"] },
    { from: "*", event: "refuse", to: ["="] },
    { from: "playing", event: "pause", to: ["paused"] },
    { from: "preparing", event: "pause", to: ["idle"], note: "nothing shown yet: cancelled" },
    { from: "*", event: "pause", to: ["="] },
    { from: "*", event: "stop", to: ["idle"], note: "⌫, the layer removed, the GIS hidden, the camera taken off the drone" },
    { from: "ended", event: "seek", to: ["paused", "ended"], note: "paused where dragged, unless at the very end" },
    { from: "*", event: "seek", to: ["="] },
    { from: "playing", event: "step", to: ["playing", "ended"], note: "ended: a single playback reaching its end" },
    { from: "*", event: "step", to: ["="] },
  ],
});
