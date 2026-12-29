# The menus — intro, title, launch screens, pause, settings

*[Version française](MENUS.fr.md)* — *up to date on 2026-10-29*

How one gets into KERR and moves about it: the intro played while the game loads, the title by way of playing, a
launch screen per way to play, the way into the game, the pause, the player's settings and the Lab. One visual
language (deep black, the disk's amber for what is chosen, Rajdhani capitals), one router, one focus in two
dimensions for the keyboard, the mouse, touch and a controller.

- The rework of 29 December 2026: [PLAN-AVANT-JEU-AAA.md](PLAN-AVANT-JEU-AAA.md) (French).
- The plan: [PLAN-TITRE-AAA.md](PLAN-TITRE-AAA.md) (phases E0–E11) and its progress sheets, one per phase, in French,
  with their pictures and measurements: [`docs/progress/title-aaa/`](progress/title-aaa/) — the whole in
  [FINAL.jpg](progress/title-aaa/FINAL.jpg).
- The credits: [CREDITS.md](../CREDITS.md), written from `src/ui/title/credits.ts`.

## The path

| moment | what one sees | code |
|---|---|---|
| **Intro** | black; a line of light under SAMLEPIRATE; the camera comes nearer and rises: the line was a black hole's disk seen by its edge; KERR. A key, a click or a touch passes it; the short version once seen. The words are static in `index.html`, animated on the compositor; the black hole is drawn by a Worker the page itself starts: all of it plays before the game's script arrives | `index.html`, `src/intro/` (intro.ts, intro.css; worker.ts, painter.ts; hole.ts and geodesic-table.ts, the black hole; path.ts, its camera) |
| **Title** | the intro's black hole, to the right; the emblem and KERR (glided from the intro); Continue; six ways to play as cards — On foot, By plane, By drone (DS14, 11 Dec 2026), By ship, Airport, Free camera —; More…; Settings. Built at the page's start, usable while the game loads: a launch chosen meanwhile is kept and run before the first image. Opened from the pause, it shows the game in progress behind it | `src/ui/title/title.ts`, `activities.ts`, `art.ts` |
| **On foot** | a tab per world (Earth, Moon, Mars), the place (the Atlas's destinations, an address, coordinates) on its globe, turned to it and lit at the hour chosen; a drag turns the globe, a click on it chooses that point; the hour of that place's own day, the weather (Earth) | `src/ui/title/foot.ts`, `globe.ts` |
| **By plane** | Free flight (the aircraft — F-35B or A320 —, the airfield — the game's sites or any of the world's 5 026 large and medium airports, found by ICAO, IATA, name or town (`assets/runways/v1/names.json`, `scripts/build-airport-names.ts`), any other by its code —, start, hour, weather, fuel — kept; each setting focused shows its picture: the aircraft, the airfield, the hour, the weather), Combat (the air missions, the fights), Flight school, Challenges (with their best marks). A flight starts in the cockpit | `src/ui/title/plane.ts` |
| **By drone** | (PLAN-DRONE-SIM-AAA DS14, 11 Dec 2026) a tab per drone — FPV 5″, whoop, cinewhoop, 7″, photo 250 g and 720 g — with its sheet read from its airframe (mass, pack, props, how it is flown, ALT HOLD); where to fly it — Paris's Champ-de-Mars facing the Eiffel Tower first, Le Bourget's runway, the Lac Blanc facing Mont Blanc —, its races (par and laps) and lessons (a photo drone's: shown locked, with why); More: the controls. Its picture: the 5″ held over the Champ-de-Mars at sunset, the Eiffel Tower and the skyline behind. A launch: the drone chosen, set down there disarmed (`TitleGame.drone` — the same path as `__bh.drone.fly`), then its race or lesson; within 3 km of the Eiffel Tower (`towerNear`) it turns « GIS data » on in flight and says so (Sam, 11 Dec 2026: the GIS's tower in front of the drone; ≈ 10–15 ms of GPU frame on a warm M1 Max). The pause's Change mode › By drone opens it | `src/ui/title/drone.ts`, `title.ts` (droneScreen) |
| **By ship** | the hangar: a tab per craft with its sheet and its film (once round it, turned by a drag), the destinations it can reach (a ground closed to the Endurance and to the Space Shuttle — a runway only —, said), its missions and scenes; More: the missions and the Interstellar campaign, the spacecraft challenges, the space school (as the flight's wheel opens them), the craft placed anywhere, every mission's briefing | `src/ui/title/ship.ts` |
| **Airport** | busy airports of the world offered with their local hour (the traffic is the real one, now: night there is night), any airport searched by its code or name; chosen, the airport view (PLAN-AEROPORT-AAA): its real take-offs and landings filmed by the Cinema director, no HUD, its queues, its caption, its radio | `title.ts` (airportScreen), `activities.ts` (AIRPORTS, localHour) |
| **Free camera** | the gallery full screen, a tab per kind (black holes, Gargantua, wormhole, solar system, Earth, landscapes), the focused scene behind | `src/ui/title/free.ts` |
| **More…** | Play (every scene, load), Create (photo, missions), Together, Learn (how to play, craft guides, discover, controls), Measure (the Kerr Bench, confirmed), The game (credits, language); the credits roll | `title.ts` (moreScreen, creditsScreen), `credits.ts` |
| **The Kerr Bench** | (kerr-bench/3, 17 Dec 2026) from More › Measure (confirmed: its page reloads the game) or `…/#bench`: three depths as cards (quick ≈ 4 environments, standard the ten, complete with the costs and J0's flight — each with its time), the environments as chips, the machine as the game recognises it (its lab class, its floor and aim; unknown: the class the kit would propose) and the profile applied from an earlier run (« Remove »), an optional name, what the report collects (no personal data). Running: a rail of the environments (pending, active, then its verdict and images/s) and a band (the environment, its step — placing, compiling, loading, settling, measuring —, the time left, « Cancel »); every sound of the game off; the menus hidden, the flight's HUD kept. Results: the Kerr Score (M1 Max = 1000) and the floor held in how many environments, a chart of each environment's images/s with the floor's line and the lab machines' ticks, the table (verdict, p95, GPU, waits), J0's flight along its 70 s, the costs by knob, « For your machine » (« Apply »), download, copy, compare with a report or the lab, run again. Escape cancels a run, then leaves for the game | `src/ui/bench.ts`, `src/bench/runner.ts` |
| **Into the game** | the menu slides out, the black comes in (400 ms), the launch runs under it; a scene loading screen if the scene's tracer must compile (the launch's picture full screen, its name, a tip, the stage and the orb, how far along the foot) — and, since CM3 (12 Nov 2026, [PLAN-CHARGEMENT-MONDE](PLAN-CHARGEMENT-MONDE.md) §8), while the departure's ground comes for a launch low over the Earth (the Earth's maps, each relief level z ≤ 10 drawn round the craft; « Le sol du départ se charge »), 15 s at most from the launch (`EARTH_WAIT_MS`), past which it lifts as before and says so (`__bh.entry.lastWait`, the veil's `data-earth`, a console warning); the black lifts and the HUD lights up element by element. The title's free flight (its airfield) and walk on the Earth (its place) are the departure as soon as chosen: their relief and the Earth's maps load while the player chooses (`renderer.departure`), dropped on another screen or when the title closes without that launch | `src/ui/entry.ts`, `src/ui/title/title.ts` (`depart`) |
| **Graphics card** | (22 Dec 2026) a Windows laptop drawing on its integrated GPU — Chrome on Windows gives WebGPU the whole browser's GPU and ignores the page's « high-performance » —: a card under the title's links as soon as the adapter is known (before the shaders' compile it would spare), « How › » to its screen: Windows' setting (Settings › System › Display › Graphics › Chrome › High performance), the browser's `#force-high-performance-gpu` flag (copied), a `.reg` writing Windows' setting for Chrome and Edge and its undo (made in the page), « Don't show again ». Settings › Graphics › Graphics card always shows the card in use and, on an integrated GPU, the same help (⚠). Without the title (a linked scene): a line on the loading screen while the shaders compile, then a toast once the game shows — as soon as the adapter is known, never waiting for the first image; the tracer's compile there takes minutes (louis-pc's Intel, 22 Dec 2026: 196 s) —, each start until put away. The next start on a dedicated GPU: « Dedicated graphics card on ✓ », once. TARS's state says it too | `src/gpu-choice.ts` (the verdict, kept in `kerr.gpuChoice`), `src/ui/gpu-tip.ts`, `title.ts` (gpuScreen), `settings/player.ts`, `intro/intro.ts` (gpuNote) |
| **Pause** | Escape (Start): a column on the left — resume, save, load, release, five drawers (Capture, World, Sky, Change mode, Settings), play together, the title —, the context on the right (the mission and its objectives, or the flight's figures; the time played, the last save, a tip). In a network room the game goes on. Opened by the game itself when it goes out of view alone (its tab put aside, its window minimised — `src/game/out-of-view.ts`, 13 Nov 2026): an *Out of view* line on the right, saying at the return how long it was ("Paused for 2 min 15 s out of view: nothing moved on") — the player resumes when ready | `src/ui/pause.ts`, `pausemenu.ts` |
| **Settings** | nine tabs (Game, Graphics, Display & HUD, Audio, Controls, Accessibility, Interface, Network, Offline), a row per setting, the focused one explained, risky ones back after 15 s unless kept, R resets the tab, ⌘K searches here and in the Lab; a graphics setting's GPU cost (measured on kerr-mini, `costs.ts`); the language changed in place — the menus and the Lab at once, the HUD at the next load; Offline built by hand: the storage, the automatic cache and its budget, the offline zones (their progress, pause, update, deletion asked twice) and adding one (a place — searched, the position now, or set down on a map, its circle at its radius over the zones kept —, a profile, a radius, estimated before downloading) — the pause's World › Keep this zone offline opens it on the position now | `src/ui/settings/` (menu.ts — which settings, from the schema —, values.ts, player.ts, offline.ts) |
| **Lab** | the drawer of every control (camera, scene, matter, sky, physics, rendering, game), its search, presets and history — from the settings' LAB ›, their search, ⇧M (en vol : quand le vol ne lie pas cette touche — sur QWERTY c'est le NAV), the pause's Settings › Lab | `src/ui/panel.ts`, `src/ui/schema.ts` |

## The keys

| | keyboard | controller |
|---|---|---|
| move | arrows (the focus in two dimensions) | D-pad, left stick |
| choose | Enter, a click | A |
| back (out of a drawer, a screen; out of the pause from its first column) | Escape | B |
| tab (a mode's screen, the settings, the hangar's craft) | Q / E (A / E on AZERTY: by their place), Page ↑ / ↓ | LB / RB |
| change a setting's value | ← → | D-pad ← → |
| reset the settings' tab | R | Y |
| search the settings (both screens) | ⌘K / Ctrl+K | — |

The prompts at the foot of each screen follow the device used last (`ui/menu/glyphs.ts`).

## The foundation (`src/ui/menu/`)

- **The router** (`router.ts`): a stack of screens in a host, each remembering its focused item; Escape and B on the
  game's Escape stack (a screen may keep it: a drawer, a confirmation); screens changed by a View Transition where
  the browser has them (the pause's and the settings' at once: `cut`).
- **The Escape key** (`ui/keys.ts`, since 8 Dec 2026 — PLAN-VERIFICATION-REELLE V5): its decision is a table the key executes
  (`ESCAPE_RULES`): an inner tool or a key rebinding cancelled first; nothing open → the keymap's Escape opens the pause; the
  OBC console and the cockpit screen keep their own Escape; a full search field is cleared first, an empty one left; else
  **the surface in front closes** — the highest layer, the latest among equals. A surface registered with its element
  (`onEscape(close, el)`) is at its real z in the page (computed): the windows of the WindowManager (40–47, the one clicked or
  just opened on top), the Lab (4, under every window), the photo bar (40), the telescope (60, over the modals); one without
  element is at the modals' layer (`--z-modal`, 50: the pause, the screens, the kit's modals), the wheel at `--z-popover` (Tab held; each craft
  has its own: the F-35's, `a320wheel.ts`, `heliwheel.ts`, `dronewheel.ts`, `spacewheel.ts`). A
  window is brought to the front when it opens. The real layers were measured by the e2e `ui-explore` (V5c). Before,
  Escape closed in opening order: a window behind the one clicked, a window opened under the pause before the pause. Proved
  by the explorer over the real `keys.ts` and WindowManager (`tests/verify/ui-escape.test.ts`, UI-ESC-1..5 and the declared
  machine `src/verify/machines/escape.ts`).
- **The layers and the top bar's families** (since 9 Dec 2026 — [PLAN-MENU-HAUT](PLAN-MENU-HAUT.md) MH1, Sam's M3 and M4;
  one authority, `src/ui/layers.ts`, read by the WindowManager, the CSS tokens and the UI graph's tiers): the windows (40–47)
  < the top bar and its handle (48) < the bar's menus (⋯, the time's menu: 49) < the modals (50). The bar follows the game
  state's family (`barFamily`, published as `body[data-bar-family]`, one CSS rule each in `style.css`): a **full screen**
  (title and mission selector, replay, airport view, studio) puts the bar out and shows its handle over it (59), TARS's
  alone there — a click opens TARS, the bar comes back with the game —; a **menu** (pause, settings) dims the bar and takes
  its clicks; a **work view** (telescope, photo) and play keep it active. Held by `tests/ui-layers.test.ts` and measured
  by the e2e `topbar-states` (test 3) and `topbar-map` (an entry of ⋯ under a window is an error).
