// The bounds of the settings the generic schema (ui/schema.ts) does not carry — those set by a dedicated surface — in one place,
// read by that surface and by every other way in (TARS's set_settings — ai/settings-tools.ts checkSetting): the camera
// panel's voyage. Before V9 (docs/PLAN-VERIFICATION-REELLE.md) the panel held them alone and TARS took any number: a voyage at
// five times the speed of light.

/** The voyage's figures (camera panel › Voyage): peak speed [c], duration [s], proper acceleration [g]. */
export const VOYAGE_NUM = {
  voyageBeta: { min: 0.001, max: 0.9999, step: 0.01 },
  voyageSeconds: { min: 1, max: 1e9, step: 60 },
  voyageG: { min: 0.01, max: 1e9, step: 1000 },
} as const;

/** The voyage's playback lengths [s] (0: real time). */
export const VOYAGE_WALLS = [10, 20, 40, 60, 120, 0] as const;

/** The settings outside the schema that only their own surface sets, and which: TARS is sent there. */
export const OWN_SURFACE: Record<string, string> = {
  quality: "the quality presets (set_settings' `quality`)",
  weather: "the weather panel",
  voyageBy: "the camera panel's Voyage",
  voyageWho: "the camera panel's Voyage",
  subjectView: "the camera panel",
  issView: "the camera panel (ISS live)",
  cockpitPages: "the F-35's cockpit displays",
  flowPeriod: "nothing — internal state",
};
