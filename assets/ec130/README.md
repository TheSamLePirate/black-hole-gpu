# The EC130 (Airbus H130, EC130 T2)

Everything in this folder is derived from **FlightGear's EC130** (FGAddon, `Aircraft/ec130`, revision 21724:
<https://sourceforge.net/p/flightgear/fgaddon/21724/tree/trunk/Aircraft/ec130/>), by Heiko Schulz (model, systems), Melchior Franz (Nasal) and
Michael Habarta (model details, animations, liveries), licensed under the **GNU General Public License, version 2 or, at your option, any
later version** (GNU GPL v2 or later). These derived files are distributed under version 2 of it (`LICENSE`, here).

| File | From | Made by |
|---|---|---|
| `ec130.bin` | `Models/ec130b4_t2.v2.ac` (the T2's hull, doors, cabin, skids), `Models/Rotor/rotor.ac` (the mast, the hub, the swashplate), `Models/People/{general_pilot, passenger_*}.ac` | `scripts/build-ec130.py` (Blender; with `scripts/heli/craft.py`, `scripts/a320/fgac.py`, `scripts/shuttle/smooth.py`) |
| `rig.json` | the moving parts, readable | `scripts/build-ec130.py` |
| `ec130-albedo-{0,1}.ktx2`, `ec130-normal-{0,1}.ktx2` | `Models/Liveries_ec130t2/*` (the seams, the grilles and the hatches kept, the paint not), the people's and the panel's textures (`scripts/heli/ec130_layers.py`) | `scripts/build-ec130-maps.py`, `scripts/heli/paint.py`, basisu |
| `ec130-cockpit.bin` | `Models/interior_b4_t2.ac`, `Models/Instruments/{MagCompass, AI, ASI, ALT, kcs55, VSI, Turn, Clock, CWS, Lighting, VEMD, Enginepanel, kx165, GTX328, GNS430, Tach, Breakers, SCU, Levers}/*.ac`, their places and axes read from their XML files | `scripts/build-ec130-cockpit.py`, `scripts/heli/cockpit.py` |
| `ec130-cockpit-0.ktx2` | the textures of those instruments (`SHEET` in the same script), one sheet, with our dials | `scripts/build-ec130-cockpit.py`, `scripts/heli/dials.py`, basisu |

**Changes**: the AC3D files read and turned into the game's frame (x to the craft's left, y up, z its nose; the skids at y = −0.49, the mast at
z = 0); the coarse hull smoothed; the moving parts put under a rig of ours (`src/heli/pose.ts` drives it); ambient occlusion baked per vertex;
the textures gathered into layers and encoded as KTX2.

**Left in the source**: the B4's doors and air intake, the wide holds, the baskets, the hoist, the floats, the snow shoes, the stretcher, the
searchlight, the second set of controls.

**Ours**: the three blades (10.69 m across) and the Fenestron's ten, the discs of the turning rotors; the instruments' faces, the horizon's
picture and the warning panel's legends (`dials.py`); every control's name and range (`CONTROLS`); the displays (`src/heli/du/ec130.ts`: none
of the source's canvases, SVG or Nasal files is used); the flight, its systems and its sound; the "KERR TOUR" livery and its registration
F-HTOU (fictitious). No operator's livery is kept.

**The source form**: the files above in FGAddon, with the build scripts named.

Binary (little endian, gzip): as `assets/a320/a320.bin`.