- **What runs behind the game, and the interface hidden** (since 9 Dec 2026 — PLAN-MENU-HAUT MH2, Sam's M5 and M7):
  - Escape closes the offline render's box, and the render goes on. Its chip stays in the bar's status slot
    (`topBar.statusSlot`), showing « Render n % · ✕ ». A click on it opens the box again; ✕ stops the render and returns
    to the game.
  - A capture that has converged saves its PNG, then the game resumes by itself (`renderdialog.ts finishCapture`).
  - « Hide the interface » is a bar entry (`btn-hide`, in ⋯ until Image ▾, MH3). Its key is ⇧H, in the system layer,
    which flies nothing: H stays the RCS while a craft flies. TARS has the same action: `interface { ui: "hide" | "show" }`.
  - Proved by the e2e `topbar-capture` and by `topbar-states` (the interface hidden while flying).
- **The bar's skeleton and its named menus** (since 9 Dec 2026 — PLAN-MENU-HAUT MH3, Sam's M2 and M6):
  - The order never changes: TARS · the modes · the time · the camera · what runs on (the render's chip) | the mode's
    group | **World ▾ · Picture ▾** · Sound · Help · Settings | ⋯ · hide.
  - **World ▾** holds the place, the weather, the eclipses, the sky chart, the atlas, the scenes, the GIS (the viewer in
    the free camera, « GIS data » with a craft) and the sky's events.
  - **Picture ▾** holds capture, render, multiple exposure, the observatory, the tripod and « Hide the interface ».
  - An entry is declared in its menu with `TopBarAction.menu`. It is never on the bar, and the width never moves it.
  - An entry that cannot serve now (its `available()`) is not in its menu: the GIS viewer with a craft flying, the sky's
    events off the Earth. A menu with nothing to offer in a mode says « Nothing here in this mode »; its button stays.
  - ⋯ keeps the music, the details (I), the OBC console and the mode group's pieces when the window is too narrow.
  - The graph's slots `world` and `image` are held by `tests/topbar-measured.test.ts`: the entry must be measured in that
    menu by `topbar-map`.
- **The mode's group, one per craft** (since 9 Dec 2026 — PLAN-MENU-HAUT MH4, Sam's M1):
  - An aircraft's bar carries AP, A/THR, GEAR and NAV, its keys' actions, each lit while engaged.
  - A spacecraft's bar carries the HUD kind, SAS, hold, autopilot and the relativistic clocks.
  - A piece its craft does not show is neither on the bar nor in ⋯. The craft is chosen on all three.
  - Proved by the e2e `topbar-crafts`, and by `topbar-map` (the `crafts` of each chip).
