# End-to-end tests and test campaigns — the guide

For anyone — a developer or an LLM agent — who writes e2e tests for this game or runs campaigns of them.
It is self-contained: read it, then [BH-API.md](BH-API.md) (the page's automation handle `__bh`), then
[E2E-CATALOGUE.md](E2E-CATALOGUE.md) (what each existing test covers and how long it takes). **A test that flies a craft
(aircraft or spacecraft), waits for compiles or tiles, or plays with time: read [E2E-VOLS.md](E2E-VOLS.md) first** — the
recipes, the time controls, the waits, and the frequent failures found in 4 034 runs of the project's history (flight
tests fail three times as often as rendering ones). The flight models: [VOL-AVIONS.md](VOL-AVIONS.md),
[VOL-VAISSEAUX.md](VOL-VAISSEAUX.md).

The game is a WebGPU app. Its e2e tests drive it in a **real Chrome over the DevTools protocol** (no
Playwright, no dependency): a production server of the tree, real key/mouse/touch events, and page code
evaluated through `__bh`. They run on **two Macs**: this one (**in a visible window** since 4 Nov 2026 — Sam watches them)
and **kerr-mini** (full screen).

---

## 1. In five commands

```bash
bun run e2e smoke                       # one e2e file, here, in a window (name, path or part of a name)
bun run e2e --remote landing gear       # two files on kerr-mini, full screen there; log streamed back
bun run e2e --remote --detach golden    # queued on the mini, back at once with a job id (its own copy of the tree, made as it is sent)
                                        # not a probe tests/e2e/zz-*: git ignores them, they are never sent (refused at once) — played here
bun scripts/remote.ts logs <id> -f      # follow it; exits with the job's code; results in remote-results/<id>/
bun scripts/lab-monitor.ts              # what runs on both Macs: the lock, its queue, each e2e's test, jobs, campaigns, heat
bun run dashboard                       # the e2e dashboard, http://localhost:4700 — all of the above in a page (§8);
                                        #   its Monitor (#monitor, #monitor/wall): the lab live, heat and all
```

`bun run e2e` with no name runs **all** e2e files: 394 tracked on 6 Nov 2026; the 140 with a measured median on the
mini (`tests/e2e/durations.json`) already add up to ~3 h 10 there, the rest unmeasured — never run them all unless asked. `bun run e2e --list`
lists them. Flags after the names go to `bun test` (`bun run e2e smoke -t "radial wheel"`).

Plain `bun test` runs the unit tests only: every e2e file is `describe.skipIf(!E2E)`, and `bun run e2e`
sets `E2E=1`.

---

## 2. The lab: two Macs, one Chrome each

| | this Mac (the main one) | kerr-mini (Mac mini M1, 8 GPU cores) |
|---|---|---|
| reached as | here | ssh alias `kerr-mini` (`bun scripts/remote.ts doctor` checks it) |
| Chrome shows | **a visible window** (`window`, Sam's choice of 4 Nov 2026: he watches the e2e live), the test's own viewport; it was headless before | **full screen (kiosk)**, the page at the screen's size 1:1 — whoever sits at it sees a test is running |
| set by | `~/.kerr-lab/config.json` `{"chrome": "window"}` (`"headless"` is the code's default when there is no config) | `~/.kerr-lab/config.json` `{"chrome": "kiosk"}` |
| use it for | quick checks, debugging a test, perf figures meant for this machine | suites, long flights, queues of jobs — while this Mac keeps working |

A third machine, **louis-pc** (a Windows laptop, RTX 4060 Laptop), left the lab on 25 December 2026: `--host louis-pc` is refused.
What a Windows machine would need: [REMOTE-TESTS.md](REMOTE-TESTS.md#un-pc-windows-louis-pc-retiré-le-25-décembre-2026).

**One test Chrome at a time per Mac.** Every Chrome the repository starts (e2e tests, flight lab, benches,
galleries, the WGSL check) first takes that Mac's lock, `~/.kerr-lab/chrome.lock`
([scripts/lib/chrome-lock.ts](../scripts/lib/chrome-lock.ts)). Others wait their turn in arrival order
(`file-labo: waiting — this Mac is held by pid …` every 30 s). Two renderers on one GPU slow each other down
and skew every measurement. A lock whose process died is cleared. A test Chrome left orphaned (its parent
killed) is ended the next time anyone takes the lock or lets it go (`lab-monitor --sweep` ends it now) — by its profile
(`kerr-*`, `.kerr-lab`, `black-hole-gpu*`): another project's detached Chrome is left alone (25 Dec 2026: an e2e had ended one in use). On the mini,
the remote runner also queues GPU jobs one at a time (`remote.ts status`: `queued` / `running`).

**Each Chrome a test opens is closed at its file's end, whatever happens** (2 Nov 2026: three were left headless on this
Mac's GPU for a quarter of an hour, the machine under heavy thermal pressure, its measures off):
- `bun test` (1.3.14) never runs `process.on("exit")` handlers: `cdp.ts` also registers an `afterAll` that ends the Chromes
  its file opened — a failed `expect`, a timeout included. Still close your own in a `finally`.
- A Chrome hung on the GPU ignores SIGTERM: `endChrome` waits 1.5 s, then SIGKILL.
- Under `bun test`, run from the repository's root on a file under `tests/`, `Bun.spawnSync` gives its children's output back
  empty (their exit code still right): `procs.ts processes()` reads `ps` through a file — the sweeps were blind before.

**Another program's GPU test takes the same queue** (Sam, 31 Dec 2026): Kerr in Rust, a native window, a render off screen —
whatever draws on a lab Mac and is not an e2e of this repository goes through [scripts/lab-run.ts](../scripts/lab-run.ts):

```sh
bun scripts/lab-run.ts --label "kerr-rust: référence" --max 10 -- sh outils/reference.sh ./kerr mes      # this Mac
bun scripts/lab-run.ts --host kerr-mini --label "kerr-rust: référence" --max 10 -- \
  'D=$PWD; cd ~/kerr-rust && sh reference.sh ./kerr "$D/mes"'                                             # the mini
```

- It waits its turn (arrival order), holds `chrome.lock` under its label, passes the output and exit code through, and lets go however
  it ends. After `--max` minutes (30) all it started is ended: exit 124.
- On the mini it is a job of the remote runner: the GPU queue, then the same lock. `remote.ts status | logs <id> -f | cancel <id>` read it, and
  `remote.ts fetch <id>` brings back what it wrote in the folder it started in (`$PWD`).
- `lab-monitor` and the dashboard show its label as the holder; each run leaves its line in the journal of verdicts.
- **Another repository calls the installed copy**, `~/.kerr-lab/bin/file-labo` (same options), and reads its page, [FILE-LABO.md](FILE-LABO.md),
  installed beside it: nothing of this repository is needed there. Remade after a change here, the queue empty (else 75):
  `bun scripts/lab-run.ts --install`, and `--install --host kerr-mini` for the other Mac (the one before kept as `lab-run.previous.js`;
  `file-labo --version` says its commit). A machine reserved refuses what another Mac sends, not what is started on it.
- **In front of someone who plays or watches: `--now "<who>"`.** It starts at once, nobody else starts until it ends (`--max` 240 by default), and a
  measure under way is marked spoiled: it ends with 78 and is not counted as its own failure.
- **Heavy work of the processor: `--after-measure -- <command>`** waits for the end of a measure only, and holds nothing (0.04 s otherwise).
- One `lab-run` around a whole script, not one per picture. What is started inside goes through without waiting — another `lab-run`, and since
  1 Jan 2027 this repository's own tools (`check-wgsl.ts`, `title-stills.ts`, any e2e) —, as long as that `lab-run` lives, holds the lock and is
  one of its parents (`chrome-lock.ts inside`): its name in the environment is not enough. Run them one after the other: nothing keeps
  two Chromes of one packet apart. **A tree older than this fix** waits there for the lock its own packet holds: `lab-run` sees it
  and ends the packet in seconds, exit 76 (1 Jan 2027: 41 min of the Mac in four packets, each until its `--max`). Merge main there, or put
  `export KERR_CHROME_LOCK=0` at the head of the packet's script.
- The lock keeps other windows away, not compilers. A **measure** of speed adds `--calm`: its turn come, it waits for the load to go under 4
  (5 min at most), else it does not run (exit 75). While it holds the Mac, this repository's heavy tools — `check:tests`, the pre-push, the
  explorers, the mutation bench — wait for its end by themselves ([calm.ts](../scripts/lib/calm.ts); `KERR_NOT_CALM=1` starts all the same and
  says the measure is spoiled). `tsc`, a build and the other repositories do not know it: announce the measure to whoever coordinates.

**The rules of the queue since 1 January 2027** ([PLAN-ORCHESTRATEUR-E2E](PLAN-ORCHESTRATEUR-E2E.md), OR0):

- **A test's time limit starts once the Mac is its.** The turn is taken before any test begins, by bun's own preload
  ([live-preload.ts](../tests/e2e/lib/live-preload.ts)): `bun run e2e`, a bare `E2E=1 bun test …`, a job on the mini. Before, the wait was inside
  the first test: 7 min of queue, nothing drawn, a red. The process keeps its turn to its end; `bun run e2e` of more than five files plays
  them one process each, the turn given back between two: a measure waiting in the queue may pass in the middle. A limit put around the whole command (`timeout 420 bun run e2e …`) still counts the wait.
- **The same red is not played twice.** Nothing changed in the tree, the command or its variables since it failed on this machine: refused
  before the queue, exit 77, with the reason of the first red. Change what failed, or say what the try is for: `--again "<why>"`. What may pass
  by itself (Chrome did not start, the network, a run stopped) has one more try; a `lab-run`'s command, two tries — it may read what git ignores.
- **A verdict says what was played**: `tree`, the content of the files, those not committed too (Markdown left out); `ask`, what was asked. A
  changed copy sent to kerr-mini is now written `dirty`.
- **A machine Sam reserves is closed**: `~/.kerr-lab/politique.json`, `{"reserved": {"kerr-mini": {"for": "…", "said": "…"}}}` — `remote.ts run`
  and `lab-run --host` refuse it. Only Sam lifts it. `lab-run --install` writes the file where there is none, kerr-mini reserved.

So you **never** start two browser runs on the same Mac expecting them to run side by side. Use both
Macs: one batch here, one there.

How it shows, and how to override it:

- **Full screen (kiosk, the mini): the page is the screen's own size at 1:1** (1920×1080 there), whatever
  size the test asked — the user's choice: a test on the mini fills its screen. In a window (here) or
  headless: the size the test asked (1440×900 by default; some ask 1280×800, 640×400…). A test that resizes
  the page itself mid-run (`s5`, `hub-card`: narrow windows on purpose) still does. So a test must not
  depend on its boot size unless it sets it itself with `Emulation.setDeviceMetricsOverride`.
- In kiosk the game's frame-rate meter is on (`__bh.settings.showFps = true` after each load, by
  `App.load`), so whoever watches the mini sees how each test runs. A test about that meter sets it itself.
- `E2E_HEADED=1` forces full screen (kiosk), `E2E_HEADED=0` headless (`remote.ts run --headless` sets 0). A window is
  to watch a test, not to measure one: its frames follow the display (120 Hz here, 50 Hz on the mini's screen).
- `E2E_HOLD=<s>` keeps each Chrome open `<s>` seconds after its test, to see where it ended
- On a Chrome one sees (the mini's full screen, a window — never headless) a banner in the page's lower left says
  what is being tried: the file, the test (its place, its title — the `-t` filter applied) and what the file proves
  (its header comment), read from the test file itself (`tests/e2e/lib/banner.ts`). See-through to the pointer,
  hidden for every screenshot; `E2E_BANNER=0` leaves it out. So every e2e file's header comment says what it proves.
  Two lines of the header are shown apart: `// Duration: ~12 min on kerr-mini …` (beside the time gone since the test
  began: `⏱ 3:12 / ~12 min`) and `// Done when: …` (what ends it — its last step); each runs on to the next tagged line
  or the header's end. Without them: the file's measured median (`tests/e2e/durations.json`, made by
  `bun scripts/e2e-durations.ts [roots…]` from the `--each` summaries under remote-results, kerr-mini's and this Mac's
  apart — run it again after a campaign) and its last test's end. A test that boots its page inside itself (most)
  shows as that test, not as the file's setup.
- **The banner is mandatory, with the scenario under way** (Sam, 16 Nov 2026: he watches the e2e go by and must be able
  to name exactly which e2e and which scenario showed a visual defect). Required of every e2e and of the harness:
  1. **Shown on every run one sees**, whatever launched it: `bun run e2e`, `E2E=1 bun test` (the remote jobs, the
     A/B — the live preload), `ab-e2e`. *Done 16 Nov (~10:35 UTC): the live preload's path (`telemetry.ts` `attach`/`begin`
     with `light`) puts it up too — checked on this Mac (a window) and on kerr-mini (full screen).*
  2. **A header that says it all**: what the file proves and what it does, `// Duration: ~…` and `// Done when: …` at
     line start. *The guard: `tests/e2e-banner-guard.test.ts` (judge `lib/header-check.ts`) — a file not in its `WAITING` list
     must have them (and say its scenarios, below); the 338 files written before the rule wait there with what they lack, a
     file touched is brought to the rule and taken off (the test says when), the list only shrinks.*
  3. **The scenario under way, live**: a test that flies or shows several cases (an airfield, an end, a craft, a
     weather, a phase) says each one as it starts — `await app.scenario(label)` (`lib/app.ts`) puts it on the banner (a
     « Scénario » line), in the live record (`scenario`, shown by the Monitor), in the console (`  ▶ <reference>`) and in the
     report (`events.jsonl`, kind `scenario`). A test title built from a template (`${P.field}`) shows the scenario in its
     place (`…` until one is said). The guard asks for it when a file runs through cases (a template title, a loop that
     places, lines up, engages an approach, changes the craft, the date or the weather).
  4. **A reference Sam can quote**: the banner's first line reads `<file> #<test k>/<n> · <scenario>` (and the
     machine), the same words as the run's log, its report and its captures' names — so « approach-sample #3 · SLCB 05
     F-35 · final » finds the run. *Done: `bannerRef` (`lib/banner.ts`), the `-t` filter read from the process's command
     line (bun test leaves it out of `process.argv`), so `#k/n` counts the tests run.*
  5. Captures stay without the banner (hidden for every shot), but each capture's file name and its caption in T3 carry
     the file, the test and the scenario — `app.shot` prints `  [shot] <reference> → <path>`. `E2E_BANNER_SHOTS=1` keeps the
     banner in the captures (to show what it says).
  6. **Less text, more progress** (Sam, 17 Nov 2026: « moins de blabla dans la bannière mais plus d'infos sur le déroulement
     du test » — he watched `j8-a` sit 25 min on a frozen aircraft with nothing on the banner but its header, and took it
     for stuck). The banner is a progress display, not the file's description:
     - **What it proves: one line** (the header's first sentence, ~120 characters), not the 4-line excerpt of the header
       comment. The full header stays in the file and the catalogue.
     - **The step under way, numbered**: `Étape 3/7 · cellules forêt` — the test's phases in order (boot, data, zone,
       compile, rest, each leg or case, the checks), the whole list known from the start so `n` is right.
     - **Its own progress whenever it waits or loops**: a count against its total (`zone 49 920 / 60 738 · 1 811 Mo`,
       `cellules 412 / 869`, `repos 420 / 600 s`, `tronçon 2/5`, `cas 4/12`), refreshed at least every 10 s. No wait over
       10 s without it: a frozen aircraft with a counter that moves is visibly not stuck.
     - **The steps done, one short line each, with their result**: `✓ zone 15,1 min · ✓ cellules 869 en 303 s · ✗ …` (the
       last 3–4; a failure stays shown).
     - **The live values the test judges**, when it measures them (GPU p50 so far, quick-scene images, requests in flight,
       the gap max) — the numbers its asserts will read, not a decoration.
     - **Time**: gone / estimated total, and the step's remaining time when it is known (a rest, a zone at its rate).
     - The same steps and counters go to the live record (`events`, `estimateS`, read by the Monitor) and to the console,
       so the Monitor and the log tell the same progress as the banner.
     *Built (17 Nov 2026, render session; `lib/app.ts`, `lib/telemetry.ts`, `lib/banner.ts`, `lib/live.ts`):*
     - `app.steps([...])` declares the steps in order; `await app.step(name)` starts one — « Étape k/n · name » on the banner,
       in the live record (`scenario`) and its `events`, the console and the report, like `app.scenario`;
     - `await app.progress(text, values?)` — the step's count against its total and, optionally, the live values judged:
       the banner and the live record only (no event: call it every few seconds);
     - `await app.stepDone(text, ok = true)` — an ended step with its result: the banner's last four (✗ in red), a live event;
     - `app.estimate(seconds)` — the run's whole time as the test reckons it (its tracks, its rests): the banner's
       « ⏱ gone / ~N min estimated » and the live record's `estimateS`. Without it: the measured median
       (`durations.json`), else the header's `// Duration:` figure (the monitor showed no estimate for an untimed file).
     - **the harness's own count** (the approaches session's idea): `waitFor` and `waitProgress`, past 10 s without a word
       from the test (no `step`/`progress`/`scenario` in the last 10 s), put up « ⏳ <what is awaited> · 23 / 90 s » (waitFor)
       or the readiness probe's state (waitProgress) and take it off at their end — every e2e keeps « no wait over 10 s
       without a count », the ones not yet brought to the steps too;
     - **clocks kept by the page**: the step's time and, under a count said over 15 s ago, « compteur dit il y a N s » — a
       long page call that holds the banner's updates leaves them running, and a count that no longer moves shows as such.
     The banner's « what it proves » is now one line (the header's first sentence). Applied: `j8-a` (the zone's chains, its
     mesh and forest cells counted in their caches, the rest, the loading, each leg), `approach-sample` (approaches session).
     The header's `// Duration:` and `// Done when:` lines stay required.*
  (`remote.ts run --hold 20` / `bun run e2e --remote --hold 20 …`).
