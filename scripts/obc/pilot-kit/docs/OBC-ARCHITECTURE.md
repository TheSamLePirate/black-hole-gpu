# OBC Architecture, I/O Channels & SDK Reference

This document describes every interface connecting the Linux guest to the **Black Hole GPU** WebGPU simulator.

---

## 1. Host Bridge Overview

The browser runs Linux `aarch64` inside a dedicated Web Worker (`Unkernel`) and connects it to the live simulator through **three channels**:

1. **9p Host Mount (`/obc`)** — Always available from millisecond 0, works from shell, Python, Node.js, Bun, Rust, C, or any process.
2. **`AF_VSOCK` Stream (`CID 2`, port `4747`)** — Low-latency bidirectional newline-delimited JSON RPC for high-frequency control loops.
3. **Virtual Devices** — Serial TTY (xterm HUD + `100×26` 3D cockpit mirror), `/dev/fb0` (`kwfb` 512×512 XRGB8888 framebuffer), `/dev/dsp` / ALSA (optional WebAudio bridge), `/dev/tau` (symlink to `/obc/tau`).

---

## 2. The `/obc` 9p Filesystem Map

| Path | Mode | Direction | Description |
|---|---|---|---|
| `/obc/telemetry.json` | `0444` | Host → Guest | Live `ObcTelemetry` v1 JSON refreshed at **4 Hz (250 ms)**, 15 Hz while a program draws on `/dev/fb0`; written over in place, one page: read it with `O_DIRECT` in a loop (a plain read may be 1 s old), fixed 4096-byte space-padded |
| `/obc/craft.json` | `0444` | Host → Guest | The craft flown now: its name, its telemetry block, its programs, **its orders** (each with its number's bounds) |
| `/obc/tau` (`/dev/tau`) | `0444` | Host → Guest | Relativistic time dilation `key=value` (`dtau_dt`, `proper_time_s`, `sim_time_s`, `warp`, `frozen`, `body`) |
| `/obc/status.json` | `0444` | Host → Guest | OBC runtime status (`phase`, `distro`, `memoryMiB`, `fbActive`, `fbWidth`, `fbHeight`, `fbFps`, `wispUrl`, `commandsHandled`) |
| `/obc/cmd` | `0666` | Guest → Host | Fast flight-control command sink (newline-delimited JSON, validated & applied immediately) |
| `/obc/last_result.json` | `0444` | Host → Guest | Result of the most recent `/obc/cmd` write (`{"ok":true,"msg":"..."}`) |
| `/obc/rpc/<id>.req` | new file | Guest → Host | Keyed `__bh` & TARS RPC request (`BhRpcRequest`, one JSON line ending with `\n`; `<id>` = `<lang>-<pid>-<nonce>-<seq>`) |
| `/obc/rpc/<id>.res` | `0444` | Host → Guest | Its reply (`BhRpcResponse`, atomic rename); delete it once read (swept after 60 s) |
| `/obc/rpc_req` | `0666` | Guest → Host | Legacy single-slot request (older hosts without `/obc/rpc`) |
| `/obc/rpc_res` | `0444` | Host → Guest | Every reply, last one wins (fallback; match your `id`) |
| `/obc/bin/obc-rs` | `0755` | Read-only | Native static `aarch64` Rust multi-call binary (12 Ratatui TUIs & `/dev/fb0` apps) |
| `/obc/scripts/*` | `0755` | Read-only | All 28 built-in OBC CLI/TUI/FB0 wrapper & utility scripts |
| `/obc/lib/*` | `0644` | Read-only | Zero-dependency SDKs: `obc.py` (`PYTHONPATH`), `obc.mjs` (`NODE_PATH`), `bh-cli.mjs` |
| `/obc/pilot-kit/*` | `0444` | Read-only | Canonical copy of these docs & skills synced into `/home/pilot/` on boot |

> **Important 9p rule**: Never assume `/obc/telemetry.json` is unpadded — it is padded with trailing spaces to 4095 chars + `\n` so `st_size` stays constant across refreshes (preventing Linux 9p read truncation). Always `.trim()` before parsing, and keep your previous parsed snapshot if a concurrent rename causes a transient read error.

---

## 3. Exact `/obc/telemetry.json` Schema (`ObcTelemetry` v1)

```json
{
  "v": 1,
  "wall_ms": 1763850000000,
  "sim_time_s": 124.5,
  "sim_dt": 0.0167,
  "warp": 1,
  "frozen": false,
  "dtau_dt": 0.999999997,
  "proper_time_s": 124.5,
  "vessel_id": "f35",
  "vessel_kind": "aircraft",
  "activity": "flight",
  "commands": true,
  "body": "earth",
  "units": "metric",
  "position": {
    "lat_deg": 48.9694,
    "lon_deg": 2.4414,
    "height_ellipsoid_m": 1020.4,
    "altitude_msl_m": 975.1,
    "height_over_ground_m": 910.0
  },
  "attitude": {
    "heading_deg": 248.2,
    "pitch_deg": -7.5,
    "roll_deg": -29.7
  },
  "flight": {
    "true_airspeed_mps": 241.8,
    "ground_speed_mps": 240.2,
    "vertical_speed_mps": -12.4,
    "mach": 0.72,
    "dynamic_pressure_pa": 34200,
    "alpha_deg": 3.2,
    "beta_deg": 0.1,
    "g_load": 1.28,
    "stalled": false,
    "on_ground": false,
    "hull_temp_k": 291.4
  },
  "orbit": {
    "body": "earth",
    "apoapsis_m": 435000,
    "periapsis_m": 399600,
    "semi_major_m": 6788300,
    "eccentricity": 0.0026,
    "inclination_deg": 24.0,
    "period_s": 5575,
    "speed_mps": 7663,
    "altitude_m": 401200
  },
  "systems": {
    "throttle": 0.72,
    "fuel_frac": 0.94,
    "fuel_kg": 6120,
    "gear": 0,
    "flaps": 0,
    "sas": true,
    "autopilot": "none",
    "hold": "none",
    "rcs_mode": "rotate"
  },
  "nav": {
    "target": "Moon",
    "runway": {
      "ident": "25",
      "name": "Paris Le Bourget",
      "dist_m": 6670,
      "loc_deg": -0.18,
      "gs_deg": 0.12,
      "elev_m": 66
    }
  },
  "space": null,
  "shuttle": null,
  "jet": {
    "variant": "B",
    "thrust_n": 84000,
    "afterburner": 0,
    "fuel_flow_kgps": 1.9,
    "bingo_kg": 1400,
    "g_limit": 7,
    "stovl": null,
    "ap_alt_m": 1800,
    "ap_heading_deg": 250,
    "ap_speed_mps": null,
    "nav_lateral": false,
    "nav_vertical": false,
    "radar_mode": "TWS",
    "lock": null,
    "weapon": "aim120",
    "armed": false,
    "stores": "",
    "damage": 0
  },
  "airliner": null,
  "helicopter": null,
  "drone": null
}
```

- `vessel_id`: `"ranger"`, `"lander"`, `"endurance"`, `"shuttle"`, `"f35"`, `"a320"`, `"h145"`, `"ec130"`, `"drone"`.
- `vessel_kind`: `"spacecraft"`, `"aircraft"`, `"helicopter"`, `"drone"`, or `"free"`: none flown.
- `activity`: `"flight"`, `"free"` (looking round), `"foot"`, `"spectator"`, `"passenger"` (a craft he does not fly: another player's, or his own abandoned). Only in `"flight"` are commands taken.
- `commands`: `false` when commands are refused — nobody flies, or the pilot pressed **Backspace** (he has the controls; they come back when he types in the terminal or starts a program). Reading never stops.
- **The craft's own block** — exactly one is not `null`:

| Block | Craft | What is in it |
|---|---|---|
| `space` | Ranger, Lander, Endurance | battery, oxygen, scrubber, crew, engine and thruster health, failures, what it is docked to, the Endurance's ring |
| `shuttle` | Space Shuttle | phase (`pad` … `landed`), count or mission clock, next event, stage, engines, tank, abort, OMS and RCS left, DAP, bay doors, arm, chute, fuel cells, hydraulics, the plan it flies by itself |
| `jet` | F-35 | thrust, afterburner, fuel flow, autopilot selections, radar mode, lock, weapon, stores, damage |
| `airliner` | A320 | AP1/AP2, A/THR, the FCU's windows (SI), the FMA's modes active and armed, flight phase, flap lever, brakes |
| `helicopter` | H145, EC130 | mode, what it holds, rotor, torques (1 = 100 %), radio altitude, drift, vortex ring, upper modes, where it goes, the load, lamps |
| `drone` | the drone | armed, mode, why it cannot arm, pack and cell volts, motors' rpm, propellers, home's distance and bearing, gimbal |

- `units`: the player's display units, `"metric"` (default: m, m/s, km) or `"imperial"` (ft, kt, NM, ft/min). Show heights, speeds and distances in them (`state.units` — an `obc.Units` — in Python, `unitsOf(tel.units)` in Node, `Telemetry::unit_sys()` in Rust; `OBC_UNITS=imperial` forces one program). Every other field stays SI.
- The field list is `TELEMETRY_FIELDS` in `obc.py` / `obc.mjs` (checked against the host type by a contract test).
- `orbit`: `null` when not in a Keplerian orbit; object when orbiting a body.
- `nav.target`: the target's name, or `null`; `nav.runway`: nullable object.

---

## 4. Fast Flight Control Channel (`/obc/cmd`)

Write one JSON object per line to `/obc/cmd` (supports both explicit `{ "kind": ... }` and shorthand):

| Kind | Payload | Shorthand | Constraints |
|---|---|---|---|
| `throttle` | `{"kind":"throttle","value":0.75}` | `{"throttle":0.75}` | Clamped `[0, 1]` |
| `stick` | `{"kind":"stick","pitch":0.2,"roll":-0.3,"yaw":0,"duration_ms":250}` | `{"pitch":0.2,"roll":-0.3}` | Axes `[-1, 1]`, duration `[20, 5000]` ms |
| `autopilot` | `{"kind":"autopilot","mode":"circularize"}` | `{"autopilot":"circularize"}` | Allowed: `none`, `off`, `hover`, `circularize`, `approach`, `orbit`, `node`, `transfer`, `land`, `takeoff`, `dock`, `entry`, `burns`, `keep`, `ap`, `ils`, `hold`, `tf`, `goAround` — translated into the flown craft's own order, refused in words when it has none |
| `order` | `{"kind":"order","id":"hdg","value":270}` | — | One of the flown craft's orders (`/obc/craft.json`), its number within the bounds there. **Any craft: use this one first** |
| `hold` | `{"kind":"hold","mode":"prograde"}` | `{"hold":"prograde"}` | Allowed: `none`, `off`, `prograde`, `retrograde`, `radialOut`, `radialIn`, `normal`, `antinormal`, `target`, `antiTarget`, `maneuver` |
| `sas` | `{"kind":"sas","on":true}` | `{"sas":true}` | Boolean |
| `gear` | `{"kind":"gear","down":true}` | `{"gear":true}` | Boolean |
| `flaps` | `{"kind":"flaps","value":0.5}` | — | Clamped `[0, 1]` |
| `say` | `{"kind":"say","text":"On glidepath"}` | `{"say":"On glidepath"}` | Max 220 chars, displayed on simulator HUD |
| `ping` | `{"kind":"ping","id":1}` | — | Round-trip check |

Example from shell:
```sh
printf '{"kind":"throttle","value":0.65}\n' > /obc/cmd && cat /obc/last_result.json
obc-craft orders              # what the flown craft can be told
obc-craft do hdg 270          # an order, its answer on stdout, exit code 1 when refused
```

**The player's own panel** (an Arduino, an ESP32, a home cockpit): he connects it in the console's manager, *System* tab — a click of his,
the browser's own chooser; nothing in here can open a port by itself. It is then `/dev/ttyACM0` (115 200 baud, raw), and
`obc-craft panel` sends it the flight ten times a second and obeys it:

```
KERR craft=h145 alt=3400 agl=812 tas=45.2 vs=0.1 hdg=330 pitch=1.2 roll=0.0 g=1.00 mach=0.13 thr=0.52 fuel=0.81 gear=1 flaps=0.00 ground=0 ap=ap cmd=1
do hdg 300                    ← written by the panel: an order of `obc-craft orders`, one number at most
OK …                          ← or NO … with the reason
```

An order asked twice stays on: nothing here is a toggle. A helicopter and the drone take no `throttle` nor `stick`: give them orders. From
a program: `bus.order("hdg", 270)` (Python, Node, Rust) waits for the answer.

---

## 5. High-Frequency `AF_VSOCK` Stream (`CID 2`, port `4747`)

Connect via `AF_VSOCK` (`socket.AF_VSOCK = 40`, `(2, 4747)`) for 20–50 Hz closed-loop avionics without filesystem round-trips. Send newline-terminated JSON:

- `{"op":"read"}` → `{"ok":true,"telemetry":{...}}`
- `{"op":"cmd","cmd":{"kind":"throttle","value":0.5}}` → `{"ok":true,"msg":"..."}`
- `{"op":"ping","id":42}` → `{"ok":true,"id":42,"pong":true}`
- `{"op":"craft"}` → `{"ok":true,"result":{...}}`, the flown craft's sheet; `{"op":"order","name":"hdg","value":270}` → its answer
- `{"op":"get","path":"camera.pilot.throttle"}` and every other `BhRpcRequest` (see `docs/BH-API-GUIDE.md`)

---

## 6. 3D Cockpit Displays & HUD Integration

Everything you display in TTY or `/dev/fb0` automatically appears in **both the F11 HUD console AND the 3D cockpits**:

- **Ranger spacecraft**: MFD slot page `"obc"` (`bh call cockpitScreens.setPage '[2, "obc"]'`) mirrors the live `100×26` terminal OR `/dev/fb0` directly onto the 3D cockpit screen with touch bezel keys.
- **Space Shuttle**: any of its eleven displays, edge key 1 up to the main menu, then `OBC LINUX`; there key 2 the craft's orders, key 3 its picture.
- **H145**: any of its three tall displays, key `OBC` at the top; `ORDERS` and `PICTURE` under it. **EC130**: its navigator, page knob to `OBC`.
- **Drone**: none, its pilot is on the ground: this console and the crew's screen are the ground station.
- **F-35B/C**: Panoramic Cockpit Display (`PCD`) page `"OBC"` (`obc-f35 pcd 0 OBC`) projects `/dev/fb0` (e.g. `obc-f35-fb` TSD) or terminal onto the wide 3D cockpit glass.
- **Airbus A320**:
  - Captain & FO **MCDU** page `"obc"` (`obc-a320 mcdu page obc`) displays `OBC LINUX LINK` live telemetry & controls.
  - **Lower ECAM** page `"obcPage"` (`obc-a320 ecam obcPage`) projects `/dev/fb0` (e.g. `obc-a320-fb` ARC ND) or terminal onto the 3D center pedestal display.
- **Crew Station**: Mirrors the OBC screen live over `BroadcastChannel("kerr-obc")`.

---

## 7. Pre-Installed Zero-Dependency SDKs

- **Python (`/obc/lib/obc.py`, on `PYTHONPATH`)**:
  - `obc.AvionicsBus(prefer_vsock=True)`: `.read() -> State`, `.tau()`, `.send(cmd)`, `.set_throttle()`, `.set_stick()`, `.set_autopilot()`, `.set_hold()`, `.set_sas()`, `.set_gear()`, `.set_flaps()`, `.say()`, `.bh_rpc()`, `.bh_ls()`, `.bh_get()`, `.bh_set()`, `.bh_call()`, `.tars_tools()`, `.tars_tool()`, `.mcdu()`
  - `obc.Framebuffer`: `open()`, `clear()`, `px()`, `rect()`, `line()`, `circle()`, `text()`, `flush()`, `close()` (XRGB8888 `mmap`)
  - `obc.RawKeys`: non-blocking POSIX raw key context manager
- **Node.js / Bun (`/obc/lib/obc.mjs`, on `NODE_PATH`)**:
  - `AvionicsBus`: `.read()`, `.tau()`, `.send()`, `.setThrottle()`, `.setStick()`, `.setAutopilot()`, `.setHold()`, `.setSas()`, `.setGear()`, `.setFlaps()`, `.say()`, `.bhRpc()`, `.bhLs()`, `.bhGet()`, `.bhSet()`, `.bhCall()`, `.tarsTools()`, `.tarsTool()`, `.mcdu()`
  - `Framebuffer`: `Uint32Array` XRGB8888 renderer + 5×7 font + primitives + `flush()`
  - `ansiBar()` & terminal helpers
- **Rust (`obc-rs` binary at `/obc/bin/obc-rs`)**:
  - Multi-call binary implementing all 6 Ratatui TUIs and all 6 `/dev/fb0` apps (`obc-rs --list` to enumerate).
  - You can compile your own Rust crates in `/home/pilot/` once `obc-install rust` is installed (see `docs/UNKERNEL-LINUX.md` and `.claude/skills/obc-rust-dev/SKILL.md`).