- **On a phone, one row** (since 9 Dec 2026 — PLAN-MENU-HAUT MH5, Sam's M8):
  - A touch screen (`body.mobile`) never wraps the bar: what does not fit goes into ⋯. The mode's group yields first —
    its clocks, the path, the craft, the HUD density, the chips, the planner —, then what is fixed on a computer but
    not on a phone (`narrowPrio`): Sound (the phone's own buttons) and the keyboard's help.
  - Upright, the time keeps play only on the bar; the date and time — whose window has the warp too — goes into ⋯
    (`yieldOnPhone`). The live recording is not offered on a touch screen.
  - A group whose pieces all went into ⋯ leaves neither padding nor separator (`tb-vacant`); the bar refits as soon as
    a craft shows or hides one of its pieces.
  - Upright (390 px) the bar keeps TARS, the four modes, play, the camera, World ▾, Picture ▾, Settings, ⋯ and its
    hide button; on its side (844 px) Sound, Help and the time too.
  - Proved by `topbar-states` test 4: one row (height ≤ 50 px), inside the screen, every entry shown wholly inside the
    bar and reachable by a finger (`elementFromPoint` at its centre).
- **The focus** (`focus.ts`): the nearest item in the direction pressed, by the items' geometry.
- **The actions** (`actions.ts`): one meaning per key for the keyboard and the pad.
- **The pad** (`ui/padnav.ts`): its buttons sent as those keys while a menu is up — in full on the title, the
  pause and the settings.

## For the tests: `__bh.menu`, `__bh.entry`

- `__bh.menu.state()` → `{ title, pause, settings, entry }`: the title's screen (`"title"`, `"mode:ship"`,
  `"plane:field"`…), the pause's (`"pause"`, `"pause:save"`…), the settings' tab, the entry's veil up — null when
  closed. `__bh.menu.title(mode?)`, `pause()`, `settings(tab?)` open them.
- `__bh.entry.busy`; `__bh.entry.compile(ms)` holds the scene tracer's stage to show the loading screen;
  `__bh.entry.lastWait` → `{ earth: "none" | "ready" | "timeout", ms }` (CM3: what the last entry waited for, and how long).
- The e2e: `title`, `title-plane`, `title-ship`, `title-foot`, `title-more`, `pause`, `settings`, `entry`, `pad`,
  `intro` and the whole path in `menus-campaign` ([E2E-CATALOGUE.md](E2E-CATALOGUE.md)).

## Measures

The title and the intro cost nothing to the first image: A/B on kerr-mini at each phase (E1, E2, E3) and against
the code before the menus at the close (E11, `bun scripts/ab-commit.ts e664e0aa`: cold 1 341 ms against 1 355,
warm 865 against 933 — medians of 6 starts on kerr-mini). The title answers 170–180 ms after the page's start cold,
40 ms warm, long before the graphics.

## The pictures

Every picture of the menus is made by the game itself:

- `scripts/title-art.ts` + `scripts/build-title-art.py` — the hangar's turntables (E3); By drone's card and wide picture (DS14, Sam: « drone in front, the Eiffel Tower and the city skyline in the back, sunset, clouds »: `E2E_URL= bun scripts/title-art.ts final drone`, then `python3 scripts/build-title-art.py drone` — the raster's live image: the 5″ flown by a pad simulated in the page to 23 m in ALT HOLD over the Champ-de-Mars, 21 June 19:35 UTC, a cloudy sky, the GIS's Eiffel Tower; the camera turned until its measured bearing puts the tower 18° beside the drone).
- `scripts/showcase-shots.ts` + `scripts/build-showcase.py` (2026-10-29) — the showcase: some forty scenes (F-35s in
  formation over the Mont Blanc, Corsica, Provence, Gibraltar; the A320 above the clouds, at Paris, on a runway; the
  weathers and the hours of a day off Gibraltar's Rock; crepuscular rays, a rainbow, a storm; the fjords, the Himalaya,
  Iceland, Patagonia, the Grand Canyon; the Moon, Saturn, Gargantua), the interface hidden, frozen, converged in the photo
  mode, 1920 × 1080. They make By plane's and the free camera's cards, the free flight's pictures (`plane-*`, `field`,
  `wx-*`, `hour-*` in `assets/title/`) and the marketing set: [`docs/marketing/`](marketing/) — the best shots full size,
  posters with the emblem and a line (FR/EN), a contact sheet.

  `bun scripts/showcase-shots.ts [a|b|<names>]` (one half each machine: `bun scripts/remote.ts run --headless -- …`), then
  `python3 scripts/build-showcase.py`.
