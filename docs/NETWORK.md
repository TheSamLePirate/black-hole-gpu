# Playing together

*[Version française](NETWORK.fr.md)* — the plan and its rounds: [PLAN-RESEAU.md](PLAN-RESEAU.md); the
progress sheets: `docs/progress/reseau/`.

Two to four players in one world, spectators and instrument screens beside them. The solo game stays
whole: nothing connects until the player asks for a room, and the network's code (`net.js`, 13 KB) is
loaded only then.

## Getting started

1. **Open the Network panel**: **Esc** (the pause menu) → **Network — play together**; or **hold Tab** (the
   wheel) → **Network**. (The panel can be hidden: Settings › Network.)
2. **Your name and colour** at the top of the panel.
3. **Create a room** (a name, a password, both optional) → its **six-letter code** shows, with **Copy the
   link**. Send the code or the link to the others.
4. **The others**: the same panel → **Join a room**, the code (and the password if any), the role — **Pilot**,
   **Spectator** or **Instruments**; or just open the link. A phone or a tablet: the **Screens** tab shows a **QR
   code** to scan.
5. **In a room**, the badge at the top left (● CODE · players · latency) opens the panel again: tabs **Crew**
   (Follow, Beside, volumes), **Match** (fights, races, landings), **Voice** (microphone), **Screens**, and for the
   spacecraft **Fleet** (the room's craft, orders, sharing, going aboard) and **Results** (the room's board).
6. **Leave the room** at the panel's foot; **Back to my craft** when you come back to a room.

## Rooms (R0)

- **Network — play together** (the pause menu, the wheel): a name and a colour; **Create a room** (a name
  and a password, both optional) or **Join** one by its code, as a pilot, a spectator or an instruments
  screen; **Your rooms**: the rooms this device knows, joined again in a click, deleted by their owner.
- **The room's link** (`#join=CODE`): the page opens straight into the game, the room joined.
- **The badge** beside the target's card: the room's code, its members, the round trip; amber when the
  link is lost (the game flies on, the link is tried again and the room taken back, the same slot). If the room no longer
  takes us back — deleted, full, its password changed —, we leave it and it is said (« back to the solo game »); before
  13 Nov 2026 the refusal was swallowed and the player flew on « in the room », alone (audit NET-12).
  While the link to the server is cut, the direct links fly on: our samples still go to those reached by WebRTC, and the
  server keeps us in the room's roster 30 s, marked `cut` — the others keep our track and their direct link; taken back on
  the same slot, our tracks and links are kept, not rebuilt (before 13 Nov 2026, audit NET-11: nothing left without the
  WebSocket, the others dropped us at once, and all tracks and links were cleared at the return). A « leave » said: gone at once. The others see « link cut » beside us in the Network panel, told when it comes and when we are back.
  Someone joining, or back from a cut, is told each one's hard state again — a craft docked to another's, a passenger, a
  craft handed over — (marked `again`: no « docked to you » said twice); before 13 Nov 2026 (audit NET-10) these were said
  once, and a newcomer saw a docked craft free. So are one's co-op role (and its mission), one's part in the room challenge and one's latest results (the board) — kept
  once, not said twice.
  A pilot's instruments snapshot (up to 16 kB, 4 a second) goes to the crew screens alone — the other pilots decoded it to
  throw it away (audit NET-19, 13 Nov 2026).
  A link half dead — no pong for 6 s — is judged dead, closed and tried again (before 13 Nov 2026, audit NET-23: « online »
  until a TCP error); with more than 64 kB queued on the WebSocket, our relayed samples are skipped, not stacked behind (the
  direct links' own rule).
  A hard event said while the link is down (a docking, a boarding, a hit, a result…) is kept — 32 at most — and sent once
  the room is taken back; a soft one (telemetry, wingmen, the datalink, the instruments — said again anyway) is not (before 13
  Nov 2026, audit NET-10: lost).
- A room holds 8 devices, 4 of them pilots. It is kept on the server until its owner deletes it; its clock
  runs on while nobody is in it.
- **Settings › Network › Network menu** off: no trace of the network in the game.

## Flying together over the Earth (R1)

- **Each player flies his own craft** (the F-35, the Ranger, the Lander…, several of the same kind): the
  others' are drawn where they are — an F-35's surfaces, gear, nozzle and STOVL doors moving as its pilot's
  controls move them, its afterburner's flame, its engines' trails, its wingtips' threads and its vapour
  sheet pulling hard —, their name, craft and distance over them (an arrow at the edge when off screen), on
  the F-35's radar in their colour with their track and their height against ours.
- **Shown now**: carried from their last sample by their motion (velocity, acceleration, spin), a
  disagreement taken in smoothly — a wingman 25 m off flies 25 m off (a fifth of a second's delay would put
  him 50 m behind at 250 m/s). Put elsewhere — another craft taken, a gap his speed does not account for —, he stands at
  the one place, then at the other: never drawn sliding between them (`placed`, `src/net/remote.ts`).
- **Beside** (the room panel, each other pilot): your craft put off his right wing at his speed, his heading
  and his height — in formation; on the ground, parked beside him. `__bh.net.teleport(slot, gap?)`.
- **A wingman by the wheel**: Tab held › *Flight* › *Ana's wingman* (each pilot of the room flying in the Earth's
  air; *Leave the formation* when in one), TARS's "join Ana" too: the formation below, in **the first free
  place** of the shape chosen — his AI wingmen's and the other players' on his wing (each page tells the room
  whose wing it flies, every 2 s) taken; all three taken, in trail behind him, 80 m and more.
