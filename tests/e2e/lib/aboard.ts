// The Ranger put where a scene looks: since 31 Dec 2026 a scene to look at has no craft (src/settings.ts sceneOf); a test that flies,
// walks out of a craft or measures with its hull in the image asks for one here — the scene as it was until then.

/** the settings that put the Ranger in a scene, on its hull's view (page code: after `...__bh.presets[…],`, before the test's own) */
export const WITH_RANGER = `ship: true, vessel: "ranger", shipMount: "dorsal", rotation: "orbit"`;

/** page code: the scene applied with the Ranger in it, under a name of its own */
export const aboard = (scene: string) => {
  const own = `${scene} · aboard`;
  return `(__bh.presets[${JSON.stringify(own)}] = { ...__bh.presets[${JSON.stringify(scene)}], ${WITH_RANGER} }, __bh.game.preset(${JSON.stringify(own)}), 1)`;
};