- Measurement scripts (`bench.ts`, `trace-ab.ts`, `gallery.ts`, `quality.ts`, `check-wgsl.ts`) are always
  headless: a window's frame rate follows the display. They still take the lock.
- `KERR_CHROME_LOCK=0` skips the lock — only on a machine with nothing else rendering (a CI runner), or inside a `lab-run` of a tree from before 1 Jan 2027.

Checking the lab before a campaign:

```bash
bun scripts/remote.ts doctor     # mini: reached, internet, screen session, Chrome, bun version, Chrome mode, test Chromes, sleep, queue
bun scripts/lab-monitor.ts       # both Macs: lock holder + waiters, live Chrome processes (⚠ if > 1), each e2e's file/test/craft,
                                 # jobs, flight-lab campaigns, the heat and its last 15 min (--watch 5: refreshed)
```

---

## 3. Running

### Here

```bash
bun run e2e <names…> [bun test flags]
bun run e2e --each <names…>        # one bun test per file: a pass/fail/skip/seconds table at the end, and
                                   # remote-results/e2e-summary-<time>.json (E2E_SUMMARY=<file> to choose)
E2E=1 bun test tests/e2e/smoke.e2e.test.ts --timeout 600000   # the same as the first, by hand
```

The run is in the foreground. For anything over a minute, an agent should start it in the background
and wait to be notified, rather than block on it. **Keep the whole output in a file and grep it**
(`bun run e2e x > remote-results/x.log 2>&1`, then `grep -nE "\(fail\)|^ *[0-9]+ (pass|fail)|error:"`): never pipe it into
`tail` — 677 runs of the history ended with no verdict that way. Prefer `bun run e2e` to a bare `E2E=1 bun test`: only
the former records telemetry and reports (§4, *Every test is recorded*) and the run's verdict.

**The journal of verdicts** (28 Dec 2026): each run leaves one line per file for good in `~/.kerr-lab/e2e-verdicts.jsonl` — commit, machine, wall
time, the first failure and its reason.

```bash
bun scripts/e2e-verdicts.ts                   # the last 30 days: the red ones, the unstable ones, the hours by file
bun scripts/e2e-verdicts.ts --fetch landing   # one file's history, kerr-mini's journal brought first
bun scripts/e2e-verdicts.ts --triage docs/progress/verification/tri-e2e.md   # every file by what is known of it
```

A measure or a film (`tests/e2e/probes/`, `scripts/media/`) says its time in its header (`// Duration: ~4 min`, or a budget: `at most 10 min`);
`tests/e2e-honesty.test.ts` holds it, and a run past twice that time says so.

### On kerr-mini

```bash
bun run e2e --remote <names…>                 # = bun scripts/remote.ts run -- E2E=1 bun scripts/e2e.ts <files> (its verdict kept there)
bun run e2e --remote --detach <names…>        # queued; returns the job id
bun run e2e --remote --headless <names…>      # no window there (only if the user asks: full screen is the lab's choice)
bun run e2e --remote --name nightly           # every e2e there, its job named
bun scripts/remote.ts run [--cpu] -- <any command>   # any command in a copy of this tree there (see REMOTE-TESTS.md)
```

`remote.ts` sends **this tree as it is**: uncommitted and untracked files are included, ignored ones left
out. It runs the command in a fresh copy on the mini, streams the log, and brings back what the job wrote
to `remote-results/<id>/` (`log`, `meta.json`, `artifacts/<path in the tree>`). The command ends with the
job's exit code. `--cpu` runs a job without a browser (`bun test`, `bun run check`) beside the GPU queue.

Job control: `status`, `logs <id> [-f]`, `fetch <id>`, `cancel <id>`, `clean --keep 10`. Full reference
in [REMOTE-TESTS.md](REMOTE-TESTS.md) (French).

**A test's own variables go inline.** `bun run e2e --remote` sends only `E2E=1` with the command: a variable set
here (`DEMOS=landing bun run e2e --remote school-demos`) does not reach the mini. `remote.ts run` runs its command by
zsh in the copy, as typed, so put them in it:

```bash
bun scripts/remote.ts run -- E2E=1 DEMOS=landing,circuit bun test tests/e2e/school-demos.e2e.test.ts --timeout 600000
```

**Seeing the mini's screen mid-run.** `ssh kerr-mini screencapture …` cannot reach the display (the ssh session is
not the logged-in user's graphical one). Grab the test Chrome's own page instead, over its DevTools port (each test
Chrome listens on `--remote-debugging-port=<9600–9899>`, tests/e2e/lib/cdp.ts):

```bash
ssh kerr-mini 'pgrep -fl remote-debugging-port'               # the test Chrome and its port
ssh -fN -L <port>:127.0.0.1:<port> kerr-mini                  # that port tunnelled here (the same number)
bun -e 'const p = (await (await fetch("http://127.0.0.1:<port>/json")).json()).find((x) => x.type === "page");
  const ws = new WebSocket(p.webSocketDebuggerUrl);
  ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: "Page.captureScreenshot", params: { format: "jpeg", quality: 80 } }));
  ws.onmessage = async (e) => { const m = JSON.parse(e.data); if (m.id === 1) { await Bun.write("remote-results/mini-now.jpg", Buffer.from(m.result.data, "base64")); process.exit(0); } };'
```

It is a second DevTools client beside the test's: it reads the page, it does not disturb it.

**No automatic night tests on the Macs (Sam, 30 Dec 2026): the bench is started by hand.** Both Macs are worked on, by night
too; the sessions may use them at any hour, in an agreed slot. The mini's LaunchAgent `org.samlepirate.kerr-nightly` is off until further notice: do not load it again. On the mini,
in a slot agreed with the other sessions: `cd ~/kerr-nightly/black-hole-gpu && bun scripts/nightly-bench.ts run --pull` (J0, the
contracts, the profiles), 25 to 31 min once the GPU is free (the nights of 22 to 29 Dec); `topbar-map` alone takes 15 to 20 of
them, the five other contracts about 5, J0 2 to 4, the profiles under 3. The two paragraphs below say what a run does; where they
say « each night », read « each run ».

