# The Space Shuttle

Derived from two sources, not kept in the repository:

- **FlightGear's SpaceShuttle** (FGAddon, revision 19798) — its `AUTHORS`: the exterior model from NASA's (public domain), adapted by
  Herbert Wagner, extended by Richard Harrison, Wayne Bragg and japreja; the exterior skin by Wolf (Space Shuttle Ultra), fitted by Snax. Its models
  are under the **GNU General Public License**, no version named; its exterior skin is used there « with approval » of its author, its cockpit
  model « with permission ». These derived files are distributed under the same licence. **None of its files marked « version 3 or later » is
  used** (its flight model, `shuttle.xml`, and `Engines/`): the game's A320 is version 2 only.
- **NASA 3D Resources** (<https://github.com/nasa/NASA-3D-Resources>, 25 Dec 2026): « free and without copyright » (its README).

The game's flight model of the Shuttle owes nothing to these: its aerodynamics are NASA's wind-tunnel measurements (public domain:
`scripts/shuttle/wind-tunnel.txt`, `scripts/build-shuttle-aero.ts`), its inertias NASA TP-1011's.

| File | From | Made by |
|---|---|---|
| `orbiter.bin`, `rig.json` | the orbiter's AC3D models and the animations of its model XML files | `scripts/build-shuttle.py` (Blender), with `scripts/shuttle/smooth.py`, `scripts/a320/fgac.py`, `fgrig.py` |
| in `orbiter.bin`: the docking system's ring, its struts | **ours**, drawn after NASA's figures (`docking_ring()`) | `scripts/build-shuttle.py` |
| in `orbiter.bin`: the robot arm | FlightGear's `PayloadBay/rmsArm` | the same |
| `hubble.bin`, its first part: Hubble | FlightGear's `PayloadBay/HST/hst.ac`, its textures in the atlas | the same |
| `hubble.bin`, its second part: its berth (the « Flight Support System ») | NASA 3D Resources, « Hubble SM4 Carriers » (`fss.3ds`), free and without copyright | the same, with `scripts/shuttle/fss.py` |
| `stack.bin` | the external tank and one solid rocket booster | the same |
| `shuttle-albedo-{0,1,2}.ktx2`, `shuttle-normal-{0,1,2}.ktx2` | the 16 384 × 8 192 skin (two layers), the small parts' textures (the atlas, layer 2) | `scripts/build-shuttle-maps.py`, `scripts/shuttle/atlas.py` |
| `shuttle-cockpit.bin` | the flight deck and its optical alignment sight (`coas.ac`): their AC3D models, its animations and its controls' XML files | `scripts/build-shuttle-cockpit.py`, thinned by `scripts/shuttle/thin-deck.ts` |
| `shuttle-cockpit-{0,1}.ktx2` | the panels' engravings, **drawn anew** as vectors: lines and lettering | `scripts/shuttle/panels.py` from `scripts/shuttle/panels-{fwd,aft}.json.gz` |

**The flight deck.** Its geometry is Chris Kuhn's « Space Shuttle flight deck » (blendswap 74692), **CC BY 3.0**
(<https://creativecommons.org/licenses/by/3.0/>), adapted for FlightGear by Richard Harrison and Wayne Bragg (GPL). Changes here: the panels
laid on two sheets, thinned from 1.1 million to 454 000 triangles, the controls named and cleaned, the head-up displays' picture planes left out.
FlightGear's panel sheets are retouched photographs with no licence declared: **they are neither shipped nor read by the game**. What is
engraved was read on them, then drawn again with the typeface Jost (SIL Open Font License 1.1, © The Jost* Project Authors); the font itself is
not shipped, only the letters' shapes in the pictures.

**Changes**: read and turned into the game's frame (x to the craft's left, y up, z its nose; the belly at y = 0); the coarse hull subdivided
into smooth curves; the wheels thinned; ambient occlusion baked per vertex; FlightGear's animations kept as a rig evaluated by
`src/a320/rig.ts`; the maps re-encoded as KTX2 (UASTC).

**Left out**: the cockpit's panorama photographs (no licence declared).

The skin carries NASA's insignia and the name « Atlantis », which belong to their owners: NASA does not endorse this game.

Binary: the header of `scripts/build-shuttle.py` (« SHTL »).
