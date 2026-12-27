# The H145

Everything in this folder is derived from **FlightGear's EC145 / H145M** (archived at
<https://github.com/OPEN-SOURCE-FGFS-ARCHIVE/ec145>, revision `a5533a6a82c2c9da0a583010233c75ed0d275fa1`, the FlightGear UK hangar's
release), by Melchior Franz, Heiko Schulz, Maik Justus, StuartC, Martien van der P. and litzi (its `ec145-set.xml`), licensed under the
**GNU General Public License, version 2** (GNU GPL v2: `LICENSE`, here). These derived files are distributed under the same licence.

| File | From | Made by |
|---|---|---|
| `h145.bin` | `Models/ec145.ac` (the hull, the doors, the cabin), `Models/tail-m.ac` (the Fenestron's boom, its fin), `Models/mainrotor/hub.ac` (the mast, the swashplate), `Models/Divers/LandingLight/landinglight.ac`, `Models/Divers/Seats/seat.ac` | `scripts/build-h145.py` (Blender; with `scripts/a320/fgac.py`, `scripts/shuttle/smooth.py`) |
| `rig.json` | the moving parts, readable | `scripts/build-h145.py` |
| `h145-albedo-{0,1,2}.ktx2`, `h145-normal-{0,1,2}.ktx2` | `Models/liveriesH/*` (the panel lines and rivets kept, the paint not), the inside's textures named in `scripts/h145/layers.py` | `scripts/build-h145-maps.py`, `scripts/h145/layers.py` |

| in `h145.bin` and `h145-albedo-1.ktx2`: its two pilots | `Models/People/general_pilot.{ac, png}` of FlightGear's EC130 (FGAddon revision 21724, GPL v2 or later: `assets/ec130/README.md`) | the same scripts |
| `h145-cockpit.bin` | `Models/mainpanel/ec145-main-panel.ac`, `Models/instruments/{warn-D2/warn, compass/compass, GTN750/gtn750, GTN750/gtn750-1, audiopanel/audiopanel, ccp/ccp, ap/ap-m, overhead/overhead}.ac`, `Models/collective.ac`, `Models/cyclic.ac`, and the switches' axes of their XML files | `scripts/build-h145-cockpit.py` |
| `h145-cockpit-0.ktx2` | the textures of those panels (`SHEET` in the same script), one sheet | `scripts/build-h145-cockpit.py`, basisu |

**Changes**: the AC3D files read and turned into the game's frame (x to the craft's left, y up, z its nose; the belly at y = 0, the mast at
z = 0); the coarse hull smoothed, its doors and glass with it; the moving parts put under a rig of ours (`src/heli/pose.ts` drives it, its
nodes evaluated by `src/a320/rig.ts`); ambient occlusion baked per vertex; the textures gathered into three layers and encoded as KTX2.

**The cockpit**: the panels put where the source's XML files put them; each key of the displays' bezels a piece of its own; the lamps in two
pieces, out and lit; the sticks' grips black where the source has them red; what no eye in the cockpit sees left out; its controls written
anew (`CONTROLS`), its displays all ours (`src/heli/du/`: none of the source's canvases, SVG or Nasal files is used).

**Ours**: the main rotor (the H145 D-3's five bearingless blades of 10.80 m, where the source has the older craft's four), the Fenestron's
ten blades, the discs of the turning rotors, the house's "Kerr" livery and its registration F-HKER (fictitious). No operator's livery is kept.

**The source form**: the files above in the archive's repository, with the build scripts named.

Binary (little endian, gzip): as `assets/a320/a320.bin`; its materials in the header of `scripts/build-h145.py`.