**The contracts each night (9 Dec 2026).** The mini's nightly bench (`scripts/nightly-bench.ts`, its LaunchAgent at 03:30 in
its own clone of main) runs, after J0's flight and under the same GPU lock, the page's `contract` e2e one after the other,
headless: `ui-walk`, `ui-explore`, `settings-parity`, `topbar-map`, `topbar-states`, `ui-graph-census`. Each night's verdict
(tests passed and failed, the first failure, its time, main's commit) goes to `~/.kerr-lab/nightly/contracts.jsonl` there, its
report and log to `~/.kerr-lab/nightly/contracts/`. `bun scripts/nightly-bench.ts fetch` brings them back here: the verdicts
into `docs/progress/verification/nightly-contracts.jsonl` (committed), the reports into `remote-results/nightly-mini/`; the
dashboard does it at its start and each hour, and its Proofs view shows each contract's last night. Alone, as a night runs
them: `ssh kerr-mini 'cd ~/kerr-nightly/black-hole-gpu && bun scripts/nightly-bench.ts contracts --only ui-walk'`. The
condensed maps (`topbar-map.json` by `scripts/topbar-map.ts`, `topbar-states.json`) stay a session's to write: a night
reports, it does not rewrite what the unit tests hold the graph to.

**The profiles each night (15 Dec 2026, PLAN-REGLAGES-MACHINES RM13).** After the contracts, the same night plays
`profile-floor` on four environments (orbit, high flight, Paris by night, Gargantua; 15 s each), the game as the player has it
(Game, automatic, the machine's profile). Each environment is judged against its own last seven nights
(`scripts/nightly-bench.ts judgeProfiles`): the floor lost where it held, or 15 % of its rate lost — an alert in
`~/.kerr-lab/nightly/alerts.md`. `fetch` brings the rows into `docs/progress/reglages-machines/nightly-profiles.jsonl`. Alone:
`bun scripts/nightly-bench.ts profiles`; its positive witness: `profiles --inject pixelRatio=2` (settings set by hand over the
profile, the rows marked, never a baseline) — on 15 Dec it raised two alerts, the reference night none.

### Which Mac

- A single quick file (< 1 min), or a test being written or debugged: **here** (Sam watches it in its window).
- A suite, several files, long flights (landing, golden, rates, assist-*), anything the user wants to
  watch: **the mini**.
- A campaign: **both**. Split the files by duration ([E2E-CATALOGUE.md](E2E-CATALOGUE.md)), one half here
  and one half on the mini (`--detach`), then collect both.
- Perf figures compare only within one machine (an A/B on the same Mac). Never mix the two Macs' numbers.

---

## 4. Writing a test

### The template

```ts
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { App, E2E, stopServer } from "./lib/app";

// What this file proves, in one or two lines (the catalogue is built from these headers).

describe.skipIf(!E2E)("the thing: in its scene", () => {
  let app: App;
  beforeAll(async () => {
    app = await App.boot({ hash: "scene=game:artemis" }); // a scene by its URL hash
    await app.waitFor("__bh.camera.piloting", 30_000);    // the scene's own readiness
  }, 300_000);
  afterAll(() => {
    app?.close();   // ends Chrome, lets the lock go
    stopServer();   // ends the production server this file started
  });

  test("a player's action does what it should", async () => {
    await app.press("Digit1");                                   // a real key, by physical code
    await app.waitFor(`__bh.camera.pilot.hold === "prograde"`, 5000);
    expect(await app.js<string>("__bh.game.status().label")).toBe("IN ORBIT");
    expect(app.cdp.errors).toEqual([]);                          // no page exception, no console error
  });
});
```

File name: `tests/e2e/<topic>.e2e.test.ts`. A file boots one page in `beforeAll` and its tests share it,
so order matters within a file. Keep a file under ~2 min. Split a longer one.

### `App` — tests/e2e/lib/app.ts

| member | what it does |
|---|---|
| `App.boot(o)` | starts (once per process) a **production** server of the tree on a free port, launches Chrome (after the lock), loads the page, waits for the first frame and the splash to lift. Options: `hash` (`"scene=game:artemis"`, `"scene=Moon: an afternoon on the plains"`, `"bench"`), `width`/`height` (1440×900), `dpr`, `lang` (`"en"` default, `"fr"`), `tiles` (false: S3 terrain and GIBS imagery blocked, so runs are reproducible), `sw` (register the Service Worker — its boot keeps the network), `earthData` (`"on"`, `"off"`, `"offline"`, `"refresh"`: this boot's Earth data, whatever `E2E_EARTH_DATA` says — below), `earthRefuse` (URL parts answered 404 by the Earth cache's Fetch on the page, its workers and the Service Worker, from before the first navigation, with the network kept too — `app.earth.counts.refused` says how many: a host « with nothing published there », U0's lever), `initScript` (page code run before the app's), `startupFailure` (expect the error screen), `args` (extra Chrome flags, e.g. a fake microphone) |
| `app.load(hash)` | navigates again (a fresh page, same Chrome) and waits as boot does; `app.lastLoadMs` |
| `app.js<T>(expr)` | evaluates `expr` in the page (wrapped in an async function: `await` works, Promises are awaited), returns its JSON value; a page exception rejects with its message |
| `app.waitFor(expr, ms = 10000)` | polls `expr` every 100 ms until truthy (returns it) or throws with the last value / error |
| `app.waitOptional(expr, ms = 10000)` | the same, for a wait that may not be met (a picture taken all the same): at its end it **says** what was not met and the last value, and returns null — never `waitFor(…).catch(() => {})`, which let a missing condition go by unseen (audit QA-08; `tests/e2e-honesty.test.ts` refuses it) |
| `app.press(code, key?, {shift})` | a key down + up by physical code (`KeyW`, `Digit1`, `Space`, `F2`, `Escape`, `Tab`, `Enter`, `Backspace`, `ArrowUp`, `Slash`, …) |
| `app.hold(code, ms, during?)` | a key held `ms`, `during()` run while down (push-to-talk) |
| `app.type(text)` | text into the focused field (input-method style: no flight keys fire) |
| `app.hit(sel)` | the element's centre, **proven to receive the pointer** (else throws with the elements in the way) |
| `app.click(sel)` | a real mouse click at that proven point. A top bar action or piece that does not fit the window is in the ⋯ menu: the click opens ⋯ and clicks its item there |
| `app.mouse(type, x, y, o)` | raw `move` / `down` / `up` / `wheel` at CSS px (`button`, `deltaY`, `shift`) |
| `app.touch(steps, stepMs)` | fingers: each step lists every finger's point; the first puts them down, the last lifts them |
| `app.shot(file)` | a PNG of the page (write under `remote-results/` so remote runs bring it back) |
| `app.snap(file)` | the page as it is now, no wait for the shaders nor the kernels beside them (shot() waits for every one): for a test about something else than the image — a toast, a panel, a mode — where a kernel pending minutes would stall it past its timeout (13 Nov 2026) |
| `app.cdp.send(method, params, timeoutS?)` | any DevTools call (`Emulation.*`, `Network.*`, `Input.*` …) |
| `app.cdp.errors` | the page's exceptions and console errors so far (assert it is `[]`, or filter what is expected) |
| `app.earth` | the Earth data on disk for this boot (`lib/earth-cache.ts`; null when the network is kept): `mode`, `dir`, `counts` (`hits`, `misses`, bytes, `failed`, `missing`, `bySource`, `log` of `{src, url, hit}`), `attribute()` (each request's source — `page`, a worker by its own session's request id, `service-worker` —, the sessions it was paused on), `attached()` — said at the close, in `summary.json` (`earthData`) and on the banner |
| `aboard(scene)`, `WITH_RANGER` (`lib/aboard.ts`) | a scene to look at has no craft (31 Dec 2026): the same place with the Ranger, for a test that flies there or measures it as before. A test that only needs the game's world with a craft boots on `game:world` — the former « Earth: the Blue Marble » |
| `app.offline(on)`, `app.throttle(mbps, ms)` | the network cut or slowed (`lib/cdp.ts`); the Earth data's disk let go meanwhile, so the test measures the network |
| `app.close()` | Chrome ended, its profile removed, the lock released |

**A second player without a second Chrome** (Sam, 28 Dec 2026: one Chrome at a time on this Mac): `tests/e2e/lib/peer.ts` `simPeer({ app, name,
code?, vessel, at, place })` joins the page's room with the game's real controller and its real network session, flown in Bun in real time —
what it tells the room is what a page would tell (`net-launch`, `net-shuttle`). `peer.set((run) => …)` gives it orders, `peer.until(…)` waits on its
own state, `peer.errors` must stay empty. It has no picture, no relief (the pads' and the carriers' platforms alone); it loads the geoid
itself — without it, the first run had the launch pads 29 m up in the air. Two pages are kept for what only a second picture proves.

Other helpers: `tests/e2e/lib/witness.ts` (`pageWitness(app)`: every 30 s on its own clock, the page asked for its JS heap with 10 s to answer — the delay and the heap logged, or « NO ANSWER »: a hung page dated; returns its stop), `tests/e2e/lib/cdp.ts` (`launch()`: a bare Chrome, no app), `tests/e2e/lib/flights.ts`
(the reference flights replayed by `golden.e2e.test.ts`), `tests/e2e/lib/contrast.ts` (text contrast),
`tests/e2e/lib/bh-api.ts` (the `__bh` walker). `tests/helpers/flight.ts` flies the controller **without a
page** — a unit test, faster, for autopilot logic.

### Environment variables

| variable | effect |
|---|---|
| `E2E=1` | e2e files run (else skipped); set by `bun run e2e` |
| `E2E_URL=http://localhost:3000/` | use a server already running instead of starting one (e.g. the dev server — but its bundles can be stale, see §7) |
| `E2E_HEADED=1` / `0` / `window` | full screen / headless / visible window, whatever the Mac's config says |
| `E2E_HOLD=<s>` | Chrome kept open `<s>` s at close |
| `E2E_DEVICE=ipad` | the page is a tab of the real iPad's Safari (on kerr-mini, with `E2E_URL` in HTTPS), driven over Web Inspector's DevTools bridge — `lib/ipad-cdp.ts`, [IPAD-TESTS](IPAD-TESTS.md) « Nos e2e sur l'iPad »; `smoke` 17/17 there on 9 Dec 2026. No `Emulation`, no `offline`/`throttle`, no `Fetch` (`E2E_EARTH_DATA` off). `E2E_IPAD_KILL_LEFTOVER=1`: the heavy pages earlier runs left (≥ 256 MiB, `E2E_IPAD_KILL_LEFTOVER_MIB`) stopped first (Sam's leave, never by default). Web Inspector's `Network` domain is off on the iPad unless `E2E_IPAD_NETWORK=1` (9 Dec 2026: enabled, WebKit keeps the responses' contents for the inspector in the page — the Earth's tiles —; the A320's KLAX landing lost the GPU process with it on); the `Network.*` calls are then no-ops. `E2E_IPAD_CLEAN=1`: every app stopped first, Safari with them (Sam's leave, 9 Dec 2026); `E2E_IPAD_MIN_AVAIL_MIB=<m>`: then waited for until the device's available memory is back to m MiB (5 min at most) — the start's memory is said either way (`ipad: start: … MiB available`). **A lost GPU process fails the test at once** (the syslog's « killing process … WebKit.GPU » or Safari's « gpuProcessExited: reason=Crash »: `ipad: LOST …`, every call under way and to come refused with that cause) — it waited minutes before on a reloaded page. Live: `bun scripts/remote.ts logs <id> -f` |
| `E2E_BANNER=0` | no banner (the file, the test, what it proves) on a Chrome one sees |
| `E2E_CDP_TIMEOUT=<s>` | a DevTools call fails after this (300 s): nothing waits forever |
| `E2E_HITCH=1` (`E2E_HITCH_DIR=<dir>`) | the hitch probe in every page booted (`lib/hitch-probe.ts`, PLAN-J7 J7-0): each gap between two frames over 50 ms and its cause — a compile, the main thread, a collection, tiles, the log, the view, the GPU device, the GPU — appended as it comes to `remote-results/hitches/<test>.jsonl`, the frames counted every 600 (`kind: "sum"`). Its witnesses: `hitch-probe.e2e.test.ts` |
| `E2E_EARTH_DATA=on` / `off` / `offline` / `refresh` | the Earth data on disk (PLAN-J8 J8-T, below): `on` the disk, else the network once and kept; `off` the network as before; `offline` a tile missing from the disk fails its request and the test at its close, with its URL; `refresh` fetched again and kept anew. A provider's **429** fails the test at its close, and nothing more is asked of that host after the first (2 Jan 2027); its 403 and 503 are only said. **Default `on`** since 16 Nov 2026 (`EARTH_DATA_DEFAULT` in `lib/earth-cache.ts`; its witness `earth-cache-witness.e2e.test.ts`). `offline` serves only what an earlier run asked: one cold pass at Toulon left 232 tiles a faster boot asks beyond it (the globe's coarse levels, IGN WMS heights — no BD TOPO tile) |
| `E2E_EARTH_DATA_FORCE=1` | the disk even for a file whose header keeps the network (`// Earth data: network`) — for an A/B of the cache itself (J8-T T4), never in a campaign |
| `E2E_WMS_SPACING=keep` | a zone's download in the player's pace. By default since 17 Nov 2026 (PLAN-J8 J8-9, the render session's terms), a Service Worker's boot with the disk serving (`on`, `offline`; never `refresh`) gets « the WMS-R's spacing lifted: the data come from the e2e's disk » — `App.boot` sets the page global `__e2eWmsSpacingLifted` before any page (`app.wmsSpacingLifted`), the zones pass it with each batch (`pwa-zones.ts` `wmsSpacingLifted`), the worker skips its 125 ms WMS-R spacing (`sw.ts` `gentle`) and nothing else (`ZONE_PARALLEL`, the batches as they are); a grid missing from the disk still reaches the IGN 125 ms apart (`lib/earth-cache.ts`). A player never has it. `keep` (or `App.boot({ wmsSpacing: "keep" })`) keeps the spacing. Witness `j8-wms-spacing.e2e.test.ts`: the same 200 WMS-R chains, the same 7 337 889 bytes, 25.7 s spaced against 1.1 s lifted (this Mac, 17 Nov 2026) |
| `KERR_EARTH_DATA=<dir>` | the folder (else `~/.kerr-lab/config.json` `earthData`, else `~/Documents/DEV/earth-data`; on kerr-mini `~/kerr-lab/earth-data`). A place abroad never cached may come without buildings, Overture's release list being kept for good: the run says « AUCUN BÂTIMENT » (PROBLEMES-A-REGLER) |
| `CHROME=<path>` | another Chrome binary |
| `KERR_CHROME_LOCK=0` | no lock (a dedicated machine; inside a `lab-run`, no longer needed) |
| `UPDATE=1` | `golden.e2e.test.ts` re-records `tests/e2e/golden/flights.json` (compare with the previous one before keeping it) |
| `RATCHET=update` | `s5.e2e.test.ts` rewrites its test-id ratchet |
| `SHOT=<file>`, `HUD_BOXES=1` | some tests' screenshots / HUD box dump |
| `TARS_LIVE=1` (+ `OPENROUTER_API_KEY` in `.env`), `TARS_MODEL`, `TARS_LONG=1` | the live-model TARS tests (paid: only when asked) |
| `DEEPGRAM_API_KEY` in `.env` | `tars-ear.e2e.test.ts` (the microphone through Deepgram) runs |
| `DEMOS=landing,circuit` | `school-demos.e2e.test.ts` runs only those demonstrations (default: all 18) |
| `E2E_SHOTS=<dir>`, `NET_SHOTS=<dir>` | where `school-demos` (its views, `summary.json`, a stall's `<id>-STALL.json`) and `net-wing-fight` write their pictures (default under `remote-results/`); a promo film's folder (a dashboard run's own) |
| `E2E_RECORD=1` (`E2E_RECORD_DIR=<dir>`, `E2E_RECORD_BOOT=1`) | **any e2e filmed** in real time (PLAN-VIDEOS-PROMO PV6, `lib/page-film.ts`): each page an `App` boots, by DevTools' screencast, from its first image (`E2E_RECORD_BOOT=1`: its boot too), encoded once Chrome closed → `remote-results/recordings/<file>/film.mp4`, `film.json`, `film-still-1…8.jpg` — [VIDEOS-PROMO.md](VIDEOS-PROMO.md) |
| `PROMO_RES`, `PROMO_HDR`, `PROMO_PIXEL_RATIO`, `PROMO_SUBSAMPLING`, `PROMO_SHADING`, `PROMO_SCALE`, `PROMO_FPS`, `PROMO_FLARE`, `PROMO_PROFILE`, `PROMO_S`, `PROMO_WAIT`, `PROMO_FULL` | a film's render settings (`PROMO_PROFILE=1`: the machine's real profile, RM12) (the promo films', and an `E2E_RECORD` film's when given), checked against the values offered (`lib/promo-settings.ts`) — [VIDEOS-PROMO.md](VIDEOS-PROMO.md) §2 |

On the mini these go inline in the command (§3, *A test's own variables go inline*). `bun run e2e --remote` carries `UPDATE`, `RATCHET`,
`SHOT`, `HUD_BOXES`, `TARS_*`, `E2E_CDP_TIMEOUT`, `E2E_RECORD` and `PROMO_*` from its own environment to the mini's command (since
3 Dec 2026: before, none reached it — the dashboard's `UPDATE=1` on the mini was a no-op).

### Every test is recorded

Under `bun run e2e` (its preload, `tests/e2e/lib/preload.ts`) every page the harness loads gets the flight
lab's sampler (`tests/flight/lib/sampler.ts`) and every test leaves a record, written as a flight-lab
scenario's (`tests/e2e/lib/telemetry.ts`):

```
remote-results/e2e-reports/<time>-<host>/<file>/<NN>/     (NN: the test's place in its file; 00: its setup)
  telemetry.jsonl   a sample each ½ s of stepped time (__bh.step is wrapped) or of the page's frames:
                    the craft, orbit, autopilot/hold/assist, the hub's card, the entry and its guidance
                    (commanded bank, predicted miss, aimed and flown slopes), air, attitude, rollout,
                    docking, nodes, propellant, the frame rate — and everything TARS reads (`state`: his
                    get_state; `tel`: get_telemetry's every group — attitude, air, controls, autopilot,
                    hub, entry, approach, descent, burn, dock, sky), where (`geo`: body, lat, lon, height),
                    the machine (`perf`: loop and render fps, GPU frame and passes, worst loop, render
                    scale, quality, CPU sections; `gpu`; `heapMB`; `audio`: each bus's level). ≈ 6 KB a
                    sample; the flight lab's scenarios record the same (tests/flight/lib/sampler.ts)
  events.jsonl      moments (autopilot, hold, hub, entry phase, docking, landing…), pilot messages, the
                    game's log, the page's errors
  fps.jsonl         the frame rate each second and its worst frame
  graphs.json       the assistants' graphs (optimum, corridor, flown) and the craft's points on them
  summary.json      the file, the test's index, start, end, wall time, samples, frame-rate statistics,
                    thermal: the machine's heat over the test (pressure counts, GPU clock, temperatures —
                    docs/THERMAL.md; null without the thermal service)
  shots/end.jpg     the page at the test's end
```

The run's line `e2e reports: <root>` says where (a mini run's come back in its artifacts). The test's name
and verdict are matched from bun test's output, in order. `E2E_REPORT_ROOT` chooses the root,
`E2E_TELEMETRY=0` or `App.boot({ telemetry: false })` turns it off — do so for any measure of regularity (p95, p99, slow images): each
sample asks TARS's whole sky report, 8–19 ms of the page's thread at once, twice a second (M1 Max, 24 Dec 2026). The sampler only observes (it keeps
the hub's caches, the cheaper way; dropping them on every sample is proven harmless too — `landing`,
`golden`, `rates` pass either way).
Plain `E2E=1 bun test …` (no preload) records nothing — but is still **live** (below).

### Every e2e is live

While it runs, every e2e process tells the lab what it is doing (`tests/e2e/lib/live.ts`):
`~/.kerr-lab/live/e2e-<pid>.json`, written every 2 s and removed at its end (a dead process's file is swept by
`lab-monitor`). Under `bun run e2e`: the file, the test (its place among the file's, its title — read from the
file as the banner reads it), the time gone against the file's usual time (`tests/e2e/durations.json`), the
frame rate, the craft (vessel, status, body, height, height over the ground, speed, Mach, autopilot and hold,
the hub's card, the entry's phase, warp, GPU frame), the test's last minutes as a series, the tests already
ended, the latest moments and page errors. Under plain `E2E=1 bun test …` (the remote runner's jobs, the A/B:
`bunfig.toml` preloads `tests/e2e/lib/live-preload.ts`): **live only** — the file, the test, its time; the page
is not sampled, so its measures are what they were. `E2E_LIVE=0` turns it off.

A picture of the page is taken **only when someone asks** (a *peek*: `e2e-<pid>.peek` created; the recorder
answers at its next pull with `e2e-<pid>.jpg`, ~0.5 s) — the dashboard's *Picture now* / *Auto* (every 8 s
while shown). A page held by one long call (a whole flight stepped at once) cannot be pictured until it
returns; the Monitor says so (*page held*).

### Every e2e is emitted

(17 Nov 2026, the Agent Universe session, allowed by Sam.) Beside the live record — one state, its last 12 events, removed
when the process ends — every e2e process **appends one JSON line per fact** to a file that stays:

```
~/.kerr-lab/events/e2e-<pid>-<start ms>.jsonl        (KERR_EVENTS_DIR moves it; E2E_EMIT=0 leaves it out)
{"v":1,"seq":7,"at":1794915900000,"pid":4242,"host":"kerr-mini","file":"j8-a.e2e.test.ts","k":1,
 "kind":"step_started","data":{"index":4,"total":60,"name":"paris de jour : tronçon 1/5"}}
```

`seq` counts the process's lines from 0, `at` is the machine's clock [ms], `file` and `k` are the banner's reference (k = 0:
the file's setup). The kinds, said by the recorder where it already tells the banner and the live record
(`lib/telemetry.ts`; the writer is `lib/emit.ts`):

| kind | said by | data |
|---|---|---|
| `process` | the file's first line | `argv`, `cwd`, `reportRoot`, `headed` |
| `suite` | a test file's first page | `title`, `tests` (the titles in order, the `-t` filter applied), `estimateS` |
| `test_started` / `test_ended` | the preloads' `beforeEach` / `afterEach` | `title`, `reportDir` / `title`, `durationMs` |
| `step_declared` | `app.steps` | `total`, `names` |
| `step_started` | `app.step` | `index`, `total`, `name` |
| `step_ended` | `app.stepDone` | `index`, `ok`, `text` |
| `progress` | `app.progress` | `index`, `text`, `values` |
| `waiting` | the harness's own count (`waitFor`, `waitProgress`) | `text` (`null`: over) |
| `scenario` | `app.scenario` | `label`, `ref` |
| `estimate` | `app.estimate` | `seconds` |
| `shot` | `app.shot` | `path` (absolute), `ref` |

What it adds to what was already on disk: the declared steps and **each step's result**, the **values a test judges**, a
**time on every fact**, and a test's title and times **at its own `k`**. What it does not: **a test's verdict** — bun gives
none to `afterEach`; it stays in the log, at the same `k`.

It only adds: the banner, the live record, the reports, the waits and the measures are as they were. One small synchronous
append per fact; a write that fails turns it off for the process, silently. Files older than 14 days are removed by the next
e2e process. On both paths (`bun run e2e`, and `E2E=1 bun test`: the remote jobs, the A/B) — on a remote machine the file
is written there, and is not brought back by `remote.ts`. Test: `tests/e2e-emit.test.ts`. *Not yet seen on a real e2e run
(no e2e was started for it).*

### Rules that keep tests honest

1. **Real input for UI.** Use `app.click`/`app.press`/`app.mouse`/`app.touch`, never `element.click()` in
   `app.js`. An invisible overlay once swallowed every real click while JS clicks kept passing. `app.hit`
   proves the element receives the pointer.
2. **Wait on a condition, never a fixed sleep.** `await app.waitFor("…")` with the state you expect. A
   `Bun.sleep` that works here fails on the slower mini.
3. **Determinism for physics.** The page's own frame loop runs between two `app.js` calls. For a
   reproducible flight, freeze it and step it yourself **inside one call**:
   ```js
   await app.js(`(() => { __bh.freeze(true); __bh.game.glideTo("Edwards");
     for (let i = 0; i < 900; i++) __bh.step(1 / 30);
     return __bh.game.status(); })()`);
   ```
   Judge a flight over several seeds (`__bh.setTime(t0 + k * 0.37)`), not one run.
4. **Long flights in chunks.** A single page call that flies for minutes looks hung. Fly ~2 s of sim per
   call (60 steps), print progress from the Bun side, cap the wall time and the sim time.
5. **Network: choose.** By default CelesTrak, the S3 terrain tiles and GIBS are blocked (`tiles: false` blocks only
   those; IGN, OSM and the other sources still load), so a **judged flight** stands on the same ground every day. A
   test whose picture must show the real ground asks `tiles: true` (Sam: images loaded for any visual test — about 235
   files do) and waits for the data (`app.dataSettled()`); the ground then changes under an autopilot while it loads.
   **The Earth data from the disk** (PLAN-J8 J8-T, Sam's decision of 16 Nov 2026: « désactivable, mais activée par défaut … partageables
   par chaque session e2e »). Every tile the game asks — the relief, the imagery, the IGN's heights, orthophotos and **buildings**,
   OpenFreeMap's, WorldCover's and Overture's ranges — is served from one folder per machine, shared by every e2e and every session,
   fetched by Bun the first time and kept (`tests/e2e/lib/earth-cache.ts`, Chrome's Fetch domain on the page **and on its dedicated
   workers**: the scenery's, the building cells'). What is kept is what the PWA keeps (`classify` → `"tile"`); **never the live data**
   (weather, METAR, traffic, solar wind, Overpass, geocoding) **nor OpenStreetMap's own map tiles** (their policy). A host is kept
   only if its pattern is paused (`patterns` in `earth-cache.ts`): Luxembourg's (`*geoportail.lu*`: the ACT's LiDAR terrain and its
   orthophotos) was not until 4 Dec 2026 — every e2e over Luxembourg fetched them from the network, a film's time varying 65–155 s
   (studio-rv8); a new national source adds its hosts there. The Service
   Worker's own fetches too (`sw: true` — PLAN-J8 J8-6 (b), Sam, 16 Nov 2026: its target attached by its own socket — with the worker
   registered, the page's and its workers' tiles go through it —; an offline zone downloaded once for every e2e; witness
   `earth-cache-sw-witness`). A test that **measures the downloads** keeps the network with the header line `// Earth data: network`
   (`tests/e2e-banner-guard.test.ts` holds the arrival, first-image, coast, prewarm, weather and J0 files to it). The folder moves between the Macs with
   `bun scripts/remote.ts earth-sync` (rsync both ways, nothing overwritten); `doctor` says its path and size.
   **The same folder for play** (Sam, 4 Dec 2026): `bun scripts/play-cached.ts` opens an ordinary Chrome window on
   samlepirate.org (`--url` another) whose every tab and Service Worker are served from it — the site unchanged, the tiles' URLs
   being the same. Its own kept profile (`~/.kerr-lab/play-profile`), port 9290, not under the Chrome lock (do not measure while
   playing). `--install` writes the launcher `~/Applications/Kerr (cache labo).app` (log `~/.kerr-lab/play-cached.log`) running
   the file it was run from — on kerr-mini a bundle, `~/.kerr-lab/play-cached.js` (`bun build scripts/play-cached.ts --target=bun`,
   copied, then `bun ~/.kerr-lab/play-cached.js --install`): its clone holds others' work in progress and is not pulled.
   **Shared between the Macs, live** (Sam, 4 Dec 2026 — `lib/earth-peers.ts`, `scripts/earth-peer.ts`): each Mac keeps its whole copy
   and runs a small server (LaunchAgent `org.samlepirate.kerr.earth-peer`, port 4790, private networks only, log
   `~/.kerr-lab/earth-peer.log`). A tile missing here is asked of the other Mac before the Internet (its addresses in order —
   `~/.kerr-lab/config.json` `earthPeers`; an address silent 400 ms set aside 30 s, a 404 the peer's « none »); a tile fetched is pushed
   to it at once (its gzipped bytes; the server checks the key is its meta's). Counts: `app.earth.counts.peerHits`, `.peers`. Not in
   `offline` nor `refresh`; `E2E_EARTH_PEERS=off` none; a Mac Sam has reserved (`~/.kerr-lab/politique.json`) is read, never written to (2 Jan 2027: its small server answers, nothing is computed there). The lab: a direct Ethernet cable, this Mac `10.77.0.1` (USB adapter, service
   « Cable mini »), kerr-mini `10.77.0.2`, no router on it (the Internet stays on the Livebox's Wi-Fi); the house's Wi-Fi second.
   Measured 4 Dec 2026 (210 kept tiles of the mini's, 16 at a time): the cable 2 023 tiles/s, 775 Mb/s, p50 7 ms; the Wi-Fi
   32 tiles/s, 12 Mb/s, p50 296 ms. Installed by `bun scripts/earth-peer.ts --install --peers 'kerr-mini=http://10.77.0.2:4790,…'`.
6. **Assert `app.cdp.errors`** at least once per file. A file without any `expect(` — a measure, a probe — says so in its
   header (« no assertion »); `tests/e2e-honesty.test.ts` (a unit test, in `bun test`) refuses one that does not, and a
   swallowed wait (audit QA-08, 13 Nov 2026).
7. **Clean up**: `app.close()` and `stopServer()` in `afterAll`, so the lock and the port are freed even
   when a test fails.
8. **Write artifacts under `remote-results/`** (git-ignored, brought back from the mini).
9. **A feature reachable by TARS** (see CLAUDE.md) gets its tool tested in `tests/tars-tools.test.ts` and,
   end to end, in `tars-agent.e2e.test.ts` with the mock model.
10. **Close a screen by its own button, never by Escape.** Escape opens the pause menu when nothing else is open
    (a debrief already gone, a modal closing on its own): the game is then paused under the test. And removing
    `.k-modal` nodes from the page is no close either: the screen's `onClose` never runs, so a pause it held
    stays — the game sits paused with nothing on screen. Click its close button
    (`app.click('[data-testid="instructor-debrief"] .k-modal-head button')`), and check
    `document.body.classList.contains("paused")` when in doubt.
11. **Two pages on one GPU: let both tracers compile before measuring.** A two-page test (the `net-*` files) at
    kiosk size runs two renderers on one GPU; while one page compiles its tracer, both drop to 7–10 fps and a
    formation, a lock or a hit measured then is the stall's. Wait `__bh.renderer.tracerSettled` on **both**
    pages (`for (const p of [a, b]) await p.waitFor("__bh.renderer.tracerSettled", 120_000)`) before holding a
    place or timing anything.

12. **Measure or shoot only once nothing compiles.** `__bh.renderer.tracerSettled` is the scene's own kernel; the kernels
    compiling beside it — the ground's rays with the scenery, the clouds, the surfaces: `renderer.compilingNow` (the
    pill "Compiling the shaders · …") and `renderer.compilesPending` — draw part of the image or slow every frame while
    they compile. `app.settled()` (and so `app.shot()`) waits for both (`tracerSettled`, then `compilingNow` empty and
    `compilesPending` 0, 60 s at most, what still compiles printed — **held 300 ms clear**, up to five rounds: between two
    compiles in a row the queue reads empty for an instant, a shot of 13 Nov 2026 caught the sky's discs compiling). After an action that changes the kernel (a scene, a
    tool, a setting), call `await app.settled()` before reading a figure — not a fixed sleep: the observatory's wormhole
    was measured black with the pill still up (2 Nov 2026).
13. **Shoot each step that matters, look at the shots, show them.** A pass/fail hides what the image shows (Monument
    Valley "flat" was a tripod 2.5 km off; a bridge's deck colour was only seen in a shot). Take a shot at each state
    judged — **before** the `expect` that judges it, so a failure is seen —, write it under `remote-results/`.
14. **No long silent waits.** Cap a wait at what the lab needs (everything in within ~20–60 s on the Macs; a kernel 90 s;
    a cold profile's first compile 180 s) and on a timeout throw with the state that explains it (where the camera is,
    what is pending, what compiles) — never 240 s then 600 s of nothing on the mini's screen.

15. **Flying a craft: [E2E-VOLS.md](E2E-VOLS.md).** Switch the craft and wait `__bh.fleet.active` before placing; a
    placement resets throttle, autopilot, tanks and flaps; `flyAt`'s height is measured once on the relief loaded
    then (`tests/e2e/lib/place.ts` `placeLow`); `jetToggle` toggles and refuses until the jet flies in plane mode
    (`apSet` is safe); a crash pauses the game; cockpit view + `refresh()` + `camera.viewReset()` after every placement.

16. **A journey checks the page's own monitor (since 8 Dec 2026).** The 12 `journey` files call `verifyClean(app, label)`
    (`tests/e2e/lib/verify.ts`) after each test: an `afterEach` when the page is shared, or the end of the `try` when the test
    boots its own. The call reads `__bh.verify.report()` ([BH-API](BH-API.md)), prints it, empties it, and fails the test if one
    of the game's invariants broke or if a guidance step left the declared machine. The failure names the invariant, the frame
    and how long it lasted ([PLAN-VERIFICATION-REELLE](PLAN-VERIFICATION-REELLE.md) V3). A new journey does the same. The
    monitor itself is proved by `verify-monitor.e2e.test.ts`.

- **Two pictures compared on the Earth** (1 Jan 2027, `terrain-zoom`, red four times out of six on the same code): the near trees sway in
  the wind and their shadows with them, up to 2 % of the picture. Hold both (`__bh.renderer.treeWindOn = false`, `settings.animate = false`),
  take the witness before **and after** the change, compare means of squares, and check the injected fault is red by far, not by a hair.

17. **An e2e of the interface proves the state it measures in (since 8 Dec 2026).** The pièges below, each met once, each
    now kept out by a guard (`tests/e2e-ui-guard.test.ts`, with its witnesses) or a helper (`tests/e2e/lib/ui.ts`):

    | Symptôme | Cause | Remède |
    |---|---|---|
    | 40 surfaces and 144 pairs « measured », the title drawn behind them on the mini's screen (`ui-explore`, first run, 8 Dec) | the setup « left » the title by waiting for `title-open` to go — the class went, the title stayed | straight into a scene by the URL (`hash: "scene=game:artemis"`); `assertInGame(app, where)` after the setup and before each probe: it reads `__bh.menu.state()` and throws saying what is up |
    | an audit of the layout taken over the title (`ui-layout-audit`, until 8 Dec) | the title « dismissed » by hiding `.tt-root` and removing `title-open`: the game still had it open | never fake a menu's leaving (DOM hidden, class removed): the guard refuses it; leave by the game's own ways |
    | every probe after one surface confounded (`ui-explore`, first run) | that surface's close reopened the title (MissionSelect's « back » — a game bug, fixed the same day) | the clean-up between probes checks the menus and **stops** with a shot (`menu-left-after-<id>.png`): a probe over a menu is never reported as one in the game |
    | a surface's « layer » read as the title's (`ui-explore`, first run) | the field read the stack's FRONT entry, not the surface's own | read the entry the surface added (the last of the stack); measure the thing named, not its neighbour |
    | figures read before the screens were looked at (`ui-explore`, first run: Sam saw the title, the report did not) | the agent's brief asked for the numbers first | the setup's shot (`setup.png`) is looked at before any figure; a brief to an agent asks for it first |
    | a wait missed in silence | `waitFor(…).catch(() => {})` | `app.waitOptional(…)` (guard `e2e-honesty`) |
    | the bar's handle drawn but « not reachable », `elementsFromPoint` giving only `<html>` (`topbar-states`, 3 runs in 4, 9 Dec) | measured just after the title closed: a menu's View Transition (`ui/menu/router.ts`) lays the browser's `::view-transition` over the whole page while it runs — every point hits `<html>` | before a click or a reachability measure after a menu, wait until `document.getAnimations()` has no `::view-transition` pseudo-element (`topbar-states`' `measure`) |

    A file that opens surfaces through `__bh.ui` calls `assertInGame(` — or says in a `// UI-STATE:` header line which menus it
    measures over on purpose (`ui-graph-census`: the title in its stage 1).

### A watchdog for long real-time flights

A flight flown at real time by the game's own autopilots (a lesson, a mission) cannot be stepped in one call.
Poll it instead and fail fast on the first sign it is stuck — `tests/e2e/school-demos.e2e.test.ts` is the model:

- **Start it by real clicks** (the school › the lesson's card › *Watch the demonstration*), then wait for the game
  to say it began (`__bh.flight.school.state().id === "landing"`).
- **Every 2 s read one state** (`__bh.flight.school.state()`: the step of how many, its name, its time and its
  most, `left` — what is left of it in its own measure —, `stalled` — how long `left` has not come down) plus the
  screens (`[data-testid="instructor-debrief"]`, `body.paused`, `.craft-lost`); print a line only when it changes.
- **Fail on a cause, not a timeout**: stalled 45 s (the game itself gives up at 90 s), a debrief, the pause or a
  craft lost during a demonstration, still flying after its budget; at the end, `last.failed` (given up) or
  `last.late` (a step ended by its time at most) also fail.
- **On a failure, dump the state** (the lesson's, the ILS's, the carrier pass's, the intercept's, the figure's, the
  jet's figures and modes) to `<dir>/<id>-STALL.json` and take a view (`<id>-STALL.png`): the next run starts
  from the cause.
- A summary of every case (`summary.json`) is written in `afterAll`, whatever failed.

---

### Filming a real-time flight — the director (`tests/e2e/lib/director.ts`, 1 Dec 2026)

Sam's request (1 Dec 2026): « les e2e temps réel, rends les cinématiques en créant des beaux plans caméra — full cinematic, mode
réalisateur, plans sélectionnés sur les événements » and « s'assurer de la faire en raster temps réel ». A test flown in real time can
be filmed by a `Director` with the game's own cameras:

- **Its shots**: the craft flown by the Director view (`shipMount: "director"` — `cine/brain.ts`: chase, orbit, pass, tracking, auto)
  or its mounts (cockpit, chase, the orbit about it — `around` with yaw, pitch, distance); another craft (a wingman `wing:k`, an
  airliner `trf:…`) by the free camera's subject views (chase, aboard, tower, around — `camera/subjectcam.ts`).
  **From the cockpit, the look on the objective, zoomed** (Sam, 1 Dec 2026): the pilot's seat, its look locked on another craft (the
  game's C — `viewController().setLookAt(true)` with `settings.target` that craft, `wing:k` too) and the lens drawn in (`camera.setFov`,
  20–30°) — a shot of its own (`kind: "look"`), cut to when a craft joins, before and after a take-over, in the playlist; the look and the
  field given back before any other view (and by `aboard()`). **Only through the windows** (Sam, 1 Dec 2026: « qu'on regarde seulement par les fenêtres en A320 »): `seenThroughWindows(target)` — the craft's bearing and elevation on the pilot's own axes within his glass (the A320's windscreen and side windows ±115°, −12° … +18°; the F-35's canopy ±150°, −20° … +80°); outside it, filmed from outside instead.
- **Several craft in one shot, animated zooms, the F-35's HUD** (Sam, 1 Dec 2026: « des plans avec plusieurs avions, des zooms animés, des
  vues cockpit F-35 où on voit les instruments, la visée, le HUD »): `kind: "group"` (the game's group subject view: the craft named
  framed together, yaw/pitch of the eye), any shot's `from` (the lens opens at `from`° and draws in to `fov` over the shot's first
  seconds — `camera.setFov`), `kind: "cockpit"` (the pilot's seat, head yaw/pitch, wide enough for the HUD and the panel: the HUD's
  canvas `canvas.fl-hud` kept in the frame — `body.film-cockpit` — and only then).
- **Each shot coherent**: a shot of a lost craft is skipped, a group of fewer than two becomes an orbit; 1.5 s after each cut its craft
  are checked in the picture (`camera.inView`) — `cuts.json` records `framed` — and a shot whose craft left the frame is cut away from.
  `cine.play(shot)` plays one shot now (a test's, a scripted film's), checked the same way. Proof: `war-cinema.e2e.test.ts`.
- **The film's frame**: while it rolls, the image alone — `body.film-clean` keeps the render's canvas and its lights' overlay, hides the
  rest (toasts, the status pill, the minimap, the test's banner; the game's H, `hide-ui`, left them).
- **Cut on events**: `cine.cue({ kind })` — `start` (establishing, wide), `join` (the newcomer, then the flight), `formed`,
  `before-takeover` / `takeover` (the member about to be taken, the new cockpit, a fly-by, the craft left), `landed`, `lost`, `end`;
  between events `cine.tick()` (call it each second or so) runs a varied playlist (held 7–12 s). `cine.members` names the craft
  to show between events. `cine.aboard()` puts the pilot's own view back before any action that moves his craft (a take-over,
  a placing).
- **The film**: `cine.record()` starts DevTools' screencast — the page's **live frames, in the raster pipeline** (`earthPipeline`
  set to `"raster"`, the page running; never `__bh.render`'s traced stills) —, `cine.stop()` writes `film.mp4` (ffmpeg, the frames
  timed as they came, 30 images/s) and `cuts.json` (each cut: time, shot, why, the pipeline actually drawing — a cut not drawn in
  raster is said in the log). Without ffmpeg the frames are kept.
- **Where**: `E2E_FILM` (a folder); on kerr-mini, any folder under the tree comes back in `remote-results/<id>/artifacts/`. Films are
  not committed (size): link them from the report, put a still in `docs/progress/` if it is to be kept.
- **Off**: `E2E_CINEMA=0` (the test then waits for nothing more than its own steps). The flight lab films its real-time flights the
  same way (docs/FLIGHTLAB.md, `--realtime`, `--no-cinema`).
- First user: `war-fleet.e2e.test.ts`.

**Promo films and any e2e filmed** ([VIDEOS-PROMO.md](VIDEOS-PROMO.md), PLAN-VIDEOS-PROMO PV6, 3 Dec 2026): the promo films
(`promo-*.e2e.test.ts`) are filmed frame by frame by the director's promo mode (`recordPromo`), with the render settings `PROMO_*`
(resolution, HDR10, pixel ratio, subsampling, raster shading, scale in motion, a forced rate or the game's measured one, lens flare)
applied and checked each second (`cuts.json › render`); any other e2e is filmed in real time with `E2E_RECORD=1`. Both are launched
from the dashboard's **Promo films** view (§8).

## 5. Exploring the page without writing a test

The automation handle is documented in [BH-API.md](BH-API.md). To see it live:

```bash
bun scripts/bh-api.ts                 # every __bh member: path, kind, arity (boots game:artemis headless, ~15 s)
bun scripts/bh-api.ts --check         # the members docs/BH-API.md is missing (exit 1)
```

A throw-away probe (keep it outside the repository, e.g. in a scratch folder; run it from the repo root):

```ts
// probe.ts — bun /path/to/probe.ts
import { App, stopServer } from "./tests/e2e/lib/app";   // (paths from the repo root: run with cwd = repo)
const app = await App.boot({ hash: "scene=game:artemis" });
try {
  console.log(await app.js(`__bh.game.status()`));
  await app.shot("remote-results/probe.png");
} finally { app.close(); stopServer(); }
```

A probe written as an e2e file is named `tests/e2e/zz-<what>.e2e.test.ts` (since 2026-11-10, audit QA-25): git
ignores it, so do `tsc` and Biome, and `bun run e2e` runs it only by its name (`bun run e2e zz-<what>`) — never with
"all" nor by a partial name without `zz-`. A probe that becomes a real test drops its `zz-` prefix and is committed.
Screenshots and transcripts left at the root (`/*.png`, `/*.jpg`, `/*.jsonl`) are ignored too: keep the ones worth
keeping under `docs/progress/` or `remote-results/`.

On the mini: `scp probe.ts kerr-mini:/tmp/ && bun scripts/remote.ts run -- bun /tmp/probe.ts` (its imports
resolve against the job's copy when they are written `process.cwd()`-relative; see REMOTE-TESTS.md).

In the browser pane (the dev server, `bun --hot server.ts`, port 3000), the same expressions run in the
console: `__bh.game.help()` lists the game tools.

Bigger tools built on the same harness:

| tool | what | doc |
|---|---|---|
| `scripts/flightlab.ts` | autopilot flight campaigns, scored, shardable across the two Macs, steerable mid-run (`ctl`) | [FLIGHTLAB.md](FLIGHTLAB.md) |
| `scripts/live-entry.ts` | one whole flight live, orbit → runway (~14 min); `--align` (the orbit's plane over the site first), `--tiles` (the terrain on, the landing zone's data logged); shots and `entry-log.json` (the autopilot's flight record) | REMOTE-TESTS.md |
| `scripts/bench.ts`, `scripts/trace-ab.ts` | the Kerr Bench, GPU A/B traces | [PERFORMANCE.md](PERFORMANCE.md) |
| `scripts/ipad.ts` | the deployed site on the iPad plugged into the mini (Safari WebDriver) | [IPAD-TESTS.md](IPAD-TESTS.md) |
| `scripts/hud-gallery.ts`, `scripts/gallery.ts` | screenshots of every HUD / scene | — |

---

## 6. Running a campaign (the procedure for an agent)

A campaign is a set of e2e files (or flight-lab scenarios) run to answer a question: "is main green?",
"did this change break flight?", "does the cockpit still work on the M1?".

1. **Check the lab.** `bun scripts/remote.ts doctor` (all ✓) and `bun scripts/lab-monitor.ts` (no Chrome
   held by someone else here; the mini's queue). If the mini is unreachable or has no internet, say so to
   the user. Chrome hangs at start without the internet. Don't retry in a loop.
2. **Choose the files.** From [E2E-CATALOGUE.md](E2E-CATALOGUE.md): by theme, and by the paths the
   change touched (`git diff --stat`). Note the ones that need a key or `UPDATE=1`: skip them unless asked.
3. **Split by duration.** Sum the catalogue's times. Put the long ones on the mini (`--detach`, one job
   per group so a failure is easy to rerun) and the short ones here. Name each job (`--name`). Give each
   background task a title with its estimated duration (e.g. "e2e flight group on the mini (~6 min)").
4. **Run.** Prefer `--each`: a file's crash cannot take the others with it, and the closing table and
   its JSON give each file's verdict and wall time. Here: `bun run e2e --each <files>` in the background.
   There: `bun run e2e --remote --detach --each --name g1 <files>`,
   then `bun scripts/remote.ts logs <id> -f` in the background (it fetches the results at the end).
5. **Read the results.** `bun test` prints `(pass)` / `(fail)` per test with its time, and the totals.
   Remote: `remote-results/<id>/log` and `artifacts/`. Look at screenshots before reporting them.
6. **A failure:** rerun **that file alone** on the same Mac once. If it passes, it's flaky: report it as
   flaky with both logs. If it fails again, rerun it on the other Mac. Failing on both means a regression.
   Failing on the mini only usually means a timeout that is too tight on the M1: report it, and don't
   loosen it unless asked. Read the test and the source before concluding.
7. **Report:** a table per Mac — file, pass/fail counts, duration — then each failure with its first error
   line, the log path, and the verdict (regression / flaky / environment). Give the commit tested
   (`git rev-parse --short HEAD`, plus "with uncommitted changes" if `git status` is not clean).

Flight-lab campaigns follow the same pattern: `bun scripts/flightlab.ts run --shard 1/2` here and
`bun run remote -- run --detach --name lab -- bun scripts/flightlab.ts run --shard 2/2` there (FLIGHTLAB.md).

---

## 7. Troubleshooting

| symptom | cause, fix |
|---|---|
| `file-labo: waiting — this Mac is held by pid N (label)` (before 1 Jan 2027: `chrome-lock: … Chrome held by …`) | another run, of any project, holds this Mac: wait, or see it with `lab-monitor`. A dead holder is cleared by itself |
| `Chrome did not start` / a test stuck at boot on the mini | the mini lost the internet (Chrome hangs at start without it). Tell the user |
| `… is not clickable: div.x > …` | `app.hit` found another element on top: an overlay or a panel. The test caught a real bug, or it must close that panel first |
| `waitFor(…): 10000 ms, last …` | the state never came. Read `last`. On the mini, the M1 may simply be slower |
| offline: a tile or a worker served anyway, or the ground never asked for after an offline reload | cut the network with `app.offline(true)` (the page **and** its Service Worker — `Network.emulateNetworkConditions` on the page alone leaves the worker's `fetch` online) and call it again after each `app.load`; the dev server's `precache.json` lists the workers and the WASM as the build's does (11 Nov 2026: it was empty — no worker offline) |
| a scenery count (buildings, Overture's, BD TOPO's) far under its usual one — 980 of 8 000 | the quick first scene read (T8m: its box 0.35 of the reach's; a craft over 120 m/s chains quick scenes only): fly slower and wait for `!earthScenery.stats().quick` |
| a flight test failed (jet gliding at throttle 0, autopilot off, craft in a mountain, at Le Bourget, the Ranger flown, `body.paused` after a crash, wrong altitude datum…) | [E2E-VOLS.md](E2E-VOLS.md) §7: the symptom → cause → remedy table |
| `unanswered after 300 s` | the page hung (an infinite loop in page code, a flight that never ends) — **or one evaluation waited longer than 300 s on purpose**: a `while (!r.kernelsSettled …)` loop inside a single `app.js` outlives the DevTools call while the kernels are still compiling (titan-ground, 10 Nov 2026: "the page hung?" on a 600 s wait for Titan's compiles). Chunk long work (§4.4); wait for compiles with `app.waitProgress("(__bh.touch(), <cond>)", label, { compileStallMs, maxMs })` — polled, the frames kept coming by the touch, what is missing said |
| behaviour contradicts the source with `E2E_URL` on the dev server | the Bun dev server served a stale bundle: restart it. Without `E2E_URL` each run builds its own production server, so this cannot happen |
| `rsync failed` / ssh errors | the mini is asleep or off the network: `ssh kerr-mini true`, `remote.ts doctor`. Never bypass a host-key warning |
| `no graphical session` on the mini | nobody is logged in at its screen. Ask the user (or `--headless` if they agree) |
| a WebGPU device lost mid-test | `__bh.gpu.generation()` grew. See `gpu-recovery.e2e.test.ts`. On the mini, report it with the log |
| the game stands still, nothing on screen, `body.paused` | a screen was "closed" by Escape (it opened the pause) or by removing its `.k-modal` node (its close never ran). Close screens by their button (§4, rule 10) |
| a two-page test at 7–10 fps, a formation or lock lost early | one page was compiling its tracer: both share the GPU. Wait `renderer.tracerSettled` on both (§4, rule 11) |
| `ssh kerr-mini screencapture` gives nothing | ssh is not the graphical session: grab the test Chrome's page over its DevTools port (§3, *Seeing the mini's screen*) |
| a variable set here has no effect on a `--remote` run | only `E2E=1` is sent: put it inline in `remote.ts run -- VAR=… bun test …` (§3) |
| two Chromes on one Mac in `lab-monitor` (⚠) | something launched Chrome without the lock (a new script: use `launch()` from tests/e2e/lib/cdp.ts or `chromeLock()`), or an orphan: `lab-monitor --sweep` |
| an "offline" test passes although the zone lacks data; network requests still succeed offline | `Network.emulateNetworkConditions` on the page's session does not cut the Service Worker (another DevTools target — measured 10 Nov 2026). Use `app.offline(true)` (lib/cdp.ts: the page and its workers), again after each `app.load`; load the page once more online first, the worker in control, or the game's own files are not kept (PROBLEMES-A-REGLER) |

---

## 8. The e2e dashboard

```bash
bun run dashboard          # → http://localhost:4700 (E2E_DASH_PORT); every interface (E2E_DASH_HOST=127.0.0.1: this Mac only)
```

A web page of its own (not the game), over this same harness. Everything in it is also reachable from the
command line. The page is for people, the commands are for agents.

| view | what it does |
|---|---|
| **Monitor** (`#monitor`; `#monitor/wall`: full screen, no sidebar, for a screen left on) | every machine live, on one page. **Its heat** (docs/THERMAL.md): the thermal pressure (a red banner from Moderate up: figures measured now are doubtful), the GPU clock against its maximum, the GPU's activity, the temperatures, the power — and their charts over 15 min, 1 h or 6 h, the pressure as bands behind the GPU clock. **What it runs**: each e2e (live, above) — its file and test, a progress bar against the file's usual time (amber past it), the file's tests as steps (ended, running, to come), the craft's figures, its height, speed and frame rate over the test, its latest moments, *page held* / *no news* when it stalls, a picture of its page on demand (*Picture now*, *Auto*), *Report ▸*; each flight-lab campaign — its scenario, its passes and failures as steps, the latest sample, its height and speed as the dashboard saw it fly, pause/resume/skip/picture; the remote jobs (*Follow live*); the other `bun test` processes. **The last hours** (1–24 h): per machine the runs and jobs with their verdicts, every recorded e2e test (a colour per file; its top edge amber or red when it ran under Moderate or Heavy pressure; a click opens its report), the e2e running now, and the heat (pressure bands, the GPU clock) on the same axis |
| **Overview** | both Macs live: each one's Chrome mode, its lock holder and waiters, live test Chromes (⚠ if more than one), the mini's jobs (**Follow live** attaches to one started elsewhere), flight-lab campaigns, orphans; the last runs, the pass rate, the files failing now and the ones flaky lately; *Doctor (mini)* |
| **Run tests** | every e2e file by theme (the catalogue's), **its class** (`scripts/e2e-taxonomy.ts`: gate, journey, functional, probe-perf, tool-media, candidate-archive — a chip on the row, a filter above the list), its last result, its history (passed / runs), its usual time; quick picks (smoke, failed last time, flaky lately, never run); **where** (this Mac as its config shows it — a window since 4 Nov 2026 —, kerr-mini full screen), `--each`, `-t`, `UPDATE=1`, `--hold`; the estimated time; Launch |
| **Live** | a run as it goes: files and tests ticking, pass/fail counters, progress (a proof run's against its explorers), the coloured log following; Cancel (the process group here, the job on the mini). Nothing running: the last runs and the ways to start one |
| **Profils** (`#profiles`, 15 Dec 2026 — PLAN-REGLAGES-MACHINES RM13) | Each machine class (M1 Max, kerr-mini) with its floor and aim; its profile in each environment (the settings beside the budget, the bench's p95 and the estimate, hover: its sheet); the last play of D's big e2e (`profile-floor`) against the floor, view by view (green held, red under); the nightly bench's nights, one row a night, the witnesses (`--inject`) said. Read from `src/quality/profiles-data.ts` and `docs/progress/reglages-machines/` (`/api/profiles`, `scripts/dashboard/profiles.ts`) |
| **Proofs & Graphs** (`#proofs`, 9 Dec 2026 — [VERIFICATION-FORMELLE](VERIFICATION-FORMELLE.md)) | **Vue d'ensemble**: the behaviour's proofs first — the explorers' last results as a ring (proved, to prove again: touched by the change or proved on an older commit, never run, failing), the last full run, the explorers the working tree's change touches and how long proving them takes, **▶ Prouver le changement** (`check:impact`), **▶ Tout prouver** (`check:explore`), **↻ Gardes AST** (`check:proofs`); tiles (explorers, invariants, machines' and interface's coverage, ratchets, mutation, contracts); the four tiers of proof as a process (what each proves, its command, when it runs) and a lot's way from a change to a milestone; the coverage bars, the mutation scores against their threshold, the dated baselines and their entries, the e2e contracts with their reports' figures, their last night on kerr-mini and how many of the last seven passed (▶ e2e); **the proof map** — every file of `src/` by what proves it (explorer, unit test, e2e, data, inventory, dated debt), each folder's line coverage by the explorers, the debts at their ratchet. **Explorateurs**: every explorer of the registry as a card, the urgent first (failing, touched, older commit, never run), its tests, time, commit, its mutation domains' last scores (or why none mutates it), invariants (hover: what each means — read from its header, its declarations, the comment where it is checked), ▶ to run it alone; unfolded: what it explores, its failures, every invariant and its text, its guards. **Graphes**: the declared machines drawn on the real code's coverage (a held edge green, a hole at the ratchet red and dashed), the interface's walk cut by the screen it starts from, the pillars' graphs; a dense machine (the guidance: 250 pairs) as its **matrix** of states × states; the viewer (`ui/graph-viewer.ts`): Mermaid in the page's colours, wheel zoom at the pointer, drag, double click fits, a search lighting the matching states, ↔/↕, its source, copy, SVG, **full screen** (`F`, Escape leaves), a mini-map for a large graph. **Inventaire & E2E**: the AST inventory and textual guards (said not to prove the behaviour), the pillars, settings, surfaces, actions, the e2e by class |
| **History** | every run on disk: the dashboard's (`remote-results/dash/<id>/`), the remote runner's jobs, the `--each` summaries, the flight-lab campaigns (their `report.html`); filters; a run's page: failures with their error blocks, per-file table, every test, its pictures, the log (search, errors only), **Run again** / **Rerun the failed files** |
| **Test report** (a test's *Report ▸*, in a run or live) | **the machine's heat during the test** (its summary's `thermal`: the pressure's samples by level — a warning when it ran under Moderate or worse —, the GPU clock min, median and max and its share of the maximum, the hottest GPU and CPU, the GPU's power) and, while the machine's history still holds it (~6 h), its charts with the test marked; what it tests (its file's words, the catalogue), how long it took against its estimate (the median of its past runs), its frame rate (median, p5, min, and the chart), samples, moments, errors; **commanded against flown**: the assistants' corridors with the optimum and the flown track (each point in or out), the entry's commanded bank against the flown one, the approach's aimed slope against the flown one, the line against the runway's axis, the guidance's predicted miss, the docking's axis; the approach, rollout and docking charts; the hub's card each time it changed (its figures and their warning colours); the quality measures (q_…: loads, α swings, bank reversals, throttle chatter, time in the corridors, propellant, Δv); every telemetry chart; the events (filtered by kind); the pictures; the raw files. Charts: hover for every series' value, the crosshair follows on every chart of the same time axis, **drag across any chart (or the timeline) to zoom them all**, double-click for the whole flight, each series' min, max and last value in the legend, ⤢ enlarges. Also: **the timeline** (status, autopilot, hold, assisted, the hub's card and step, the entry's phase and profile, docking, warp, sphere of influence as coloured bands), **where it went** (the ground track, the height), **the machine** (frame rates, GPU time, worst loop, render scale, heap), and **every channel**: all ≈ 200 figures recorded, searchable by group, presets (attitude, air, controls, autopilot, entry, approach, orbit, machine, sound), each charted alone or up to six overlaid |
| **Flight lab** | every scenario of `scripts/flightlab.ts` (by family and tags, its estimate, its last verdicts — each a link to its report), flown **here, on the mini, or both** (dealt in two by estimated time: `--shard 1/2` here, `2/2` there), retries, the time limit; the campaigns **in flight now** on either Mac: the scenario, its progress, the latest sample (status, height, speed, autopilot, the hub's card live), its events, and its controls — pause, resume, skip, abort, a note, a picture now, page code evaluated; every campaign on disk (here and brought back from the mini) and each scenario's report |
| **Promo films** (🎬) | any e2e made a film ([VIDEOS-PROMO.md](VIDEOS-PROMO.md)): a promo film frame by frame, any other in real time (`E2E_RECORD=1`); every render setting as buttons (only the values offered: the server checks them, `promoEnvChecked`), its length, here or kerr-mini; **▶ Film it**, or **+ Add as a version** several and **▶ Film the N versions** one after the other; every film made (the dashboard's, the mini's jobs, by hand): its settings asked and held, its videos played in the page (`/files/` serves ranges), its stills, its numbers. API: `GET /api/promo` (the films, the choices), `GET /api/promo/films` |
| **Captures** | every picture the runs left (`remote-results/`, `flight-results/`, the live page's), by run — a dashboard run's folder, an e2e report's test (`runs.ts shotRun`), each picture labelled by its folders under the run —, in a lightbox (← →, Esc); the 1 500 most recent, the search done by the server over all of them (14 000 on 9 Dec 2026: 4.7 MB before) |
| **Live page · __bh** | the app booted in this Mac's test Chrome (it takes the lock like any e2e): its picture streamed (DevTools screencast, ~30 fps); clicks, wheel and keys sent to it as real input (click the picture, then type; Esc twice to leave); a scene picker; screenshots kept in `remote-results/dash/shots/`; a REPL on the page (`let`, `await`, the last value back as JSON), `__bh` paths completed (Tab), history (↑↓), snippets; the page's console |
| **__bh API** | docs/BH-API.md, searchable, entry by entry: *Try the example* / *Inspect* send it to the live page's REPL |
| **Docs** | this guide, the catalogue, the `__bh` reference, the remote tests, the flight lab, the iPad, rendered with a table of contents |

Keys: `1`–`9` switch views, `/` focuses the search. Light or dark follows the system (◐ to force one).

Live data never blinks: lists already shown are fetched again behind them and repainted only when they
changed, by a keyed DOM morph (nothing reloads — a picture, a chart, a field being typed in stay). Working
on the page itself: `E2E_DASH_DEV=1 bun run dashboard` (rebuilt and reloaded on change); otherwise it is a
production bundle built once.

Its parts: `scripts/dashboard/server.ts` (Bun.serve: the API, the WebSocket, the HTML import),
`runs.ts` (runs started through `scripts/e2e.ts`, streamed and kept; the history), `probe.ts` (the live
page), `lab.ts` (every machine through `lab-monitor.ts --json` — its e2e, its heat —, the flight campaigns'
tracks, the peeks, the heat over a span: `scripts/thermal.ts series` on the mini), `timeline.ts` (the last
hours: the history, the tests' summaries here and in the jobs' artifacts, the heat), `parse-log.ts` (bun test's
output, line by line), `markdown.ts` (the docs), `proofs.ts` (the AST inventory and the pillars, made once at start),
`behaviour.ts` (the explorers, their last results — `docs/progress/verification/explore-last.json` —, the change's impact, the
machines' graphs and coverage, the ratchets, the contracts: read from the files at each call, ~0.1 s), `ui/` (the page: no
framework, a DOM morph keeps nodes across live updates — a widget that owns its node, `data-own`, is kept whole or replaced
whole; `ui/spark.ts`: the Monitor's small charts — their hover reads its data from the element; `ui/proofs-page.ts`,
`ui/graph-viewer.ts`: the Proofs view and its graphs).
Tests: `tests/dashboard-parse-log.test.ts`, `tests/dashboard-markdown.test.ts`, `tests/dashboard-proofs.test.ts`, `tests/e2e-live.test.ts`.
API for agents: `GET /api/state` (the lab: each machine's `e2e`, `thermal`, `heat`), `GET /api/timeline?hours=6`,
`GET /api/heat?where=here|mini&minutes=60[&to=ms]`, `POST /api/peek {where, pid}` (→ `{url}`), `GET /api/proofs` (the
inventory; `?refresh=1` checks again), `GET /api/proofs/behaviour`, `POST /api/proofs/run {mode: "all"|"impact"|"files", files?}`
(→ the run; the page told `{t: "proofs"}` when it ends), `GET /api/shots?limit=1500&q=` (headers `x-total`, `x-matched`).

A run started from the dashboard is an ordinary `bun scripts/e2e.ts …` process: it takes the Chrome lock,
and on the mini it is an ordinary remote job. Stopping the dashboard stops its live page, not the runs
already going (they end on their own; their logs stay in `remote-results/dash/`).

---

## 9. Keeping this harness whole

- A new `__bh` member gets its entry in [BH-API.md](BH-API.md) (full path in backquotes).
  `bh-api.e2e.test.ts` fails otherwise; `bun scripts/bh-api.ts --check` lists what's missing.
- The built site in a browser: `bun scripts/site-smoke.ts [_site]` serves the build as static files, opens it in a headless Chrome
  and wants the game up — its handle, its renderer, a first frame — with no error (audit QA-02). In the Pages CI after the build it
  is a gate up to the renderer (`--until renderer`: the shaders compiled — the 16-texture `seaFft` defect it found on 14 Nov 2026
  broke that), a first frame reported only (the runner's SwiftShader loses its device after it). `--swiftshader` replays the runner's adapter here (16 textures; on macOS it draws). The e2e themselves run against
  `server.ts`, not the build.
- No new long wait: `tests/e2e-waits.test.ts` holds each file's fixed sleeps of 5 s or more and its waits past 120 s where they
  were on 14 Nov 2026 (`tests/e2e-waits.json`, audit QA-09) — wait on a condition, 30–60 s, failing with what is missing;
  after removing some, `E2E_WAITS=update bun test tests/e2e-waits.test.ts` writes the counts again.
- A long wait's cap lowered from its measures, not blind: each `App.waitFor` of 60 s or more writes its file, line, cap and the
  time it took to `remote-results/e2e-waits.jsonl` (`E2E_WAITS_LOG=<file>` elsewhere, `0` off); `bun scripts/e2e-waits.ts
  [logs…] [--over 120]` sums each call site up and proposes a cap (twice its longest, 60 s at least) for a wait always met.
- A new e2e file gets a header comment and a row in [E2E-CATALOGUE.md](E2E-CATALOGUE.md) — `tests/e2e-catalogue.test.ts`
  fails without it (since 13 Nov 2026, audit QA-11); `bun scripts/e2e-catalogue.ts --check` lists the files without a row,
  `--write` adds them from their headers (section « From their headers », to sort into a theme).
- A new script that opens Chrome takes the lock: use `launch()` (tests/e2e/lib/cdp.ts) or
  `await chromeLock()` (scripts/lib/chrome-lock.ts) before spawning it.
- A dashboard change: `bun test tests/dashboard-*.test.ts`, then `bun run dashboard` and look at it.
- `harness.e2e.test.ts` proves the harness itself: a hung call times out, a dead Chrome fails fast, the
  lock follows the browser.
- **No top-level `await` in a unit test's helper module** (`tests/verify/*.ts`, `tests/helpers/*.ts`), and **run a touched
  test with `--parallel`** as the CI does. Under `bun test --parallel` a module awaiting at its top level leaves its exports
  uninitialised for its importers. On 8 Dec 2026, `flight-world.ts` read a deck that way: 12 to 19 `ReferenceError`s on
  every main push for five hours, while everything passed locally without `--parallel`. `tests/test-helpers-guard.test.ts`
  fails on one.
- A test that must fail somewhere (a « known defect » ratchet) may not hold on the CI's x64 runner: floating point differs
  from this Mac's arm64. Tolerate a listed case; fail only on a new one (`aar-law-explore.test.ts`, 8 Dec 2026).
- A positive witness that injects the defect itself (a method stubbed) proves the check can see it, not that the explorer
  reaches the path. On 8 Dec 2026, the push's stop was removed by the bench and nothing saw it: the ground explorer's
  depth 2 never got to tug → push → change of craft, and its witness stubbed `stop`. Fly the path that found the defect as a
  plain test on the real code too; the bench says whether it does.
- The mutation bench (`scripts/mutate.ts`) snapshots each file when it makes the mutants. Before 8 Dec 2026 it re-read the
  file at each mutant, so an edit during a run shifted the later mutants of that file: 9 false survivors.
- **A run of the CI that hangs is ended and named** (30 Dec 2026): `test-parts.ts` gives each run three times its known time, 15 min at
  least, then ends it with all it started, keeps what it had said and fails with « hung » and the file's name. Each run is also said as it
  starts (`▶`), so a job cancelled halfway tells what was running. A new file that takes over 15 min needs its time read (`--learn`).
- **The CI runs the unit suite on eight machines** (27 Dec 2026, the job « tests » of `pages.yml`): `bun scripts/test-parts.ts k/8`
  deals the files by their time (`docs/progress/verification/test-times.json`; a file not in it counts half a second, a new explorer
  the median of the explorers and runs alone, so a new test needs nothing). On one machine, 173 min of tests took 56 min before each deployment; on eight, 14 min for the slowest
  (run 52148266666, 17 min from the push to the site). When the parts drift apart, read the times again: `bun scripts/test-parts.ts
  --learn` fetches main's last green runs by itself (the push's hook asks for it past ten days).
- **The CI deals by the times of its own last green run** (1 Jan 2027): the job `learn` of `pages.yml` and of `proofs.yml` keeps what each
  file's process took, imports included, in the actions' cache (`test-times-…`). One job reads that cache and hands the same text to
  every machine (`TEST_TIMES_JSON`) — two machines with two tables would lose a file and run another twice. No cache, or one that cannot
  be read: the committed table, for all. `learn` also reads the machines' reports against the files dealt (`--seen`): a file that no machine
  ran, or that two ran, makes it red, the site not held for it. To go back to the committed table alone: delete the caches `test-times-…`
  and remove `TEST_TIMES_JSON` from the two workflows.
- **On each machine the longest files start first** (28 Dec 2026), as many at a time as it has cores, each in its own process; the short
  ones go by batches. Bun's own `--parallel` starts them by name: `verify/shuttle-…` began last and ended alone. The files of `APART`
  are cut by test: each long test in its run, then all those no other run names — a test added or renamed is never lost. Before a file
  enters `APART`: `bun scripts/test-parts.ts --pieces <file>`; one whose last tests judge what the first ones walked stays whole.
- **The aircraft's explorer runs in four processes** (`tests/verify/flight-explore-parts.ts`): its worlds, its flights to their end
  and its probes do not know each other. 141 s on the M1 Max alone, 775 s before among the others, the same edges and causes. In one
  process it was cut at its 30 min on a slow runner on 27 Dec 2026 (run 52132394882), nothing found.
- **Before that, the CI ran the suite in four parts** (`--shard=1/4`…), one after the other. A `--parallel` worker keeps memory from
  file to file: with four workers the whole suite peaks at 17.4 GB on the M1 Max (14.3 GB before the sound's lot), and the runner
  killed it twice on 23 Dec 2026 (exit 143, « worker crashed: SIGKILL », no failed test). In four parts, new workers each: 9.4 GB,
  the same 5 324 tests, 37 min instead of 31. A `Bun.gc(true)` between files changed nothing.
- **An explorer's test gets a timeout sized for the CI's runner**, about three times slower than this Mac. Bun's default
  is 5 s. On 8 Dec 2026 two tests timed out:
  - the fleet's explorer: 40 s here, 125 s on the CI against its 120 s;
  - an AAR witness: 5.1 s here under load.

  Explorers' witnesses now take 30 s or `setDefaultTimeout(120_000)`, and an exploration 600 s.

### Interaction d’un overlay à télémétrie (Airport, 28 novembre 2026)

Si un clic sur une caméra semble ignoré pendant que les données se rafraîchissent, vérifier l’identité du nœud DOM entre le pointage et le relâchement : reconstruire tout le panneau à 4 Hz peut détruire sa cible. Airport garde désormais l’en-tête de repli et le dock caméra montés tant que ses commandes n’ont pas changé ; seules les informations de vol sont reconstruites. `airport-experience` clique les douze modes et vérifie leur état actif.