- **Formation** (the room panel, each other pilot flying in the Earth's air; again: off): your autopilot flies
  an echelon off his right wing — clear of both wingspans by 15 m (26 m between two F-35s), 15 m back — and
  holds it, his turns and his speed's changes followed; the HUD says `FORM ANA 4 M` (his name, the slot's
  distance). From where you are it rejoins (3 km in two minutes, slowing on its own — the air brake when idle
  is not enough — not to overshoot); farther than 20 km, or on the ground: Beside first. The stick, the
  throttle, the autopilot's keys or another autopilot let it go: the altitude, heading and speed then held.
  It never comes within reach of his wings: abreast of him closer than 14 m it is pushed out, and to cross to
  his other side it goes behind him (35 m). `__bh.net.formation(slot, { side?, gap?, back?, up? })`.
  The law (`game/formation.ts`): each axis of his frame a damped loop on the slot's error, its closing speed
  capped and slow enough to stop on it; his turn from his bank at once (led by his roll's rate), his speed's
  changes from his track; the bank, the flight path and the autothrottle's speed flown by the plane law.
  Measured on kerr-mini (`tests/e2e/net-formation-ap`, the light wind): 3.2 km behind and 1 km aside, on the
  slot in 115 s and held within 4 m; Ana's 90° turn at 30° of bank with Ben on the inside, 7–13 m at worst as
  she rolls in, then 6 m; her speed-up from 220 to 250 m/s, 12–14 m at worst (his afterburner), then 6 m; from
  55 km, Beside then on the slot within 8 m. In calm air with a steady leader: under a metre.
  ![Ben in formation on Ana's right wing](progress/net/form-b.jpg)
- **The room's time**: ×1 (real time) for everyone, a warp asked refused; joining sets the scene on the
  room's hour (the same Sun) when it is more than a minute off.
- **The direct links**: a WebRTC data channel to each other page — unordered, never resent —, set up through
  the room server, the samples straight (1–3 ms on one network), through the server while a peer is not
  reached; the room panel says how each one's samples come (direct, local · relayed · via the server).

Measured on kerr-mini (`tests/e2e/net-flight`, two pages): a direct local link, 1–3 ms; the two F-35s in
formation each see the other 27.6–27.7 m off; the leader's afterburner seen lit on the wingman's screen.

Two Macs, the room server in production between them (`tests/e2e/net-formation`: the leader here, the wingman
on kerr-mini, both on the autopilot's 3000 m, 090°, 220 m/s, logs side by side by the room's time, 3 min):
- in calm air the gap stays 40.0–40.1 m (drift 4 cm): the two pages fly the same flight;
- in the light wind (its turbulence each craft's own) it opens from 40 to ~105 m in 3 min (≈50 m back, 35 m
  out) — as two real jets on their autopilots would: they hold the air's speed and a heading, not a place;
- whatever the gap, each page draws the other where he is to 2–5 cm (at most 9 cm).

**The Space Shuttle in a room** ([PLAN-RESEAU-APPAREILS](PLAN-RESEAU-APPAREILS.md) A1, A2, 28 Dec 2026):
- the others see its payload bay, its gear, its elevons, its body flap and its speed brake, its chute, its antenna and its docking ring,
  its robot arm and what its bay carries, each of its engines by itself (an orbital burn lights two flames, not seven), its tank and its
  boosters while it has them;
- **one Shuttle a launch pad**: 39A taken, yours stands on 39B — both taken, you are told by whom; two that stood on one pad before they
  met: the later comer is moved, unless its count is running;
- **a launch is seen by all**: the towers and the arms as its pilot has them, the count in his name's tag (`T−00:40`), the water, the
  engines, the smoke, the boosters then the tank falling away, the sound after the way it has to come;
- **Beside** a Shuttle on its pad puts you at the pad's foot, half a kilometre south, facing it (a Shuttle of yours: the other pad);
  while it climbs: not there, once in orbit;
- nothing docks to its ring through doors that are shut: the pilot is told, the docking autopilot too.

**Helicopters and drones in a room** (A3–A6, 28 Dec 2026):
- **heard and seen by night**: another's rotor and turbines within 4 km, at their place, their pitch by the way it goes; every craft's own
  lights — navigation, strobes, beacons, landing lights, a helicopter's searchlight — as their pilot has them, points of light within
  15 km, their beams on the ground within 2.5 km;
- **a rescue is seen by all**: the one waiting, their raft, the orange smoke, the lamp in the dark, the painted pad, the loads left on the
  ground; the exercise's name in the pilot's tag; told again to who comes later;
- **a helicopter on another's wing**: *Fly itself › Ana's wingman* on its wheel, or Formation in the room panel. It joins from up to 10 km,
  keeps the first free place a rotor clear, stops with who it follows; up to 66 m/s, beyond you are told; the hand on the stick lets
  go. Held within 2 m in a cruise, 5 m in a turn at 2°/s (`tests/heli-form.test.ts`, no wind). A drone, the Shuttle: refused, with why;
- **Beside** in a helicopter: hovering or flying at their side, its lever where it balances; in a drone: set down on the ground there;
- **Follow** shows the other's craft as they have it: a rotor turning, what hangs, a Shuttle's bay, arm and tank, their lights;
- **a helicopter's exercise proposed to the room**: *School › Propose to the room* on its wheel, TARS's `room challenge`; the best mark
  first on the Results tab. **The Shuttle's one landing** is a challenge too: 25 km up, 80 km from Edwards, the best graded landing wins;
- **A visit to the Shuttle**, a co-op mission: one opens the payload bay and holds still, the other, put 150 m out in a Ranger, docks;
- the Shuttle's controls handed over with its bay, its arm and what it holds, its tanks and its systems as they are.

Not yet: another's Ranger gear (a uniform of the flown craft's).

## Matches (R3)

- **A match** (the room panel, a pilot: the mode, what is flown, the rules — infinite ammunition,
  invulnerable, friendly fire, enemy missiles, the time, the kill limit): **everyone for himself**, **two teams**
  (blue and red, dealt in turn), **together against the aggressors** (the four fights), a **gate race**, a
  **landing contest**, a **drone race** (PLAN-DRONE-SIM-AAA DS11: a drone course — Le Bourget's strip, the Champ-de-Mars).
  An 8 s countdown on the room's clock, then each pilot put at his start: the arena's ring
  of 8 km over Rogers Dry Lake facing its middle, the teams abreast 15 km apart, the fight's start abreast,
  the race in echelon (60 m right, 40 m back), the landing in trail 2.5 km apart, the drones set down abreast on the course
  (2 m apart, disarmed, a fresh pack). A drone race's time is its pilot's from his start gate, judged on his page; the
  others confirm it (its laps the course's, their sum the total), else it counts as not finished; the demonstration's
  laps do not count.
- **The drone in a room** (DS11): sent as the others' craft are — the sample's kind `drone` (6), its airframe, its four
  rotors over their hover, its props, its propwash and armed (`F_ARMED`) in the bytes an aeroplane's surfaces use —,
  drawn with its own airframe's model, its rotors heard where it is (the nearest spinning within 300 m), never boarded;
  4 pilots a room, drones included. A page that does not know the drone refuses its samples.
- **In the fight**: the others in your world where the network puts them — team-mates blue, never locked,
  never hurt unless friendly fire —; **your shots judged by you** (a hit on another sent to him, his damage
  his); the host's aggressors going after the nearest pilot, run on his world, sent to the others with their
  missiles; **every pilot's missiles sent** — drawn with their smoke, the missile warning when one chases you —;
  your countermeasures drawing the others' missiles too.
- **Shot down**: said to all (the kill feed: *Ben ✕ Ana · AIM-120*), the kill counted; **your craft out of
  control** as the fight's wrecks are (`game/wreckfall.ts`: the controls cut — stick, throttle, autopilot —, its
  wings no longer lifting, its nose dropping to where it goes and rolling round it, 240 m/s down at most, burning,
  its smoke trailing; the ground's height over the WGS84 ellipsoid and its relief), **down to its crash** — the
  explosion, a column of smoke rising 45 s —, the crash then watched from 700 m back and 260 m up (shot down by
  another: his craft followed 2.5 s on — the kill cam); a fall longer than 45 s breaks up in the air. The others
  see the same: the craft falling as its samples bring it (not hidden), its smoke, its explosion where its pilot
  says it ended (the `impact` event, the Earth's coordinates), hidden from there. **The AI wingmen** shot down
  fall so too (`controller/wingmen.ts`): their wreck flown down by their host, sent to the room marked falling (no
  longer a radar track), its smoke on every page, its crash's explosion and smoke where the host says it ended (the
  `wingCrash` event). Back in the fight 5 s after the
  crash on your place of the ring; a **mid-air collision** between two players destroys both (out of a match:
  no pause, back on the nearest runway 4 s later).
- **The HUD**: the hit marker (four ticks; a kill: thick and red), the score bar (the mode, the clock, the
  scores or the teams'), the big words (the countdown, *GO*, *shot down by … — back in 4 s*), the end's
  ranking; a newcomer told of the match running.
- **The host leaves**: only the host calls a match's end (time, score, everyone finished). Since 9 Dec 2026, his leaving the
  room ends it on every page still in it, each on its own sheet (« The match's host left: the match is over »); before, it ran
  for ever there (V8, `netmatch-pure.ts hostGone`). A pilot leaving a race or a landing: the time limit ends it.

- **The free fight** (in a room, in the F-35, no match running, nor a mission, a lesson or a challenge of one's
  own; the setting *Free fight in a room*, on by default): weapons live — the air-to-air stores, the gun —,
  **every craft a target**: the other players (orange, locked by Tab like any track), their AI wingmen and
  ours (friendly fire on), the real airliners, ships, carriers and escorts the radar sees — the one locked, and
  any within 6 km (the gun's), taken into the fight as a stand-in placed from the radar's picture each frame
  (`controller/fightproxy.ts`); shot down, the real one is gone on every page of the room (*Ana ✕ AFR123*). The
  radar weapons free: a friend's datalink track locked too. Shot down: out of control to the crash, as in a
  match (above), then back in the air 6 s after it, 15 km south, 5 000 m up. No score to reach, no end; the bar says *Free fight* and the kills. A match asked replaces it.
- **Co-op**: the pilots one side (blue, never locked, not hurt unless friendly fire) — they were each other's
  targets before.

Measured on kerr-mini (`tests/e2e/net-shotdown`): Ben shot down 2 300 m up, his craft down in 24 s, rolling
1.6 rad/s, its nose dropping — on Ana's page 2 284 → 2 175 m when 2 283 → 2 180 m on his —, its crash on her page 11 m
from his craft's last place there, on the ground; the kill cam on her, Ben again 5 000 m up 6 s after. His
wingman Two shot down so: 90 m lower 4 s on on both pages, down in 24 s, its crash on Ana's page on the ground.
(`net-battle`: Ana down in 34 s from the arena's 4 000 m.)

Measured on kerr-mini (`tests/e2e/net-battle`, `net-coop`): the AIM-120 fired at 15 km seen on the target's
helmet at 15 km, the kill on both score sheets; the host's drones on the guest's world within a metre; the
guest's AIM-9X downing one, the kill his on both; the racers 72 m apart at the start.

## The voices (R2)

- **Microphone on** (the room panel): the browser asks once; our voice sent on each direct link (WebRTC,
  Opus — echo cancelled, noise suppressed). It opens **by our voice** (the default, a threshold), **by a key
  held** (push to talk: the key chosen in the panel — no key of the flight's is free) or **always**.
- **Each other heard through a radio** from craft to craft: a headset's band, a little drive, a hiss while
  he speaks, the **Quindar tones** at the start (2 525 Hz) and the end (2 475 Hz) of each transmission, as
  Apollo's; the engines, the ambience and the score lowered under him (−8 dB); who speaks lit in the panel
  (◉) and on his name tag; each one's volume.
- **Two devices on one network are not heard** (they are in one room: an echo) — a checkbox to hear them.
- The relay (TURN) for the phones on 4G: the server's coturn, once turned on ([DEPLOY.md](DEPLOY.md)); STUN
  alone until then.

Measured on kerr-mini (`tests/e2e/net-voice`, two pages, a spoken phrase as each microphone): each one's
voice received by the other at −8 to −12 dBFS, shown speaking, two Quindar tones; the same network's muted.

## Following another, the screens added (R4)

- **Follow** (the room panel, each pilot): your craft becomes his puppet — placed where he is each frame,
  his kind, his surfaces, gear, nozzle and flame, his instruments (his telemetry four times a second: the
  fuel, the throttle, the gear, the flaps, the air brake) —, **every view** of the game on it (the cockpit and
  its panoramic display, the chase, the fly-by, the free one around him…). A craft of yours lost before: its
  screen is put away meanwhile, and comes back with your controls, over your craft as it was lost, its choices with it.
- **Meanwhile your own craft is flown by its autopilot** (29 Dec 2026): it flies on, the others see it, « flown by its autopilot » on its tag. An
  autopilot already engaged keeps its orders; else an aircraft holds its heading, height and speed, a helicopter its place (its heading if it was fast), a
  spacecraft its orbit; an FPV drone holds its height and drifts with the wind. Relief ahead is climbed over, or turned back from; the fuel is
  called at 10 and 3 minutes; an aircraft does not land by itself. **⇧K** takes it back where it has come to, its autopilot still on; **⌫** takes it
  back and cuts everything; any other order to it is refused, and says why. In a match or a fight you cannot begin to follow (shot down in a
  match, you can); a Shuttle gliding by hand must be given to its landing autopilot first. Your AI wingmen fly on with it and a shared mission goes
  on; its debrief, a lesson's or a landing's report is said in a line and opens at your return. Ejected, your pilot comes down meanwhile, the wheel to
  take a wingman over waiting for you. A crew's console goes on showing your craft, and says its autopilot flies it. TARS follows a player, says how your craft is held and gives it back.
- **A spectator** (the room link with `&role=spectator`, or the panel's role) follows the first pilot at once;
  **an instruments screen** (`&role=instruments`) too, in his cockpit.
- **The kill cam**: shot down in a match by another, your crash seen, then his craft followed until you fly again.
- **Add a screen** (the room panel): the room's link as a **QR code** — a phone's or a tablet's camera opens it
  (over HTTPS: samlepirate.org) — as a spectator, an instruments screen or a pilot; the code is ours
  (`src/net/qr.ts`, byte mode, correction M, versions 1–10, checked module by module against Python's
  qrcode).

Measured on kerr-mini (`tests/e2e/net-spectate`): the followed craft within 1–11 m of where its pilot has it
(read 0.1 s apart), its gear posed from his, the F-35's HUD and cockpit; the pilot sees nobody.

**No alarm of yours on his flight** (28 Dec 2026): his systems and his damage are not sent, and yours are not his. While he is
followed the HUD, the sound, TARS, the TCAS and the missile warning keep quiet; only his radio heights are called. A followed drone's OSD
is not shown, its rotors are heard. The displays of his A320, his Shuttle or his helicopter are not sent: they say so (« NOT RECEIVED »). His
F-35 shows what its pose tells and the fuel he sends; neither our weapons nor our fight.

Not yet: the spectator's free-fall prediction ("IMPACT …") is his own craft's (no lift), not the pilot's;
the instruments' route and autopilot modes are the pilot's own only on his screen.

## On foot together (R5)

- **Walking** (⇧K out of a landed craft, or the On foot mode): the others see your astronaut — the real one,
  his skinned body, his gait (walk, run, the turn, a jump) from your speed —, where you walk on the Earth, your
  name over his head ("on foot"); your parked craft is seen too. Samples 15 times a second, his place and
  speed predicted to now as the craft are.
- **Board a friend's craft** (⇧K on foot by another's landed craft — within 4 m of either door, or 2 m of its
  hull): you ride in it as his **passenger** — his craft yours to see from every view, his instruments, his
  flight; the pilot is told ("Ben is aboard"), the room panel and his name tag say so. Your own craft is left
  parked where it was.
- **Get off** (⇧K once his craft is landed and still): on foot at its right-hand door, its nose ahead; your
  own craft back where you left it (to the decimetre).
- The others' craft are placed from your camera wherever it is — on foot 14 km from your own craft, the one
  beside you stands beside you.
- **On the Moon, on Mars** too: a craft landed there is sent fixed to that ground (not coasting: it no longer
  drifts on the others' screens), its astronaut walks there.
- **Beside** a player on foot: you on foot beside him (2.5 m to his right, facing as he does), your craft
  parked by his if it stands on that ground.

Measured on kerr-mini (`tests/e2e/net-walk`): two astronauts 12 m apart on Edwards' apron, each seen by the
other at the right distance; one walks 3 s — seen moving at 1.1–1.3 m/s; he boards the other's F-35 (his view
on it within 0.1 m, landed: no false lift-off called), gets off 8 m from it, his own F-35 back 14 km away
within 0.1 m.

Not yet: with the grass turned off, the others on foot are drawn only while you walk too; a passenger's
seat is the pilot's view (no second seat modelled). In orbit, going aboard a docked craft, the copilot's controls
and the controls handed over came with PLAN-VAISSEAUX N3 (below, *Spacecraft together*).

## Together in space (R6)

- **The room's warp**: each pilot's warp is his vote; the room runs at the slowest asked. A slowdown is at once
  for everyone (dated when its pilot slowed); a speed-up waits until every pilot asks for it — "×100 asked —
  waiting for Ben" in the time bar, "Ana asks for ×100 — warp up to accept" on Ben's (warping up accepts it);
  then it starts at one instant for all. A pause pauses the room ("paused by Ana"); an empty room runs on at ×1.
- **Out of view** (13 Nov 2026, audit NET-14; `src/game/out-of-view.ts`): a pilot whose tab is put aside (or window
  minimised) stops nothing — the room's clock goes on. His page tells the server (`{ type: "presence", away }`,
  feature `"presence"` in the welcome's `f`); the others see it ("Ben is out of view — the room goes on", an
  *out of view* chip by his name in the Network panel) and his ask of the pace is not counted meanwhile — a pilot
  who had paused and left no more holds the room paused. Back, his ask counts again, his scene is set on the room's
  hour at his first frame and he is told ("Back in view after 42 s: the scene set on the room's hour"). His own
  craft stood still meanwhile (the browser draws no frame for a hidden page): the others see it as after any
  silence of its samples.
- **One clock**: each scene is kept on the room's (eased from half to twice the pace, set on it at once if it fell
  far off — a stall —, or at the return from out of view, said); the samples carry their sender's scene time and are
  read at the reader's — a clock a little off misplaces nobody.
- **In orbit**: above 100 km (or out of the Earth's sphere) a craft is sent in the inertial frame of the body
  whose sphere it is in; coasting (no thrust) it is carried along its orbit (Kepler, plus the pulls besides the
  body's centre its pilot measures — the Earth's flattening, the Moon, the Sun —) between its samples, 1 to 30 a
  second as the warp runs faster, one at once when it leaves the orbit the others carry it on.
- **Seen**: drawn within 60 km, beyond a tag with the distance (thousands of km); **targets** (Tab, the map, a
  click): the HUD's distance and closing rate, the lock, the rendezvous, the 3D map with each one's orbit;
  **Beside** works in orbit (200 m off the wing, at the same velocity).

Measured on kerr-mini (`tests/e2e/net-space`): two Rangers 200 m apart in a 400 km orbit; Ana's ×100 held at
×1 until Ben accepts, then 500 s of the scene at ×100 — both scenes within 0.1 s of the room's clock, the
formation kept (169 m); Ben slows to ×10 then ×1: at once for both, both within 1 s; Ben targeted: the HUD's
168 m = the view's; a quarter orbit away: a marker 6 400 km off.

Decided (PLAN-VAISSEAUX N6): one room clock, no pace following the proper time — each one's τ shown on his tag
(R8); a pilot burning holds the warp, and the panel says who. Not yet: a date change in a room.

## Docking together, the persistent world (R7)

- **Docking to another's craft**: target him (Tab, the map), fly in on the docking HUD or engage **DOCK** (B):
  the autopilot brings you onto his free port as onto the station's. At the capture the lighter craft latches
  onto the heavier (at one mass the later comer): it is **held** by his — its place his composed with the
  ports', its cameras and screens kept —; he flies the assembly and sees you on his port, rigid. **UNDOCK** (or
  a push): the springs part you at 5 cm/s. He leaves the room, or you do: you are let go at once (since 9 Dec 2026 — before,
  held 3 s more on his last samples, and out of the room the link kept); docked to the craft of a player away (the persistent
  world, below), you stay. A docking onto a craft already docked onto yours is refused: one assembly, flown by one of the two
  (V8's room docking explorer, `tests/verify/room-dock-explore.test.ts`).
- **Contacts**: a craft striking another's hull bounces off it; the other gets its share of the blow (by their
  masses). (The mid-air collisions of the fights stay in the Earth's air.)
- **The persistent world**: the room keeps each one's craft as he left it — parked where it stood, or on its
  orbit (carried on by Kepler): the others see it ("Ana (away)"), target it, dock to it. Back in the room,
  **Back to my craft** (the room panel) puts you on it where it is now; a Space Shuttle with her bay, her arm and what it holds, her tanks and
  her systems as you left them (kept by your browser, for the last eight rooms: from another device she comes back shut and full). A craft left flying in the air is not shown to
  the others (it would hang there frozen — audit NET-18, 13 Nov 2026); its pilot still gets it back. The world keeps those it
  serves: a device with no craft left — a crew console, a spectator — is forgotten ten minutes after it left, and a room remembers
  64 devices at most, the oldest seen let go first (audit NET-17, 13 Nov 2026: every one stayed for ever).

Measured on kerr-mini (`tests/e2e/net-dock`): Ben's Ranger drifting at 15 cm/s onto Ana's Endurance's fore hub:
latched, held within a millimetre of where her craft carries him, seen on her hub (14.7 m from her centre);
Ana moved 1 km: Ben with her (1.5 cm); undocked: 0.2 m apart 4 s on; the DOCK autopilot from 25 m to the
capture; off the axis at 0.5 m/s: "Contact with Ana's Endurance · 0.42 m/s", her share received; Ana gone:
her Endurance on its orbit, Ben docks to it; Ana back on it, 3.6 m from Ben.

Not yet (still after PLAN-VAISSEAUX N): a shared free craft (the room's own Endurance) with leases — it needs
craft ids rather than one craft a player; the assembly's mass for the host; a remote Ranger's gear and lamps drawn
(the `F_LIGHTS` flag is sent).

## By Gargantua (R8)

- **On Gargantua's side** each craft is sent on the hole's map (Boyer–Lindquist's flat map, its coordinate
  velocity); the others near yours are brought into your camera's rest frame — drawn, tagged, **Beside** works
  there too (in orbit about Miller at a third of the speed of light, 200 m off a wing).
- **Through the wormhole**: those on the other side are tagged on its mouth ("by Gargantua — through the
  wormhole", "in our solar system — through the wormhole").
- **One clock** for the room — its coordinate time —: by Miller your proper time runs slower, and your tag says so
  to the others (τ ×0.85 in a 400 km orbit about Miller).

Measured on kerr-mini (`tests/e2e/net-gargantua`): two Rangers about Miller, each seen 206 m from the other; Ben
back by the Earth: Ana tagged on the mouth with her clock's rate.

Not yet: the markers bent by the lens far off (they point straight); a remote Ranger's gear and lamps.

## Spacecraft together (PLAN-VAISSEAUX N1–N6)

The spacecraft's own play in a room ([VAISSEAUX.md](VAISSEAUX.md), *Playing together*; the sheets
`docs/progress/vaisseaux/N1.md` … `N6.md`). What is validated on receipt: the fleet's state (`stel`: a wrong field
and the message is dropped), the amounts given (finite, positive), the reports (`rpt`), the copilot's orders (their
schema, as the crew's) and the instruments' `others` block (bounded, its colour checked).

- **The fleet** (N1, `net/spacefleet.ts`): each pilot in a spacecraft sends **`stel`** once a second — the craft,
  the body of its sphere, its altitude and flight state (orbit, landed, escape, wormhole…), its Δv left, its
  unrepaired failures, its docking, its O₂ and battery, its side of the wormhole. The panel's **Fleet** tab lists
  them, oneself first, then nearest first: where, Δv (km/s for the game's tanks), consumables, failures, range and
  closing ▼ or opening ▲ speed (a jump does not count as a speed).
- **Targets** (`assign`, since 2 Dec 2026 — PLAN-GUERRE-AAA W13e): a leader gives a player of his room a target of his picture (its
  track id, name, kind, WGS84 place; `null` lets it go). The player's page selects the same target on its own picture (by its id, else
  the nearest of its kind within 500 m — a shared theatre's mirrors have their own ids), says it on the radio and shows it on his PCD's
  TEAM page (« TASKED BY … »). A player is told, never flown; the payload is checked at its arrival.
- **SPI** (`spi`, W14f): a player's sensor point of interest (its EOTS's point, else its selection: WGS84 place and name; `null` lets
  it go), to the whole room; shown on the others' TSD, ATK and TEAM, their EOTS slaved to it by its SPI key.
- **Orders** (`sorder` / `sorder-ack`): *Come to me*, *Hold on me*, *Dock to me*, from the Fleet tab or the craft's
  wheel (Fleet › Room fleet, then the pilot targeted). The other gets a card (Accept / Refuse, 30 s); accepted, his
  craft targets ours and his autopilot docks or keeps station when within its reach (3 km), else it targets and
  says to plan the rendezvous; the answer comes back to the giver's panel.
- **Proximity**: "PROXIMITY" under 200 m closing faster than 1 m/s, or under 1 km and less than a minute from
  impact; "Traffic" under 2 km and 3 min; never between docked craft nor for a passenger; once a craft per 15 s.
- **Sharing between craft docked to each other** (N2, `net/spaceshare.ts`): **`xask` / `xgive`** — propellant,
  power, oxygen asked from the Fleet tab, as much as one's tank can still hold; the other's card; accepted, he
  gives without ever going under **25 % of his own capacity** — his client takes out, the receiver's adds within
  what it holds; the amounts must be finite and positive, told in their unit (t or kg, kWh, kg of O₂); propellant
  only in the scenes that count it. **`xtgt`** sends one's target (aiming at his craft, he aims at ours);
  **`xplan`** one's mission plan (up to 12 burns, at their times on the room's clock, the past ones dropped).
  Measured (`net-share`): Ben at 10 kWh asks 50, Ana 2 000 → 1 950 kWh, Ben 60.
- **Aboard, the copilot, the controls** (N3): docked to another's craft in orbit, **Go aboard** (the Fleet tab, or
  ⇧K) — his passenger, every view and instrument his, one's own craft left docked (⇧K back to it); the Fleet tabs
  say "aboard: Ben". The passenger's **copilot** buttons — SAS, prograde, retrograde, hold off, station keeping,
  autopilot off, ring + and −, execute the plan — go by the crew screens' path (**`crew-cmd`**, checked by their
  schema, at the crew's rate), under the pilot's crew lock; the answer comes back ("Copilot: Ring: 5 rpm asked").
  **`helm-ask` / `helm`**: the passenger asks for the controls, the pilot accepts; the passenger takes the craft
  where he saw it (the pilot's track, relative to his body and the room's clock) with its propellant, battery and
  oxygen (a refusal is `helm-no`); the former pilot rides as his passenger, a **`board`** event with `gone: true`
  telling the room his old craft is gone (no longer drawn, dockable nor struck). In our universe only. Measured
  (`net-crew`): Ben flies the Endurance 80 m from where Ana's would be (≈ 10 ms of Kepler at 7.7 km/s).
- **Reports and room challenges** (N4, `net/roomboard.ts`): every report flown in a room — lesson, challenge,
  mission, phase report — goes to all as **`rpt`** (a toast at each), with a stable reference
  (`challenge:dock-clock`, `mission:iss`, `lesson:holds`) read in each one's language, a challenge's medal and raw
  result; checked: kind, grade 0–20, reference, medal, measure. The **Results** tab ranks each pilot's best per
  thing flown (a challenge by its result, lowest first; the rest by the grade; one's row in blue). **Propose to
  the room** on a challenge's card (**`rchal`** / **`rchal-in`**): those who accept are put at the same start and
  are **ghosts** to each other while both fly it — a name, never a craft to strike or dock to; a pilot done stops
  being one; the tab's banner says who flies it.
- **Co-op missions with roles** (N5, `game/coopmissions.ts`): *The Moon together* (Endurance — the orbit · Lander
  — the descent) and *The rescue together* (Endurance — stop the tumble · Ranger — the docking), proposed from the
  missions panel's *Co-op, in the room* (**`coop`** / **`coop-in`**, one pilot a role, the first who accepts);
  each objective and each role's end sent as **`coopst`**; the Results tab shows each role, its pilot and its
  progress ("2/2 ✓"). Won when every role is done, lost as soon as one ends without its objectives; the mission's
  report to the room's board; a pilot leaving frees his role ("free", *Take the role*).
- **Time, sound, the crew's map** (N6): the room runs at the slowest pilot's warp and a pilot burning holds it —
  "×10 asked — waiting for Ben (burning)" under the clock, "held by Ben (burning)" in the panel (burning read from
  his telemetry); the nearest craft burning within 3 km is heard as a rumble at its place (its throttle the
  volume; clearer in air, dull in vacuum); the instruments' **`others`** block (up to 8 craft about the same body,
  in km, checked colour included) puts the room's other craft on the crew console's ORBIT view.

Measured on two browsers (`net-fleet`, `net-share`, `net-crew`, `net-board`, `net-coop`, `net-time`; three for
`net-time` with a crew screen): the orders, the transfers, the copilot and the handover, a room challenge ranked
("1. Ben 20.0/20 · 🥇 2.9 s"), a co-op mission won on both screens and a role freed, Ana hearing Ben burn 400 m off.

Not yet: the room's own Endurance on a lease, boarding from the host to its docked guest, mission control as a
counted co-op role, a role taken back after reconnecting, the other craft on the crew's 3D map, recorded voice
messages behind the wormhole.

## How it works

- **The room server** (`server/rooms.ts`, Bun, SQLite): the rooms and their members, the clock, the room's
  events, the craft samples passed on. In production at `wss://stream.samlepirate.org/`
  ([DEPLOY.md](DEPLOY.md)); in dev and in the tests on the page's own server at `/net` (`#server=` picks
  another, `?prodnet` the production one from localhost).
- **The protocol** (`src/net/proto.ts`): JSON for the room's business, 104-byte binary samples for the
  craft (float64 position, velocity, attitude, spin, acceleration, what the craft shows: throttle,
  afterburner, gear, flaps, STOVL, the flight controls' commands, α, CL, Mach). The drone, the helicopters and the Space Shuttle have a
  block of their own in the bytes their kind has no use for: a page or a server from before still reads the rest as it did. What
  changes slowly is an event said again every 5 s — the Shuttle's arm (`sts`), its launch pad (`pad`) —, so a newcomer has it too.
- **The input boundary** (`src/net/inbound.ts`, since 13 Nov 2026 — PLAN-RESEAU-DURCISSEMENT RD1): what another member
  sends is data, never trusted. Each relayed event is read before the game sees it — its envelope (an object, a short
  kind, a `to` slot) and, for the kinds the game keeps and reads every frame (`match`, `matchEnd`, `cs`, `dock`, `tel`,
  `bump`, `board`, `wingCrash`, `hit`, `hitWing`, `down`, `crash`), every field: finite, bounded, of its shape; one that
  is not is dropped and counted. A listener that throws is counted (`__bh.net.net.inbound`), never thrown into the
  frame; the network's steps of the frame are guarded the same way. Samples: finite and within their bounds (a place
  within ~70 AU, a speed under light's), from a member of the room, a time within a minute of the room's (stretched by
  its pace); a direct link's sample carries the link's slot, not the one the sender wrote. The server reads the same
  way: a malformed event or sample is neither passed on nor kept for newcomers (`/health` counts them: `rejected`). A
  page of another protocol version is refused at once and told ("reload it"). Before: one malformed `match`, `tel` or
  `dock` froze every member's image (an exception before the render, each frame) and the server replayed the match to
  each newcomer — reproduced, then closed, by `tests/e2e/net-inbound`.
- **The server defends itself** (`server/rooms.ts`, since 13 Nov 2026 — RD2): one address creates 10 rooms an hour at
  most (its address: the proxy's `X-Real-IP`); an empty room is let go 30 days after its last use; a connection's JSON
  messages ride a bucket of 120 refilled 60 a second (a page sends ~20 a second; past it, dropped and counted); five
  wrong passwords from one address to one room in ten minutes, then half a minute's wait ("Too many wrong passwords");
  passwords kept salted (argon2id — an older room's sha256 still read, salted at its next good guess); a member's
  device — the key to his slot and his world — is never sent out: the roster and the world show a public id, the same
  at each reconnection (the crew console follows a pilot by it), so copying it takes nobody's place; a slot taken back
  keeps its role unless the room has a pilot's place for it; the TURN relay's credentials only to a member of a room.
  Two tabs of one browser share its device: the newest tab joining takes the slot, and the other — its socket let go as
  "replaced" — leaves the room and says so ("The room was opened in another tab of this browser: this one left it"),
  not reconnecting (before 13 Nov 2026, audit NET-05: it reconnected, took the slot back, and the two tabs expelled each other
  twice a second, the room's roster and links rebuilt each time — 12 rosters in 3 s, `tests/net-rooms.test.ts`).
  Each defect was seen first (`tests/net-server-defence.test.ts`, before the fix: 60 rooms from one address, 3 000
  events passed on at once, a member's place taken by his published device, a fifth pilot, no slowdown, no expiry).
  A slot stays its device's across a common cut (a server restarted): the room's world keeps each one's slot, given back at
  his return and held ten minutes; before 13 Nov 2026 (audit NET-13) each took the first free in his order of arrival — the
  slots, which carry scores, teams, formations and roles, were swapped. What the page keeps of a player by his slot (his
  telemetry, his craft handed over, his spacecraft's state, his answer to an order) goes with him, and with the room (before:
  never — a slot « handed » stayed so in the next room, its craft never drawn).
- **The clock** (`src/net/clock.ts`): NTP's exchange, the offset of the fastest eighth of the last 64
  exchanges; within a millisecond between two pages on one machine.
- **The others** (`src/net/remote.ts`): shown a little in the past — late enough for the next sample —, a
  Hermite spline between samples, carried on by their motion beyond the last one (then a ghost), a
  disagreement taken in smoothly.
- **The network lab**: `#netlab=latency,jitter,loss` (e.g. `100,20,0.05`) makes up a network on top of
  the link.
- **The bot** (`src/net/bot.ts`): `bun src/net/bot.ts --room CODE` joins a room and flies a circle over
  Edwards, 30 samples a second.

Measured on kerr-mini (two pages and the bot, `tests/e2e/net-rooms`): round trip 5–7 ms, the samples 5 ms
late (95 %: 27 ms), the others shown 60–75 ms late, the two pages' clocks within 0.3 ms.

## Tests

End to end too: `tests/e2e/net-heli` (a helicopter by night, its rescue), `net-follow` (on another's wing, in their view), `net-modes` (the
exercises, the visit to the Shuttle), `tests/e2e/net-launch` and `net-shuttle` (the Space Shuttle seen by another: its launch, its bay, its docking — one page, the
other player flown in Bun by `tests/e2e/lib/peer.ts`), `tests/e2e/net-fleet`, `net-share`, `net-crew`, `net-board`, `net-coop`, `net-time` (spacecraft
together, PLAN-VAISSEAUX N1–N6), `tests/e2e/net-gargantua` (by Gargantua, through the wormhole), `tests/e2e/net-dock` (docking together, contacts, the persistent world), `tests/e2e/net-space` (in orbit together, the room's warp, targets), `tests/e2e/net-walk` (on foot together, a passenger's ride), `tests/e2e/net-moon` (on foot on the Moon, Beside on foot), `tests/e2e/net-formation` (two Macs in formation, the drift), `tests/e2e/net-formation-ap` (the formation's autopilot: rejoin, turn, speed-up, let go, from afar), `tests/e2e/net-flight` (two F-35s: seen 8 km off, on the radar, the direct link, Beside —
formation, the same gap seen by both —, the afterburner seen). Unit: `tests/net-server-defence.test.ts` (the server's own defences: rooms per address, a flood, identity, roles,
passwords, expiry), `tests/net-inbound.test.ts` (the input boundary: each kind read, the game's own shapes taken and malformed ones
refused, samples bounded, a direct link's slot, the server's drop and replay, a throwing listener, another protocol's
page refused), `tests/net-core.test.ts` (the samples, the clock under 200 ms and 5 % lost, the Hermite within a
centimetre, the smoothing, the bot's flight), `tests/net-rooms.test.ts` (a real server: rooms, limits,
passwords, a reconnection's slot, the owner's delete, the rooms kept across a restart). End to end:
`tests/e2e/net-rooms` (the solo page untouched, a room from the pause menu, a page by the link, the bot,
the clocks, leaving), `tests/e2e/net-inbound` (a peer's malformed match, telemetry, dock and samples: the page keeps
drawing, the newcomer is not sent the bad match).
