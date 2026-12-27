// What bare metals mirror at normal incidence — their F0, a metal's only colour —, from their complex indices measured over the visible,
// weighed by the eye's response under D65: Filament's table (« Physically Based Rendering in Filament », specular colour; its tool
// specular-color over refractiveindex.info's data), sRGB. The shaders write them linear as constants of the same names (ship.wgsl,
// jwst.wgsl): tests/metals.test.ts holds them to this table. A painted, anodised or heat-stained part has its own colour, not these.

/** sRGB, 8 bits */
export const METALS = { ALUMINIUM: 0xe8eaea, STEEL: 0xc4c6c6, GOLD: 0xffd891 } as const; // (STEEL: iron's)

/** a colour's linear light, by channel */
export const linearOf = (hex: number) =>
  [16, 8, 0].map((s) => {
    const v = ((hex >> s) & 255) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
