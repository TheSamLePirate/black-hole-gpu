> **Annexe de [PLAN-DRONE-SIM-AAA](../PLAN-DRONE-SIM-AAA.md)** — rapport de recherche du 10 décembre 2026 UTC (agent de recherche web, relu par la session ; en anglais tel que rendu). Sources primaires citées par lien ; « *Opinion* » et « *Unverified* » marquent ce qui n'est pas un fait établi. Daté : les simulateurs et firmwares cités évoluent, le lien et sa date font foi.

# Drone simulator research report: competitors, firmware, physics and features (as of 10 Dec 2026)

**How this was researched.** I used Steam's public news API and store pages for primary developer announcements, Betaflight's GitHub `master` source (last commit 2026-12-08), the official ArduPilot, PX4, EdgeTX, DJI, EASA and FAA pages, papers, and Steam and IntoFPV threads for player opinion.

- **Reddit:** it refused automated access, so player opinion comes from Steam reviews and discussions and from the IntoFPV forum.
- **Labels:** "*Opinion*" marks player or author judgement, and "*Unverified*" marks claims I could not confirm.
- **Read-only:** nothing in any repository was written or changed.

---

## 1. Competitive landscape

### Uncrashed: FPV Drone Simulator (Luminite)

**Basics.** Windows and macOS. Released 1 Sep 2021. Store page in Dec 2026: 94 % of 2,606 English reviews positive, 95 % of the last 301 ([Steam](https://store.steampowered.com/app/1682970/Uncrashed__FPV_Drone_Simulator/)). The developer is named as Louis ([announcement, 20 Oct 2026](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1846651706695525)).

**What it is known for:**
- **Visuals and chase flying:** realistic environments and drone-chase scenes with moving cars.
  - Update 2.6 (18 Feb 2026) added a Drift Track map with "realistic drift car physics" and a 1:1 remake of the 2025 Paris Drone Show race ([2.6](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1825093633183043)).
  - Oscar Liang praises the "stunning graphics" and car chases ([oscarliang.com, updated Aug 2026](https://oscarliang.com/fpv-simulator/)).
- **Editor and Workshop:** an environment and track editor shared through Steam Workshop, including community recreations of real "bando" spots.
- **Builds:** a frame, motor, prop and battery builder.
- **Replays:** a replay system with video export ([store](https://store.steampowered.com/app/1682970/Uncrashed__FPV_Drone_Simulator/)).

**Feature timeline (Steam news API):**

| Date | Version | Changes |
|---|---|---|
| 18 May 2025 | 2.43 | Propeller damage, on by default ([news API](https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=1682970&count=15&format=json)) |
| 4 Nov 2025 | 2.5 | Replay system (30-min sessions, 0.25–8× playback, instant replay of the last 2 min). Optional LiPo sag simulation, **off by default**. Sound delay by distance in "hear from pilot" mode. Updated analog signal simulation ([2.5](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1815034433042104)) |
| 20 Mar 2026 | 2.61 | "Improved lens warp model… more physically accurate FPV camera". Camera tilt adjustable from an RC axis ([2.61](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1827626365759177)) |
| 2 Jul 2026 | 2.7 | Custom OSD editor ([news API](https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=1682970&count=15&format=json)) |
| 14 Jul 2026 | 2.72 | GPS coordinates and sea-level/ground altitude added to the OSD ([news API](https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=1682970&count=15&format=json)) |
| 21 Oct 2026 | 3.0 "Physics 3.0" | New flight model, PID tuning, Turtle and Auto-Turtle, new analog and digital video-signal simulation, Tiny Whoops. Throttle mid, expo and hover "to match the latest Betaflight". Leaderboards reset ([3.0](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1847286114029592)) |

**What players praise (*opinion*):**
- "I love the physics" and "the most polished sim… user experience and visuals" ([positive reviews](https://steamcommunity.com/app/1682970/positivereviews/?browsefilter=toprated&filterLanguage=english)).
- IntoFPV pilots (Aug 2025): "Pretty hard to beat Uncrashed" for easy tuning and graphics; "so much more like actual flying" than DRL ([IntoFPV](https://intofpv.com/archive/index.php/thread-28855.html)).

**What players criticise (*opinion*):**
- **Floaty:** "takes forever to fall" ([Steam thread, Jun 2023 – Jul 2024](https://steamcommunity.com/app/1682970/discussions/0/5514142829702151715/)).
- **Collisions:** "bouncing off in a completely unpredictable direction".
- **Turtle mode:** criticised after 3.0.
- **No PID tuning before Oct 2026:** "Can't tune PIDs? That's a dealbreaker" (Aug 2025).
- **Launch-era complaints (2021):** reused store assets and no multiplayer ([negative reviews](https://steamcommunity.com/app/1682970/negativereviews/?browsefilter=toprated&filterLanguage=english)).
- **Reviewer judgement:** physics "average, not quite as realistic", "lack of a structured beginner training program", needs a powerful PC ([Oscar Liang](https://oscarliang.com/fpv-simulator/)).
- **Low-confidence blog (*unverified*):** says Uncrashed has lighter gravity, no VR, quiet multiplayer on weekdays, and 15–22 ms input lag. The figures have no published method ([uavmodel, Jun 2026](https://blog.uavmodel.com/fpv-drone-simulator-showdown-2026-liftoff-vs-velocidrone-vs-tryp-vs-uncrashed/)).

**What Uncrashed lacks:**
- **Not found in its store page or 2025–26 news:** VR support (Steam lists "VR" only as a user tag), Linux, GPS or camera-drone flight modes (no DJI-style GNSS hold, RTH, gimbal missions), real-world geography at scale, Betaflight config import, and blackbox export.
- **Opt-in or recent only:** battery sag is off by default, and PID tuning arrived only in Oct 2026.

### Liftoff: FPV Drone Racing and Liftoff: Micro Drones (LuGus Studios)

**Basics.** Windows, macOS and Linux. Released 13 Sep 2018 on Steam, with Workshop, level editor and online PvP ([store API](https://store.steampowered.com/api/appdetails?appids=410340)).

**Physics history (vendor claims, [liftoff-game.com](https://www.liftoff-game.com/node/151)):**
- **Physics 2.0 (2017):** lift, drag, ground effect, propwash; a Betaflight-inspired flight controller.
- **Physics 3.0 (2018):** a thrust model from "tens of thousands of data points" of lab and wind-tunnel data.
- **Physics 4.0 (2020):** drag from the real projected area, sampled at 42 angles and interpolated, claimed ">98 % accuracy" ([13 Mar 2020](https://www.liftoff-game.com/node/80)).
- **Physics 5.0 (2022):** its own flight controller, automatic PID tuning, and Betaflight, RaceFlight, Actual, Quick and KISS rates.
- **Physics 6.0 (2025):** drag and freefall redone, motor power capped to realistic limits, and dynamic wind and turbulence that interacts with map geometry.
- **Battery:** a discharge profile with C-rating, sag and heat (undated).
- **Micro Drones:** got Physics 6.0 on 1 Jun 2026 ([Milestone 1.1.0](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1833968530897700)).

**Liftoff 2.0 (1 Dec 2026):**
- Reworked body drag, rotor drag and lift.
- Betaflight throttle-curve model.
- Actual rates as the default.
- "Rate-hold feedforward… to actually reach roll, pitch and yaw targets".
- A new Track Builder with splines, gizmos and snapping, and a new Race Builder ([2.0](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1850460853004283)).
- 1.7.8 (16 Nov 2026) made modes 1–4 an explicit calibration choice ([news API](https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=410340&count=12&format=json)).

**Propwash is an artificial effect, by the team's own account.** A forum participant relaying the team's reasoning wrote that the auto-tuned flight controller "compensates perfectly for any target overshoots", which removed the effect. So they added "an artificial effect that people can turn on/off", 42 % by default. The LuGus Studios account added: "A simulator works in the absolute perfect conditions of a clean virtual world" ([Steam, 27–28 Apr 2024](https://steamcommunity.com/app/410340/discussions/0/4361249282374071189)).

**Praise (*opinion*):** the largest catalogue of drones and community tracks ([Oscar Liang](https://oscarliang.com/fpv-simulator/)).

**Criticism (*opinion*):**
- **Floaty:** "Quad is very floaty/drifty".
- **Collisions:** "collision physics are downright awful".
- **Tutorials:** they pause the flight ("defeats the purpose of learning to fly", Dec 2025).
- **Menus:** slow menus ([negative reviews](https://steamcommunity.com/app/410340/negativereviews/?browsefilter=toprated&filterLanguage=english)).
- **Micro Drones:** whoops "heavier than in real life" ([Oscar Liang](https://oscarliang.com/fpv-simulator/)); also described as "flying with anti-gravity" ([IntoFPV](https://intofpv.com/archive/index.php/thread-28855.html)).

### VelociDrone

**Basics.** Windows, macOS, Linux and mobile; sold outside Steam. Racing-focused: "unparalleled" physics for racing, but "simple graphics", few drones and "barebones tutorials" ([Oscar Liang](https://oscarliang.com/fpv-simulator/)). Pilots call it "the most realistic" with "atrocious" graphics ([IntoFPV](https://intofpv.com/archive/index.php/thread-28855.html)).

**Recent news ([velocidrone.com/news](https://velocidrone.com/news)):**
- **Dec 2024:** multithreaded prop and drag physics, "higher physics settings", Betaflight throttle limiting, multiplayer raised from 7 to 10 players.
- **Feb 2025:** websocket support for RotorHazard tournaments.
- **Apr 2025 (mobile):** prop-deformation aerodynamics and higher physics rates.
- **Nov 2025:** Perpetual Race mode.
- **Apr 2026:** IMU data on the websocket.

### TRYP FPV

**Basics.** Windows and macOS; real-world scanned spots, Challenge, Scenario and Race modes ([store API](https://store.steampowered.com/api/appdetails?appids=1881200)).

**Recent updates:**
- **Dec 2025:** aerodynamics rework "thanks to ONERA's Data", per-component drag and lift, optional input delay, speed-of-sound pilot audio, and an Eiffel Tower / Champ de Mars spot. A "PHYSICS MATCHER" was announced but not yet deployed ([Dec 2025](https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=1881200&count=5&format=json)).
- **Jun 2026:**
  - Per-prop propwash and VRS ("each prop now analyzes its own airflow… angle of attack, neighbor turbulence, PID reaction").
  - A prop-grip polar model and LiPo simulation with current draw and sag.
  - Prop damage, an "exact lens of an O4" plus an analog fisheye preset, and Betaflight-style switch assignment.
  - A ground-effect hotfix followed.
- **Open beta, 27 Nov 2026:** "PHYSICS 1:1… refined using real-world flight data"; Betaflight CLI and config import and **Blackbox recording**; multiplayer.

**Criticism (*opinion*):** poor optimisation, quads "slightly heavier than in real life", and, before the beta, no multiplayer or map editor ([Oscar Liang](https://oscarliang.com/fpv-simulator/)).

### Others

| Sim | Status and opinion |
|---|---|
| **DRL Simulator** | Last Steam announcement is 4.1 (May 2023) ([news API](https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=641780&count=5&format=json)). Oscar Liang (17 Jan 2026): "DO NOT purchase… the server is shut down"; dated physics ([source](https://oscarliang.com/fpv-simulator/)). |
| **FPV.SkyDive** | Free on desktop and mobile, active multiplayer, "mediocre" physics, paywalled maps ([source](https://oscarliang.com/fpv-simulator/)) |
| **FPV Freerider / Recharged** | "Good drone physics", track generator, LOS mode; small maps and poor graphics ([source](https://oscarliang.com/fpv-simulator/)) |
| **DCL – The Game** | Official DCL tracks; "unrealistic physics" ([source](https://oscarliang.com/fpv-simulator/)) |
| **WebFPV** | Browser-based and free; physics "still a work in progress" ([source](https://oscarliang.com/fpv-simulator/)). It is the closest platform peer to a WebGPU sim. |
| **DJI Flight Simulator** (enterprise, Windows) | Physics engine; Skills Training, Free Flight and Application Training (Search & Rescue) modules ([DJI](https://DJI.com/downloads/products/simulator), [B&H](https://www.bhphotovideo.com/c/product/1451751-REG/dji_cp_en_00000138_dji_flight_simulator_enterprise.html)) |
| **DJI Virtual Flight** | Avata-series trainer in the goggles, progressing N → S → M ([droneblog](https://www.droneblog.com/?p=1045107)). A third-party guide says it does not cover Avata 2 / Goggles 3 ([flyawaysimulation](https://flyawaysimulation.com/ask/answers/best-flight-simulator-dji-avata-2/)). |
| **Zephyr** (Little Arms) | Part 107 prep, curricula, instructor tools, airspace-violation alerts ([Flying Mag](https://www.flyingmag.com/guides/best-drone-simulators/), [Police Mag](https://www.policemag.com/technology/news/15326778/zephyr-drone-simulator-trains-first-responder-drone-pilots)). Sources are 2017–18 or promotional. |
| **RealFlight Evolution** | RealPhysics engine, 300+ aircraft including drones, VR, multiplayer ([realflight.com](https://www.realflight.com/index.php)). No dedicated FPV-quad focus confirmed. |
| **2026 newcomers** | ACRODRIFT (PC, 7 Aug 2026), FPV Labs (Early Access), FPV STRIKE (combat), Flyra (playtest) ([gamedeveloper](https://www.gamedeveloper.com/press-release/acrodrift-fpv-drone-simulator-arrives-on-pc-on-august-7), Steam pages). Not evaluated. |

**Gap I found.** No competitor I found offers a global, real-scale, real-terrain Earth with weather, combined with GNSS camera-drone modes **and** an acro FPV model. Each one covers a part: DJI and Zephyr do training, and the FPV sims do acro.

---

## 2. Flight modes as real firmware defines them

### Betaflight

Defaults below are read from `master` source, last commit 2026-12-08: [pid.c](https://raw.githubusercontent.com/betaflight/betaflight/master/src/main/flight/pid.c), [pid.h](https://raw.githubusercontent.com/betaflight/betaflight/master/src/main/flight/pid.h), [controlrate_profile.c](https://raw.githubusercontent.com/betaflight/betaflight/master/src/main/fc/controlrate_profile.c), [rc.c](https://raw.githubusercontent.com/betaflight/betaflight/master/src/main/fc/rc.c). The mode list is from the [Modes page](https://betaflight.com/docs/wiki/guides/current/Modes).

- **Acro (rate):** the default when no self-level mode is on. Sticks command angular rate (setpoint), clamped at ±1998 °/s.
- **ANGLE** ("Legacy auto-level flight mode"): roll and pitch sticks command an attitude, limited by `angle_limit` = **60°**. The level PID is `{50,75,75,50}`.
- **HORIZON:** self-levels near centre and lets the craft flip at large deflection. `horizon_limit_degrees` = 135, `horizon_delay_ms` = 500.
- **AIRMODE:** "alternative mixer and additional PID logic". It keeps PID authority at zero throttle.
- **ACRO TRAINER:** acro with an angle limit, `acro_trainer_angle_limit` = 20°.
- **FLIP OVER AFTER CRASH (turtle):** reverses the motors, DShot required. 2025.12 uses the accelerometer to control flip speed, stops the motors once the quad is upright, and allows resuming without re-arming ([Oscar Liang, 22 Oct 2025](https://oscarliang.com/betaflight-4-6/)).
- **LAUNCH CONTROL:** race-start assist. Defaults: pitch-only, throttle 20 %, gain 40.
- **Crash recovery:** off by default.
- **GPS RESCUE:** returns to the arming point.
  - 2026.12: climbs first when near home, holds altitude on the return, lands within about 0.3 m of home and disarms on touchdown.
  - It pitches forward to learn heading if it has none, and warns against return speeds above 15 m/s before a test flight ([2026.12 notes](https://betaflight.com/docs/wiki/release/Betaflight-2026-12-Release-Notes)).
- **ALTHOLD and POSHOLD (new in 2025.12)** ([official guide](https://betaflight.com/docs/wiki/guides/current/Position-Hold-2025-12)):
  - **Altitude Hold:** the throttle deadband (20 %) holds altitude; climb rate scales up to 5 m/s; below the deadband the craft descends at a steady rate. It engages around `ap_hover_throttle`. Accuracy is about ±0.5–1 m. The craft is in Angle mode.
  - **Position Hold:** sticks beyond a 5 % deadband move the target. The pilot gets half of `ap_max_angle` (default 50°, max 70°); the autopilot may use the full angle when braking. Typical accuracy is 1–2 m.
  - **Without a magnetometer:** Position Hold first requires a straight forward flight to learn heading.
  - **Arming:** you cannot arm while either hold mode is active.
  - **2026.12 additions:** heading hold, and a Kalman estimator fusing GPS, baro, rangefinder, optical flow and accelerometer. Indoor alt-hold error went from about 52 cm to about 4 cm ([2026.12](https://betaflight.com/docs/wiki/release/Betaflight-2026-12-Release-Notes)).
- **Also in 2025.12:** auto-landing, a CHIRP excitation mode, and an AUTOPILOT mode ([Modes](https://betaflight.com/docs/wiki/guides/current/Modes)).

### INAV

From the [Modes wiki](https://github.com/iNavFlight/inav/wiki/Modes):
- **ACRO** is the default; **AIR MODE**, **ANGLE** and **HORIZON** behave as in Betaflight. Angle limits come from `max_angle_inclination_rll/pit`; the page gives no default.
- **NAV ALTHOLD** and **NAV POSHOLD**; **SURFACE** follows terrain with a rangefinder.
- **NAV RTH**, **NAV WP** missions, **NAV COURSE HOLD / CRUISE**, **HEADING HOLD**, **HEADFREE**, **TURTLE**.
- **MC BRAKING:** faster stop in POSHOLD.

### ArduPilot Copter

From the [flight modes list](https://ardupilot.org/copter/docs/flight-modes.html):

| Mode | Behaviour |
|---|---|
| **Stabilize** | Self-levels roll and pitch; throttle is manual motor speed; yaw is a rate. `ATC_ANGLE_MAX` "default is 30 degrees" ([page](https://ardupilot.org/copter/docs/stabilize-mode.html)). The [PosHold page](https://ardupilot.org/copter/docs/poshold-mode.html) says 45°, so the docs contradict each other. |
| **AltHold** | Throttle stick at 40–60 % holds altitude (barometer); full deflection climbs or descends at about 2.5 m/s ([page](https://ardupilot.org/copter/docs/altholdmode.html)) |
| **Loiter** | Sticks command horizontal movement, maximum 5 m/s by default; centred sticks brake to a stop ([page](https://ardupilot.org/copter/docs/loiter-mode.html)) |
| **PosHold** | Sticks command lean angle directly; on release, brakes via `PHLD_BRK_ANGLE` / `PHLD_BRK_RATE` |
| **Sport** | Alt-hold that holds pitch and roll when sticks are centred |
| **Acro** | Rate mode. `ACRO_RP_RATE` 360 °/s, `ACRO_Y_RATE` 202.5 °/s, expo 0.3, trainer default "2" (levels and limits to `ATC_ANGLE_MAX`). Throttle fully manual ([page](https://ardupilot.org/copter/docs/acro-mode.html)). |
| **Drift** | Yaw coordinated with roll, "like a plane" |
| **Flip** | Automated flip |
| **RTL, Land, Brake** | RTL: return and optionally land. Land: descend to ground. Brake: immediate stop. Also Smart RTL, Throw, Circle, Auto, Guided. |

### PX4

From [the mode overview](https://docs.px4.io/main/en/flight_modes_mc/):
- **Stabilized:** levels on release. Throttle default is "rescale to hover thrust", so centre stick equals hover ([page](https://docs.px4.io/main/en/flight_modes_mc/manual_stabilized)).
- **Altitude:** holds altitude but drifts horizontally with the wind.
- **Position:** sticks command acceleration (default since v1.12). Climb at most 3 m/s, descent at most 1 m/s. Stick deadzone 10 % ([page](https://docs.px4.io/main/en/flight_modes_mc/position)).
- **Acro**, **Hold**, **Return** (climb, fly home, land), **Land**, **Orbit**, **Follow Me**, **Mission**.

### DJI consumer (Mini 4 Pro manual)

From the [DJI Mini 4 Pro manual, 2023](https://dl.djicdn.com/downloads/DJI_Mini_4_Pro/20231221/DJI_Mini_4_Pro_User_Manual-EN.pdf), with [specs](https://www.dji.com/mini-4-pro/specs):

**Modes:**
- **Normal:** GNSS plus vision positioning; maximum pitch 30°, 12 m/s.
- **Sport:** 16 m/s, obstacle sensing **disabled**, minimum braking distance 30 m.
- **Cine:** Normal with limited speed.
- **ATTI is never selected by the pilot.** It is entered automatically when vision is unavailable and GNSS is weak or the compass is disturbed. The craft then "will not be able to hover or brake automatically".
- **Lateral flight:** speed and attitude are restricted when flying left or right, for shooting stability.

**Specs:** maximum tilt 35°; climb and descent 5/5/3 m/s in S/N/C; hover accuracy ±0.1 m (vision) or ±0.5 m (GNSS).

**Air 3S:** Normal 12 / Sport 21 m/s per a third-party table (*unverified* against DJI) ([dronesgator](https://dronesgator.com/dji-flight-modes)).

### DJI FPV, Avata 2 and the Motion controller

**Modes:**
- **N (Normal):** GNSS-stabilised.
- **S (Sport):** faster; forward obstacle sensing off.
- **M (Manual):** full acro. Its first use defaults to an attitude-limited, Angle-like variant.
- **Emergency brake:** in M, pressing brake/hover "will brake and hover… attitude returns to level and the flight mode automatically switches to Normal" ([DroneDJ](https://dronedj.com/2021/03/02/how-to-reduce-the-risk-of-crashing-the-dji-fpv-drone-and-other-stuff/), [manual excerpt](https://www.manualslib.com/manual/2076925/Dji-Fpv.html?page=42)).

**Avata 2 specs ([DJI](https://www.dji.com/avata-2/specs)):**
- 377 g; 8 / 16 / 27 m/s in N/S/M, with M capped at 19 m/s in the EU.
- Climb and descent 6 m/s in N, 9 m/s in S; wind resistance 10.7 m/s.
- Single-axis gimbal; 155° FOV.
- Video latency 24 ms at 1080p100 and 40 ms at 1080p60 (Goggles 3).
- No forward obstacle sensor.

**RC Motion 3** ([manual](https://lensrentals.com/product-assets/f8861274-0bf1-43d4-a33b-9b8d71787302/DJI_RC_Motion_3_User_Manual_v1.0_en%20(1).pdf), [Space.com](https://www.space.com/technology/drones/fly-dji-fpv-drones-like-a-pro-with-djis-motion-controllers)):
- Tilt steers; the trigger accelerates; the craft hovers when the trigger is released.
- Brake/hover button: double-press to start, hold to take off or land.
- Easy ACRO: one-press flips, rolls and power loops ([DJI](https://dji.com/rc-motion-3)).

---

## 3. Physics best practices for real-time multirotor simulation

**Core model used by research simulators.**
- **Rigid body:** rigid-body dynamics with quadratic rotors, thrust = k_η Σ ω² and yaw torque k_m Σ ±ω².
- **Motor lag:** first-order, ω̇ = (ω_c − ω)/τ_m.
- **Parasitic drag:** −C‖v‖v.
- **Rotor drag:** linear, −K ω v, where the vertical term k_z is "a linear approximation of loss of thrust due to change in inflow".
- **Blade-flapping moment:** −k_flap ω (v × b₃).
- **Wind and sensors:** Dryden wind; IMU with Gaussian noise and random-walk bias ([RotorPy, Folk/Paulos/Kumar 2023](https://ar5iv.labs.arxiv.org/html/2306.04485)).

The same quadratic-propeller structure, plus motor lag, underlies Swift, the UZH/Intel drone that beat human champions ([Kaufmann et al., Nature 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC10468397/)).

**Rotor drag dominates at speed.** Rotor drag is "linear in the quadrotor's velocity". It comes from blade flapping and induced drag. Modelling it does not help below 0.5 m/s but does at higher speed ([Faessler, Franchi, Scaramuzza](https://ar5iv.labs.arxiv.org/html/1712.02402)). Svacha et al. 2017 modelled aerodynamic wrenches as linear in velocity (as cited in [arXiv 2401.04960](https://arxiv.org/pdf/2401.04960)).

**Motor dynamics:**
- RotorS defaults to an up time constant of 1/80 s ([RotorS header](https://docs.ros.org/en/indigo/api/rotors_gazebo_plugins/html/gazebo__motor__model_8h.html)).
- Oscar Liang says motors take "up to 50 ms or more to reach full speed on a typical 5-inch build" ([2024](https://oscarliang.com/fpv-drone-latency/)).
- A TU Delft thesis found the motor-controller simulation the largest error source in the RotorS model ([TU Delft](https://repository.tudelft.nl/file/File_70f99a8b-aa7f-4cb1-a87f-a44dee0205d2)).
- Liftoff 6.0 caps power at realistic motor limits ([Liftoff](https://www.liftoff-game.com/node/151)).
- *Unverified:* I found no open per-motor FPV dataset of KV, Rm, I0 and τ; thrust-stand data is the usual source (RotorPy says τ, k_η and k_m are "identified using static thrust stand testing").

**Propellers in forward flight.** The UIUC Propeller Data Site gives C_T and C_P (or C_Q) against advance ratio J for hundreds of small props ([UIUC](https://m-selig.ae.illinois.edu/props/propDB.html)). This is the standard source for thrust loss with inflow. Most props are larger than 5″ FPV props, so treat the data as shape guidance only.

**Hybrid and learned models:**
- NeuroBEM combines blade-element momentum with a neural residual: about 50 % lower prediction error, data up to 65 km/h ([RSS 2021](https://arxiv.org/abs/2106.08015)).
- Swift used a grey-box polynomial aerodynamic model fitted to flight data, kNN residual accelerations (k = 5), and a grey-box battery model. The quad weighed 870 g, with about 35 N static thrust (thrust/weight 4.1) ([Nature](https://pmc.ncbi.nlm.nih.gov/articles/PMC10468397/)).

**Battery:**
- Bauersfeld & Scaramuzza's grey-box model predicts cell voltage within about 1.3 % (43 mV), including at non-constant discharge ([RA-L 2022](https://arxiv.org/abs/2109.04741)).
- Commercial sims now ship sag: Liftoff (discharge profile, C-rating, heat), TRYP (current draw, sag), Uncrashed (opt-in) — sources in §1.

**Ground effect, downwash, VRS:**
- gym-pybullet-drones implements ground effect as G = k_G k_F (r_P / 4h)² ω², plus drag and inter-drone downwash models ([arXiv 2103.02142](https://arxiv.org/pdf/2103.02142)). Its README also supports Betaflight SITL ([GitHub](https://github.com/utiasDSL/gym-pybullet-drones)).
- For vortex ring state, NASA/Army's Johnson built a real-time-suitable model from flight and wind-tunnel data ([Johnson NASA TP-2005](https://rotorcraft.arc.nasa.gov/Publications/files/Johnson%20TP-2005-213477.pdf)).
- NASA multirotor descent tests found mean thrust loss up to 20 % versus hover, with fluctuations growing with descent rate ([Veismann 2021](https://rotorcraft.arc.nasa.gov/Publications/files/77-2021-0193_Veismann.pdf)).

**Propwash.** Physically, the props re-enter their own turbulent wake in descents and turns, and the PID fights it. D-term is the usual mitigation ([Oscar Liang](https://oscarliang.com/propwash/), [UnmannedTech](https://www.unmannedtechshop.co.uk/blogs/knowledge-base/fpv-drone-prop-wash-explained-what-causes-how-to-tune)). The sims model it in three different ways:
- **Liftoff:** artificial, an adjustable percentage.
- **TRYP:** per-prop airflow and neighbour turbulence.
- **Uncrashed:** "propwash simulation" in Physics 3.0, method unpublished.

The Liftoff anecdote matters for the design. A perfect simulated FC plus clean air removes propwash entirely. The effect has to come from the aerodynamics (wake re-ingestion, turbulence), not from the controller.

**Integration step:**
- Flightmare decouples physics (up to 200 kHz) from rendering (up to 230 Hz) ([CoRL 2020](https://arxiv.org/abs/2009.00563)).
- Betaflight's SITL README recommends a Gazebo `max_step_size` of at most 0.0025 s ([SITL README](https://raw.githubusercontent.com/betaflight/betaflight/master/src/platform/SIMULATOR/target/SITL/README.md)).
- VelociDrone advertises selectable "higher physics settings" ([news](https://velocidrone.com/news)).
- Betaflight lists gyro sample rates from 1 kHz up to 6.4 and 8 kHz ([accgyro.h](https://raw.githubusercontent.com/betaflight/betaflight/master/src/main/drivers/accgyro/accgyro.h)).
- *Recommendation (opinion):* a fixed-step physics and FC loop in the kHz range, sub-stepped inside each rendered frame.

**Betaflight PID features to emulate** (defaults from [pid.c](https://raw.githubusercontent.com/betaflight/betaflight/master/src/main/flight/pid.c) and [pid.h](https://raw.githubusercontent.com/betaflight/betaflight/master/src/main/flight/pid.h)):

| Feature | Default |
|---|---|
| P/I/D/F roll | 45 / 80 / 30 / 120 |
| P/I/D/F pitch | 47 / 84 / 34 / 125 |
| P/I/D/F yaw | 45 / 80 / 0 / 120 |
| Feedforward | smoothing 65, jitter factor 7, boost 15, max-rate limit 90 |
| TPA | mode D, rate 65 %, breakpoint 1350 |
| Anti-gravity | gain 80 |
| I-term relax | roll and pitch, setpoint type, cutoff 15 Hz |
| D-term low-pass | dynamic 75–150 Hz, second stage 150 Hz |
| PID-sum limit | 500 (yaw 400) |
| Thrust linearization | 0 |

For bit-exact behaviour, real Betaflight can run as SITL over UDP:
- **Ports:** 9001/9002 carry motor PWM out; 9003 carries simulator state in; 9004 carries RC in.
- **State packet** (`fdm_packet`): timestamp, body rates, body accelerations (NED), quaternion, velocity, position, pressure. Motor packets carry values in [0, 1] ([sitl.c](https://raw.githubusercontent.com/betaflight/betaflight/master/src/platform/SIMULATOR/sitl.c), [target.h](https://raw.githubusercontent.com/betaflight/betaflight/master/src/platform/SIMULATOR/target/SITL/target.h)).
- 2026.12 fixed SITL clock drift under packet jitter ([notes](https://betaflight.com/docs/wiki/release/Betaflight-2026-12-Release-Notes)).

**AirSim** is archived; Microsoft moved to Project AirSim ([AirSim](https://microsoft.github.io/AirSim/)).

---

## 4. Rates and stick shaping

**Exact Betaflight formulas** ([rc.c](https://raw.githubusercontent.com/betaflight/betaflight/master/src/main/fc/rc.c)). Here *x* ∈ [−1, 1] is the stick:

- **Betaflight (classic):**
  - Expo: x' = x·|x|³·e + x·(1−e).
  - Rate: 200·rcRate·x', where rcRate > 2 gets +14.54·(rcRate−2).
  - Super rate: multiply by 1/clamp(1 − |x|·superRate, 0.01, 1).
- **Actual:** center = rcRate·10, maximum = rate·10. Output = x·center + max(0, maximum − center)·|x|·(x⁵·e + x·(1−e)).
- **Quick:** rcRate·2 at centre and a maximum °/s, with a "superFactor" curve.
- **KISS:** 2000·(1/(1−|x|·rate))·(x³·curve + x·(1−curve))·rcRate/1000.
- **RaceFlight:** 10·rate·(1 + expo·(x²−1))·x·(1 + |x|·acro+).
- **Clamp:** all types are limited to ±1998 °/s.

**Defaults** ([controlrate_profile.c](https://raw.githubusercontent.com/betaflight/betaflight/master/src/main/fc/controlrate_profile.c)): Actual rates, centre 70 °/s, maximum 670 °/s, expo 0; throttle mid 0.5, throttle expo 0; stick deadband 0 and yaw deadband 0 ([rc_controls.c](https://raw.githubusercontent.com/betaflight/betaflight/master/src/main/fc/rc_controls.c)). Liftoff 2.0 and Uncrashed 3.0 both moved to Actual rates and Betaflight throttle curves (§1).

**Typical values** ([Oscar Liang, Jul 2026](https://oscarliang.com/rates/)), Actual rates, centre / maximum °/s / expo:

| Style | Centre | Maximum | Expo |
|---|---|---|---|
| Cinematic | 50–150 | 600–800 | 0.6–0.8 |
| Freestyle | 100–200 | 800–1000 | 0.5–0.7 |
| Racing | 150–250 | 600–800 | 0.4–0.6 |
| Tiny whoop (author) | 250 | 1100 | 0.55 |

- The author's own freestyle rates: 180 / 950 / 0.70.
- For beginners he advises not going very slow, and matching rates to reaction time (*opinion*).
- Throttle mid should be set to **cruise** throttle, not hover; throttle expo 0.6–0.8 for whoops and beginners.

**RC smoothing and feedforward.** Betaflight low-pass filters stepped RC input before feedforward. Radio links at 250 or 500 Hz should load the matching RC-link preset ([Oscar Liang](https://oscarliang.com/rc-link-preset-betaflight/), [4.2 tuning notes](https://betaflight.com/docs/wiki/tuning/4-2-Tuning-Notes)). A sim fed by a USB HID transmitter sees different, often smoother input timing than a real RC link.

---

## 5. Inputs

**EdgeTX radios as USB joysticks** ([EdgeTX manual](https://manual.edgetx.org/color-radios/model-settings/model-setup/usb-joystick), [developer mapping](https://manual.edgetx.org/edgetx-how-to/joystick-mapping-information-for-game-developers)):
- **Identity:** VID:PID 1209:4F54.
- **Classic mode:** 8 axes plus 24 buttons; axes are 11-bit, CH1–8 are axes and CH9–32 are buttons.
- **Advanced mode:** per-channel mapping with Joystick, Gamepad or MultiAxis interface types.
- **Mixer rate:** runs at 1000 Hz in joystick mode when the RF modules are off.
- **Processing:** inputs are already shaped by the radio (deadbands, mixes).
- **Axis order differs by OS API:** DirectInput has CH7/CH8 on sliders, and the Multimedia API drops CH5 and CH8.

**Wireless links:**
- **ExpressLRS:** offers Bluetooth and WiFi "sim joystick" modes ([ELRS](https://github.com/ExpressLRS/ExpressLRS)). VelociDrone Mobile recommends about 100 Hz over WiFi ([manual](https://www.velocidrone.com/downloads/VelocidroneMobileManual.pdf)).
- **Betaflight FC as HID:** `usb_hid_cdc = on`.
- **Anecdotal latencies:** "10–20 ms extra versus USB", and ELRS HID tracking only at 150 Hz ([Oscar Liang + comments, 2023](https://oscarliang.com/betaflight-fc-fpv-simulator)).

**Browser Gamepad API:**
- Axes are normalised to [−1, 1].
- Unknown devices get `mapping == ""`, so axis order is not guaranteed and resting values can be −1 ([W3C](https://w3.org/TR/gamepad), [Mozilla bug](https://bugzilla.mozilla.org/show_bug.cgi?id=1434408)). A per-device profile keyed on VID:PID plus a calibration wizard is required.
- **Chromium polling:** `main` polls at `kPollingIntervalMilliseconds = 4` (~250 Hz) ([gamepad_provider.cc](https://chromium.googlesource.com/chromium/src/+/main/device/gamepad/gamepad_provider.cc)).
- **Poll delay:** polling adds on average half the interval ([Edge explainer](https://microsoftedge.github.io/MSEdgeExplainers/GamepadEventDrivenInputAPI/explainer.html)).
- **Event-driven input:** an event-driven gamepad API is in Chromium experimentation ([blink-dev](https://groups.google.com/a/chromium.org/g/blink-dev/c/pZZLH85rNP8)).
- **Safari:** uses both a HID provider and GameController.framework. A 2024 regression stopped recognising some joysticks that Chrome sees ([WebKit 274963](https://bugs.webkit.org/show_bug.cgi?id=274963)); I could not confirm its current status.

**Stick modes:** Mode 2 puts throttle and yaw on the left (most common). Mode 1 puts throttle and roll on the right. Modes 3 and 4 mirror 2 and 1 ([ArduPilot](https://ardupilot.org/copter/docs/common-radio-control-calibration.html), [GetFPV](https://www.getfpv.com/learn/fpv-essentials/choosing-right-transmitter-mode)). Liftoff exposes all four (1.7.8).

**Throttle.**
- FPV radios use a non-centring throttle (0 = idle).
- DJI and camera-drone controllers centre the throttle and mean climb rate, as in Betaflight AltHold, ArduPilot AltHold and PX4 Position.
- Both conventions need explicit mapping.

**DJI FPV Remote Controller 3** is sold as compatible with Liftoff, Uncrashed, DCL and DRL over USB ([DJI store](https://store.dji.com/product/dji-fpv-remote-controller-3?set_region=GB)). HID detection reports are mixed ([DJI forum](https://forum.dji.com/thread-321948-1-1.html)).

**Arming.** Betaflight's convention is an ARM switch on an AUX channel, with optional PREARM. 2025.12 forbids arming while hold modes are active ([Modes](https://betaflight.com/docs/wiki/guides/current/Modes)). TRYP copied Betaflight-style switch assignment so "muscle memory transfers directly" (Jun 2026).

**Gamepads and keyboard.** Liftoff and Uncrashed list DualShock and DualSense support, and Uncrashed "highly recommends" a radio (store API pages). I found no published data comparing gamepad and radio training transfer.

---

## 6. FPV camera and video

**Uptilt:**
- Beginners 10–15°, freestyle 20–35° (the author flies 25–30°) ([Oscar Liang, Jan 2026](https://oscarliang.com/camera-angle/)).
- Racing typically 35–60°; cinewhoops 10–25° ([GetFPV](https://www.getfpv.com/learn/fpv-essentials/fpv-camera-angle-full-throttle-flight/), forum sources).
- The mechanism: a higher tilt forces more forward pitch to keep the horizon centred, so cruise speed is higher.
- Betaflight's `FPV ANGLE MIX` couples roll and yaw for tilted cameras ([Modes](https://betaflight.com/docs/wiki/guides/current/Modes), [rc.c](https://raw.githubusercontent.com/betaflight/betaflight/master/src/main/fc/rc.c)).

**FOV and lens.** DJI O4 Air Unit Pro and Avata 2 are 155° with Standard / Wide / Ultra-wide modes ([Oscar Liang O4 Pro](https://oscarliang.com/dji-o4-air-unit-pro/), [Avata 2 specs](https://www.dji.com/avata-2/specs)). Competitors now model the lens explicitly: Uncrashed's "lens warp model" and TRYP's O4 and analog-fisheye presets (§1).

**Latency:**

| Path | Figure | Source |
|---|---|---|
| Analog / HDZero glass-to-glass | 10–20 ms | [Oscar Liang 2024](https://oscarliang.com/fpv-drone-latency/), ranges, no method |
| DJI / Walksnail glass-to-glass | 30–50 ms | same |
| O4 Pro, Race mode (DJI claim) | 15 ms (Goggles 3), 19 ms (N3) | [Oscar Liang](https://oscarliang.com/dji-o4-air-unit-pro/) |
| O4 Pro by frame rate | ~28 ms at 100 fps, ~44 ms at 60/120 fps | same |
| Avata 2 | 24 ms (1080p100), 40 ms (1080p60) | [DJI](https://www.dji.com/avata-2/specs) |
| DJI Mini 4 Pro (aircraft + RC) | ~120 ms | [DJI](https://www.dji.com/mini-4-pro/specs) |
| RC link | 5–25 ms | [Oscar Liang](https://oscarliang.com/fpv-drone-latency/) |
| FC (PID and filters) | 1–5 ms | same |
| Expert pilot sensorimotor latency (Swift study) | 220 ms average, vs 40 ms for Swift | [Nature](https://pmc.ncbi.nlm.nih.gov/articles/PMC10468397/) |

- **Variable vs fixed latency:** the DJI and Walksnail figures vary with link conditions, while HDZero's is fixed (secondary sources, [uavmodel](https://blog.uavmodel.com/walksnail-vs-dji-o4-vs-hdzero-digital-fpv-system-comparison-2026/), *unverified*).
- **Optional delay in competitors:** TRYP added "analog and digital effect with optional input delay" (Dec 2025).

**Analog look** (vendor and hobby sources, *qualitative*):
- **Multipath:** double images or edge flicker near metal, and 1–3-frame white flashes at distance.
- **Circular polarisation:** reduces but does not remove multipath.
- **Electrical noise:** white-line static.
- **Power loss:** black-line static or blackout.
- **Recovery:** the image snaps back suddenly after loss of lock ([UnmannedTech](https://www.unmannedtechshop.co.uk/blogs/knowledge-base/fpv-drone-video-static-diagnose-fix-signal-problems)).
- **Motor/ESC noise:** diagonal bands that speed up with throttle.
- **Breakup model:** a physically grounded model of breakup against distance and obstruction would need RF propagation (path loss plus Fresnel-zone occlusion). I found no sim that publishes one.

**Betaflight OSD:**
- **Canvas:** PAL is 30×16, NTSC 30×13, HD 53×20 ([OSD tab](https://betaflight.com/docs/wiki/configurator/osd-tab)).
- **Elements** ([osd.h](https://raw.githubusercontent.com/betaflight/betaflight/master/src/main/osd/osd.h)): RSSI / LQ / dBm / SNR, battery voltage and average cell, current, mAh, timers, crosshairs, artificial horizon plus sidebars, flight mode, throttle, GPS speed / sats / lat / lon, home direction and distance, altitude, vario, compass bar, g-force, ESC temperature and RPM, stick overlays, `SYS_*` digital-link items (bitrate, delay, goggle voltage), lap times, and POS HOLD READY.
- **Warnings:** arming disabled, battery warning and critical, crash-flip, failsafe, GPS-rescue unavailable or failing, RSSI / LQ, POSHOLD failed, autopilot abort.
- **Profiles:** up to 3 OSD profiles ([OSD profiles](https://betaflight.com/docs/development/OSD-Profiles)).

**Head tracking:** not researched and not confirmed for any of the sims above.

---

## 7. Gameplay features of the top sims

Sources in §1 unless noted.

| Feature | Who does it best (evidence) |
|---|---|
| Freestyle maps | Uncrashed (urban and industrial, Workshop "bando" recreations); TRYP (scanned real spots, Eiffel Tower); Liftoff (Marina Bay 2026, Night Fever variants) |
| Races, timing, ghosts | Uncrashed: Infinite Race, best and last lap, ghosts, ranked races, leaderboards. VelociDrone: Perpetual Race, RotorHazard websocket, ~10-player lobbies. Liftoff: Pro League tournaments. |
| Track editor | Liftoff 2.0 Track Builder (splines, snap and attach points, box / cylinder / sphere checkpoints) plus Race Builder with validation; Uncrashed editor with groups and Workshop blocks |
| Multiplayer | VelociDrone racing; Uncrashed free flight and races with spectating; TRYP only now (open beta) |
| Replays | Uncrashed: 30-min recordings, 0.25–8×, instant replay, video export, gimbal "dual operator" cam ([news API](https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=1682970&count=15&format=json)) |
| Training and career | DRL had circuits and onboarding (servers reported down); Liftoff tutorials criticised for pausing flight; Uncrashed lacks structured training; TRYP has about 30 graded challenges |
| Builder and tuning | Liftoff parts system and blueprints; Uncrashed frame, motors, props, battery, PID (Oct 2026); TRYP Betaflight CLI import (beta); VelociDrone Betaflight-like PIDs and rates |
| Damage and crash | Prop damage in Liftoff, Uncrashed (2.43) and TRYP (vibration, lift loss); Betaflight-style turtle mode |
| Wind and turbulence | Liftoff Physics 6.0: dynamic wind that interacts with map geometry |
| VR | Liftoff and VelociDrone per the uavmodel blog (*unverified*); RealFlight lists VR |
| Line of sight | Liftoff (LOS toggle), Freerider (LOS mode), Uncrashed (LOS camera) |
| Telemetry API | Liftoff drone telemetry (position, attitude, rates, input); VelociDrone websocket with IMU |
| Camera-drone missions | Only DJI's own simulators and Zephyr; no FPV sim offers waypoints or QuickShots |

---

## 8. Camera drones (DJI-style) and regulations

**DJI Mini 4 Pro behaviour** ([manual](https://dl.djicdn.com/downloads/DJI_Mini_4_Pro/20231221/DJI_Mini_4_Pro_User_Manual-EN.pdf), [specs](https://www.dji.com/mini-4-pro/specs)):
- **Gimbal (3-axis):** tilt −90°…+60° usable, roll −90° or 0° (vertical shooting), tilt rate 100 °/s, ±0.01° vibration.
- **Obstacle action:** Bypass / Brake / Off. Sensing is off in Sport.
- **Weak-GNSS altitude limits:** 30 m above take-off, or 2 m above ground in low light with the infrared sensor.
- **User-set limits:** maximum altitude and distance.
- **GEO zones:** Restricted, Authorization, Warning, Enhanced Warning, Altitude.
- **Smart features:** SmartShots (Spotlight, Point of Interest, ActiveShots with set distance and altitude ranges), MasterShots, QuickShots (Dronie, Rocket, Circle, Helix, Boomerang, Asteroid), Hyperlapse, Waypoint Flight with POI, Cruise Control.
- **RTH:** Advanced RTH with path planning, Optimal or Preset; default RTH altitude 100 m.
  - **Low battery:** a battery-aware RTH countdown, then forced landing.
  - **Signal loss:** Failsafe RTH after more than 6 s of lost signal.
  - **Original Route fallback:** in poor light it flies back 50 m along its path.
- **Motors:** started and stopped with a combination stick command; emergency prop stop defaults to "Emergency Only".

**DJI GEO in the US.** Since 13 Jan 2025 DJI's GEO no longer blocks flights in the US. It uses FAA data and shows warnings ("Enhanced Warning Zones") ([DroneDJ](https://dronedj.com/2025/01/14/dji-geofencing-no-fly-zone/), [The Register](https://www.theregister.com/2025/01/15/dji_ditch_geofencing/)).

**EU open category** ([EASA](https://www.easa.europa.eu/en/domains/drones-air-mobility/operating-drone/open-category-low-risk-civil-drones)):
- **Ceiling:** 120 m.
- **Subcategories:**
  - A1: over people, not over assemblies.
  - A2: 30 m from uninvolved people, or 5 m with low-speed mode.
  - A3: 150 m from people and urban areas.
- **Classes:** C0 < 250 g, C1 < 900 g, C2 < 4 kg, C3 and C4 < 25 kg.
- **Remote ID:** required with limited exceptions; the per-class detail was not extracted.
- **Legacy drones:** unlabelled drones placed on the market before 1 Jan 2024 are limited.
- **FPV:** allowed only with a UA observer beside the pilot; racing with spectators falls under the specific category ([EASA FAQ](https://www.easa.europa.eu/en/the-agency/faqs/i-am-drone-racing-andor-flying-drones-goggles-fpv-open-category), [UK CAA](https://www.caa.co.uk/drones/open-category/moving-on-to-more-advanced-flying/first-person-view-fpv/)).
- **Not confirmed:** Air 3S is EASA C1 ([DJI FAQ](https://www.dji.com/au/air-3s/faq)). I did not research the national geographic zones near airports (CTR).

**FAA Part 107:**
- 400 ft AGL, or within 400 ft of a structure.
- 87 kn (100 mph) ground speed.
- 3 statute miles visibility; 500 ft below and 2,000 ft horizontally from clouds ([FAA](https://www.faa.gov/newsroom/small-unmanned-aircraft-systems-uas-regulations-part-107), [eCFR via Cornell](https://www.law.cornell.edu/cfr/text/14/107.51)).
- Remote ID enforcement discretion ended 16 Mar 2024 ([Federal Register](https://www.federalregister.gov/documents/2023/09/15/2023-20074/enforcement-policy-regarding-operator-compliance-deadline-for-remote-identification-of-unmanned)).

---

## 9. Validation against real flights

**Analysis tools:**
- **Blackbox Explorer:** official viewer with a spectrum analyzer ([repo](https://www.github.com/betaflight/blackbox-log-viewer/releases), [Oscar Liang](https://oscarliang.com/pid-filter-tuning-blackbox/)).
- **Step response:** computed by deconvolving setpoint into gyro.
  - Plasmatree PID-Analyzer uses 1.5 s windows shifted by about 0.2 s ([wiki](https://www.github.com/Plasmatree/PID-Analyzer/wiki)).
  - PIDtoolbox: a fork claims it is now paid-only with a crippled GPL tree; that is one side of a dispute ([PIDscope](https://github.com/dzikus/PIDscope)).
- **Excitation:** Betaflight 2025.12's CHIRP mode injects stepped sweeps per axis for system identification ([Oscar Liang](https://oscarliang.com/betaflight-4-6/)).

**Method that maps onto a sim:**
1. Fly the same stick trace, or a chirp, in the sim.
2. Log setpoint, gyro, motor command, RPM and vbat at FC rate in blackbox-compatible form.
3. Compare step-response rise time and overshoot, noise spectra, motor saturation and battery sag.

Competitors are moving this way:
- TRYP open beta: Blackbox recording and a "physics matcher" (Nov 2026).
- VelociDrone streams IMU data; Liftoff exposes telemetry.
- Real Betaflight SITL removes FC-model error entirely (§3).

**Datasets:**
- **NeuroBEM:** about 1 h 15 min of agile flights, Betaflight blackbox logs plus Vicon, motor speeds and their derivatives, battery voltage ([README](https://rpg.ifi.uzh.ch/neuro_bem/Readme.html)). This is the closest match to an FPV-class quad.
- **NanoBench (Mar 2026):** Crazyflie, 170+ trajectories. Its physics model is accurate at one step but drifts over horizons from small thrust errors ([arXiv 2603.09908](https://arxiv.org/html/2603.09908v1)).
- **IEEE DataPort:** ArduCopter system-identification logs, CC BY, subscription required ([link](https://ieee-dataport.org/documents/quadrotor-flight-dataset-system-identification-roll-pitch-and-yaw-excitation-logs)).
- **Not found:** any public FPV freestyle-quad dataset combining Betaflight logs, RPM and ground truth beyond NeuroBEM.

---

## 10. Synthesis: what "best in class" requires, ranked

Ranks are my judgement from the evidence above.

**FPV pilots**

1. **Momentum and "not floaty" feel:** correct mass, inertia, quadratic thrust and drag, and freefall. "Floaty" is the most repeated complaint about Liftoff and Uncrashed ([Uncrashed thread](https://steamcommunity.com/app/1682970/discussions/0/5514142829702151715/), [Liftoff reviews](https://steamcommunity.com/app/410340/negativereviews/?browsefilter=toprated&filterLanguage=english)). Liftoff redid freefall in 6.0 ([Liftoff](https://www.liftoff-game.com/node/151)).
2. **Exact Betaflight behaviour:** all five rate types, Actual by default, throttle mid and expo, airmode, Angle 60° and Horizon, turtle, PID with feedforward, TPA, anti-gravity and I-term relax. Ideally real Betaflight runs as SITL ([rc.c](https://raw.githubusercontent.com/betaflight/betaflight/master/src/main/fc/rc.c), [pid.c](https://raw.githubusercontent.com/betaflight/betaflight/master/src/main/flight/pid.c), [SITL](https://raw.githubusercontent.com/betaflight/betaflight/master/src/platform/SIMULATOR/sitl.c)). Liftoff 2.0, Uncrashed 3.0 and TRYP all converged on this in 2026.
3. **Rotor drag, inflow thrust loss and motor lag:** dominant at speed ([Faessler](https://ar5iv.labs.arxiv.org/html/1712.02402), [RotorPy](https://ar5iv.labs.arxiv.org/html/2306.04485)), with power capped at real motor limits (Liftoff 6.0).
4. **Emergent propwash and VRS** from wake and turbulence aerodynamics, not a toggle. Liftoff's own account shows why ([Steam](https://steamcommunity.com/app/410340/discussions/0/4361249282374071189)); TRYP models it per prop; NASA data covers VRS ([Veismann](https://rotorcraft.arc.nasa.gov/Publications/files/77-2021-0193_Veismann.pdf), [Johnson](https://rotorcraft.arc.nasa.gov/Publications/files/Johnson%20TP-2005-213477.pdf)).
5. **Low, constant input-to-photon latency:**
   - a fixed-step kHz physics and FC loop;
   - gamepad reads at Chrome's ~4 ms polling, so the browser adds about 2 ms of average delay;
   - optional emulated video latency (analog about 15 ms, digital 25–50 ms);
   - sources: [Chromium](https://chromium.googlesource.com/chromium/src/+/main/device/gamepad/gamepad_provider.cc), [Oscar Liang](https://oscarliang.com/fpv-drone-latency/).
6. **First-class radio support:** per-VID:PID profiles, a calibration wizard, modes 1–4, AUX switches for arm, modes, turtle and beeper, and non-centring throttle ([EdgeTX](https://manual.edgetx.org/edgetx-how-to/joystick-mapping-information-for-game-developers), Liftoff 1.7.8, TRYP switch assignment).
7. **Battery with sag** and a realistic discharge, on by default in a "real" profile ([Bauersfeld](https://arxiv.org/abs/2109.04741), Liftoff, TRYP, Uncrashed 2.5).
8. **Collisions that feel right:** a top complaint for both Uncrashed and Liftoff. Add prop damage (vibration, lift loss) and turtle recovery (reviews cited in §1).
9. **FPV camera realism:** uptilt in the 0–60° range, a 155°-class lens distortion, analog artifacts tied to distance and occlusion versus digital artifacts, and a full Betaflight OSD with warnings ([osd.h](https://raw.githubusercontent.com/betaflight/betaflight/master/src/main/osd/osd.h), Uncrashed 2.61, TRYP Jun 2026).
10. **Spots worth flying:** large, real places. TRYP and Uncrashed are praised for real spots and bandos. A global real-scale Earth is an unmatched advantage here.
11. **Wind and turbulence shaped by terrain and buildings** (Liftoff 6.0); real weather is a differentiator.
12. **Racing stack:** gates, checkpoints, lap timing, ghosts, leaderboards with physics-version resets, and multiplayer lobbies (Uncrashed, VelociDrone, Liftoff).
13. **Editor:** spline gate placement, snapping, validation, sharing (Liftoff 2.0, Uncrashed).
14. **Replays and capture:** long recordings, variable speed, chase and gimbal cameras, export (Uncrashed 2.5–2.6).
15. **Training that does not stop the flight:** graded challenges (TRYP) instead of pausing tutorials (Liftoff complaint); fill the structured-training gap Oscar Liang notes in Uncrashed.
16. **Builder and tuning:** frame, motor (KV), prop, battery, weight; PID and rates editors; Betaflight config import (TRYP beta).
17. **Validation loop:** blackbox-format logs, chirp mode, step-response and spectrum comparison against NeuroBEM-class real logs ([NeuroBEM](https://rpg.ifi.uzh.ch/neuro_bem/Readme.html), [PID-Analyzer](https://www.github.com/Plasmatree/PID-Analyzer/wiki)).

**Camera-drone pilots**

18. **GNSS position hold with real limits:** about 30° pitch and 12 m/s in Normal, about 16 m/s in Sport with sensing off, Cine speed limits, hover accuracy figures, and automatic **ATTI** fallback with drift ([Mini 4 Pro manual](https://dl.djicdn.com/downloads/DJI_Mini_4_Pro/20231221/DJI_Mini_4_Pro_User_Manual-EN.pdf)).
19. **3-axis gimbal:** real ranges, rate and stabilisation; vertical-shooting roll ([specs](https://www.dji.com/mini-4-pro/specs)).
20. **RTH and failsafes:** battery-aware RTH countdown, signal-loss RTH after 6 s, RTH altitude, path planning, auto-land ([manual](https://dl.djicdn.com/downloads/DJI_Mini_4_Pro/20231221/DJI_Mini_4_Pro_User_Manual-EN.pdf)).
21. **Intelligent modes:** QuickShots, MasterShots, POI / Spotlight / ActiveTrack, Waypoint Flight, Hyperlapse, Cruise Control, with obstacle Bypass / Brake ([manual](https://dl.djicdn.com/downloads/DJI_Mini_4_Pro/20231221/DJI_Mini_4_Pro_User_Manual-EN.pdf)).
22. **Regulation layer on the real map:** 120 m (EU) and 400 ft (US) ceilings, C0–C4 classes and A1–A3 distances, Remote ID, GEO-style zones around airports, the FPV-observer rule, and Zephyr-style violation alerts ([EASA](https://www.easa.europa.eu/en/domains/drones-air-mobility/operating-drone/open-category-low-risk-civil-drones), [FAA](https://www.faa.gov/newsroom/small-unmanned-aircraft-systems-uas-regulations-part-107), [Police Mag](https://www.policemag.com/technology/news/15326778/zephyr-drone-simulator-trains-first-responder-drone-pilots)).
23. **DJI FPV / Avata hybrid:** N/S/M modes, the attitude-limited M variant, emergency brake to N, Motion-controller mapping, Easy ACRO ([DroneDJ](https://dronedj.com/2021/03/02/how-to-reduce-the-risk-of-crashing-the-dji-fpv-drone-and-other-stuff/), [Avata 2 specs](https://www.dji.com/avata-2/specs)).

**Firmware autopilots worth mirroring for both audiences:** Betaflight 2025.12+ AltHold / PosHold / GPS Rescue, and ArduPilot Loiter / PosHold / Brake. Their stick semantics are documented above.

---

**Not established in this research:**
- Uncrashed's and VelociDrone's internal physics methods (unpublished).
- Measured VR support per sim.
- The current Safari generic-joystick status.
- Head tracking.
- National CTR rules.
- Per-class EU Remote ID detail.
- An independent, method-documented latency comparison of the sims.