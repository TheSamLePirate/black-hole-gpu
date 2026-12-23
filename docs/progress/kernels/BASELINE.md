# Lean tracer kernels — measurements

Reference scenes: `scripts/lib/kernel-profiles.ts`. D3D12 proxy: Tint + DXC at Chrome 156's Dawn (`chromium/8078`),
`cs_6_6`, Dawn's DXC arguments, on this Mac (M1 Max). Calibration: the general kernel's `main` + `env` took **342 s** here.
The recorded Windows figures (`docs/ANALYSE-CHARGEMENT-GPU.md` §9) are 317 s on an RX 5700 XT machine and 90 s on an
RTX 5070 Ti machine, driver step included. So this Mac's proxy runs at about the pace of the 5700 XT machine, and about
3.5× the 5070 Ti's.

A launch compiles a profile's pipelines; the scene's image waits for its `main` (and, before P1, the raster group).

## D3D12 proxy, Tint + DXC seconds per pipeline

Regenerate with `bun scripts/kernel-report.ts docs/progress/kernels/proxy-*.json`.

| profile | pipeline | baseline [s] | p1b [s] | p3 [s] | p4 [s] | p5 [s] | p7 [s] | p10 [s] |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| earth-raster | shade | 50.7 | 46.6 | 53.0 | 50.1 | — | — | 54.2 |
| earth-raster | shadeMark | 0.9 | 0.1 | 0.1 | 0.1 | — | — | 0.1 |
| earth-raster | shadeLite | 2.4 | 1.4 | 1.6 | 1.6 | — | — | 1.7 |
| earth-raster | shadeWater | 3.9 | 2.8 | 3.0 | 2.9 | — | — | 3.1 |
| earth-raster | shadeStars | 0.9 | 0.1 | 0.1 | 0.1 | — | — | 0.1 |
| earth-raster | discs | 57.2 | 29.7 | 37.7 | 36.4 | — | 20.4 | 17.0 |
| earth-raster | clouds | 1.3 | 0.4 | 0.8 | 0.8 | — | — | 0.8 |
| earth-raster | main | 265.2 | 232.5 | 149.3 | 83.3 | — | 59.8 | 34.5 |
| earth-raster | env | 76.5 | 80.8 | 48.5 | 47.3 | 28.3 | — | 24.9 |
| earth-raster | aerial | 1.1 | 0.1 | 0.2 | 0.2 | — | — | 0.2 |
| earth-raster-wx | shade | 94.0 | 98.8 | 103.4 | 99.1 | — | — | 102.8 |
| earth-raster-wx | shadeMark | 1.0 | 0.1 | 0.1 | 0.1 | — | — | 0.1 |
| earth-raster-wx | shadeLite | 2.3 | 1.6 | 1.6 | 1.6 | — | — | 1.7 |
| earth-raster-wx | shadeWater | 3.5 | 2.9 | 2.9 | 2.9 | — | — | 3.0 |
| earth-raster-wx | shadeStars | 0.8 | 0.1 | 0.1 | 0.1 | — | — | 0.1 |
| earth-raster-wx | discs | 53.8 | 34.9 | 36.8 | 37.0 | — | — | 16.5 |
| earth-raster-wx | clouds | 1.6 | 0.8 | 0.8 | 0.8 | — | — | 0.8 |
| earth-raster-wx | main | 429.8 | 418.6 | 213.4 | 98.7 | — | — | 42.8 |
| earth-raster-wx | env | 94.1 | 79.1 | 47.7 | 46.9 | — | — | 24.8 |
| earth-raster-wx | aerial | 1.0 | 0.2 | 0.2 | 0.2 | — | — | 0.2 |
| earth-trace | main | 233.6 | 202.6 | — | — | — | 168.9 | 63.7 |
| earth-trace | env | 80.8 | 73.4 | — | — | 33.5 | — | 29.5 |
| earth-trace | aerial | 0.9 | 0.1 | — | — | — | — | 0.1 |
| earth-photo | main | 241.4 | 210.3 | — | — | — | — | 66.1 |
| game-space | main | 116.6 | 100.0 | — | — | — | 41.5 | 29.6 |
| game-space | env | 52.8 | 42.5 | — | — | 23.2 | — | 21.1 |
| game-space | aerial | 1.0 | 0.1 | — | — | — | — | 0.1 |
| earth-only | main | 86.0 | 31.4 | — | — | — | 19.3 | 23.4 |
| earth-only | env | 34.6 | 10.2 | — | — | 5.7 | — | 7.9 |
| earth-only | aerial | 0.9 | 0.2 | — | — | — | — | 0.2 |
| kerr-jet | main | 43.0 | 1.9 | — | — | — | — | 7.8 |
| kerr-jet | env | 31.1 | 5.4 | — | — | 2.2 | — | 4.8 |
| kerr-jet | lut | 40.3 | 0.9 | — | — | — | — | 6.4 |
| eclipse | main | 72.6 | 28.8 | — | — | — | — | 20.1 |
| eclipse | env | 34.4 | 9.7 | — | — | — | — | 7.0 |
| eclipse | aerial | 0.9 | 0.2 | — | — | — | — | 0.2 |
| general | main | 249.1 | 247.0 | — | — | — | — | 178.8 |
| general | env | 92.4 | 86.2 | — | — | — | — | 32.4 |
| general | lut | 142.4 | 135.7 | — | — | — | — | 109.0 |
| moon | main | — | — | — | — | — | 61.1 | 41.0 |
| moon | env | — | — | — | — | — | — | 21.2 |
| moon | aerial | — | — | — | — | — | — | 0.2 |

| profile | baseline total [s] | p1b total [s] | p3 total [s] | p4 total [s] | p5 total [s] | p7 total [s] | p10 total [s] |
|---|---:|---:|---:|---:|---:|---:|---:|
| earth-raster | 460 | 394 | 294 | 223 | 28 | 80 | 137 |
| earth-raster-wx | 682 | 637 | 407 | 287 | 0 | 0 | 193 |
| earth-trace | 315 | 276 | 0 | 0 | 34 | 169 | 93 |
| earth-photo | 241 | 210 | 0 | 0 | 0 | 0 | 66 |
| game-space | 170 | 143 | 0 | 0 | 23 | 41 | 51 |
| earth-only | 121 | 42 | 0 | 0 | 6 | 19 | 31 |
| kerr-jet | 114 | 8 | 0 | 0 | 2 | 0 | 19 |
| eclipse | 108 | 39 | 0 | 0 | 0 | 0 | 27 |
| general | 484 | 469 | 0 | 0 | 0 | 0 | 320 |
| moon | 0 | 0 | 0 | 0 | 0 | 61 | 62 |

`baseline`: P0, the whole module for every pipeline. `p1b`: the sources specialised as the renderer now makes them.
`p3`: the Earth-raster profile's constants; `p4`: its lean companion (`NEAR_DETAIL` off) — only the two Earth-raster profiles were rerun; `p5`: the coarse probe (`env` only); `p7`: the near body's kind (`main`, `discs`); `p10`: every profile again after P9 (`ourSegment` once in `traceLook`). Note: the profile keys gained NEAR_KIND at P7 (the earlier columns ran without it).

## kerr-mini, cold launches in the browser (Metal)

`tests/e2e/kernel-compile.e2e.test.ts`, `KC_COLD=1` (Chrome's Metal cache emptied before each case). F-35 over Tarifa in
the raster, booted on `game:artemis`. Times are from the Earth key's first compile.

| | P0 | P1 | P1b |
|---|---:|---:|---:|
| the Earth key's tracer lands | 139 s | 56 s | ~60 s (P4: raster at 42 s) |
| its raster material | 45 s | 58 s | 61 s |
| the key with surface + scenery: its tracer | 221 s | 184 s | 0 s at P3 (same pipeline) |
| all compiles settled | 277 s | 253 s | 238 s (P3: 204 s) |

On Apple, Metal already discards dead code cheaply: the source specialisation is a D3D12 win. Key 516's `main` takes
3 s on the mini either way.

## P10 — the final measurements (27/10)

**D3D12 proxy, `p10` column above.** The busy Mac inflates wall times: where the DXIL is the same as at an earlier phase
(Kerr + jet: 103 / 81 / 36 KB at P1b and P10), the time is the machine's, not the code's — `scripts/d3d12-ab.ts`
(DXC CPU time, interleaved) is the fair comparison (P9's table in PROGRESS.md). The general kernel itself shrank
(484 → 320 s); the calibration keeps P0's ratio (342 s here): ×0.93 to the RX 5700 XT machine, ×0.26 to the RTX 5070 Ti.

What a launch waits for, the scene's `main` (Tint + DXC) — and that estimate on the two Windows machines:

| scene | P0 | P10 | RX 5700 XT (est.) | RTX 5070 Ti (est.) |
|---|---:|---:|---:|---:|
| Earth, raster flight | 265 s | 35 s | ~32 s | ~9 s |
| Earth, raster, weather and aurora | 430 s | 43 s | ~40 s | ~11 s |
| Earth traced (on foot) | 234 s | 64 s | ~59 s | ~17 s |
| photo mode (the refining kernel) | 241 s | 66 s | ~61 s | ~17 s |
| the game's universe from space | 117 s | 30 s | ~28 s | ~8 s |
| the Moon | 98 s (P7) | 41 s | ~38 s | ~11 s |
| Kerr + jet | 43 s | 2–8 s | seconds | seconds |
| the general kernel (no longer at start) | 249 + 92 s | 178 + 32 s | — | — |

**kerr-mini (Metal), `kernel-compile`, F-35 over Tarifa booted on `game:artemis`** (times from the Earth key's first
compile; cold: `KC_COLD=1`, the system's Metal cache emptied, a fresh Chrome profile; again: `KC_WARM=1`, the same case
launched a second time on the same Chrome profile — a returning player):

| | P0 | P8 | P9 | P10 cold | P10 again |
|---|---:|---:|---:|---:|---:|
| Earth raster: first image | 134 s | 31 s | 24 s | 19–25 s | **3.8 s** |
| Earth raster: all settled | 276 s | 73 s | 47 s | 42–64 s | **10 s** |
| Earth raster: compile in all | 443 s | 122 s | 75 s | 68–91 s | 17 s (0 cold) |
| Earth traced: first trace / settled | — | — | — | 18 / 65 s | 3.1 / 24 s |
| the Moon: settled | — | — | 7.9 s | 7.9 s | 3.7 s |
| the wormhole: settled | — | — | 8.7 s | 8.6 s | — |
| Kerr: settled | — | — | 3.2 s | 3.1 s | — |

A cached pipeline still takes 2–4.5 s on the mini (the Metal library loaded from Chrome's cache). The Earth traced's
second launch compiled one key the first had not met (67113952, the scenery not in yet: 14 s) — the load's timing.

**The earlier "warm" figures were not a returning player's.** Each e2e Chrome had its own fresh profile, removed on
close: Chrome's shader cache, which lives in the profile, was always empty; a second run only met the system's Metal
cache, which kept some pipelines and not others (the Earth's `main` and `env`, the Moon's `main` compiled again in full).
`App.boot({ profile })` now keeps a profile; `KC_WARM=1` uses it.

**Frame cost, `perf-suite` on kerr-mini, before the plan (`85a1b645`, A) against P9 (`ccf68415`, B)**, A B B A, the
mean of each side's two runs, 60 profiled frames, realtime subsampling ×4, full screen ([perf-p10.txt](perf-p10.txt)):

| scene | trace A [ms] | trace B [ms] | frame A [ms] | frame B [ms] |
|---|---:|---:|---:|---:|
| Interstellar, along the disk | 101.3 | 97.7 | 117.0 | 116.0 |
| Kerr a=0.94, near edge-on | 10.8 | 10.9 | 20.4 | 20.4 |
| volumetric disk + jet | 75.3 | 74.2 | 90.2 | 92.6 |
| Miller, Gargantua over the sea | 122.7 | 123.0 | 157.7 | 157.1 |
| Saturn, backlit | 56.0 | **45.3** | 76.0 | **62.2** |
| the Moon's plains | 67.5 | 62.7 | 93.2 | 83.5 |
| Yosemite, Tunnel View | 9.8 | **3.8** | 48.2 | 41.5 |
| flight, the Alps, cockpit | 7.2 | 5.8 | 29.8* | 38.8 |
| flight, Tarifa, cockpit | 8.2 | 5.8 | 42.4 | 43.2 |

\* the Alps' A frames: 39.1 and 20.5 ms — the second an outlier; B 38.8 both times.

No scene's frame got slower; the trace pass is the same or cheaper everywhere (smaller kernels, fewer registers). In the
flights the trace is 6 ms of a 40 ms frame: the frame is the raster's and the scenery's, not the tracer's. The time to a
measured frame in the suite fell with the compiles (Tarifa's test 176 → 29 s, Yosemite's 179 → 64 s).

## Windows, measured — kerr-pc (RTX 5070 Ti, Ryzen 9 5950X, Chrome 156, D3D12 + DXC) — 28/10

`kernel-compile` on the lab's PC (`--host kerr-pc`, full screen), `KC_WARM=1`: each case launched twice on one Chrome
profile, the second closed by `Browser.close` (`App.quit()` — Windows' `taskkill /F` otherwise ends Chrome before it
writes its caches). Commit 511285b1 (P10's kernels). Logs: [win-p10.txt](win-p10.txt).

| | first launch | again (same profile) | again, `--disable-gpu-sandbox` |
|---|---:|---:|---:|
| Earth raster: first image (the scene's `main`) | 118–151 s | 116 s | 58–60 s |
| Earth raster: all settled | 408–526 s | 406 s | 223 s |
| the Moon: settled (`main` / `env`) | 74–90 s (127–157 / 76–91 s) | 72–86 s | 33 s (68 / 35 s) |
| the wormhole: settled | 69–79 s | 68–79 s | 32 s |
| Kerr: settled | 6.3 s (13.4 s `main`) | 3.0 s (0.3 s) | — |

**The proxy was 3.4 × too optimistic.** The WGSL and constants the game handed Chrome on the PC, captured in the page
(`createShaderModule` / `createComputePipelineAsync` wrapped), compiled here by the proxy's Tint + DXC:

| pipeline | WGSL | DXIL | proxy here (M1 Max, DXC CPU) | on the PC (in Chrome) |
|---|---:|---:|---:|---:|
| Earth raster `main` (key 1677722336) | 243 KB | 920 KB | 33.6 s | 119.5 s |
| its `env` | 234 KB | 927 KB | 24.2 s | 83.6 s |
| `shade` | 217 KB | 1285 KB | 51.0 s | 143.5 s |
| `discs` (DISC_ONLY) | 174 KB | 526 KB | 15.7 s | 48.1 s |
| `shadeWater` | 94 KB | 315 KB | 2.7 s | 15.0 s |
| `shadeLite` | 99 KB | 151 KB | 1.3 s | 4.5 s |

Same source, so the gap is the machine's: roughly half the driver's own compile (DXIL → NVIDIA's code: what
`--disable-gpu-sandbox` takes off a second launch — the sandboxed GPU process never writes NVIDIA's DXCache, nothing
was written there during the runs), half Chrome's DXC being slower than the Mac's (~2 × on the same source).

**A returning player gets nothing from Chrome's shader cache on Windows** for the big kernels: with the sandbox, the
second launch compiles everything again (only Kerr's, small, come back cached); without it, only the driver's part goes.
Dawn's blob cache did not hit for any of the Earth's pipelines, the small ones included (`clouds` 2.5 → 1.1 s, the
driver's share) — why is open (Chrome's Dawn cache size, its eviction, the key?). On the Mac the same relaunch gives
the Earth in 3.8 s.

Levers, in order:
1. **(done, below)** **The raster's first image waits for the tracer's `main`** ("raster 120 s" a few seconds after "first trace"):
   `shadeLite` is ready in 4.5 s. A ground drawn before the sky kernel (a plain sky until it comes) would bring the
   Earth's first image on Windows from ~2 min to seconds.
2. **(P11, below)** Smaller kernels still: the DXIL of `main`, `env`, `shade` is ~1 MB each; every KB counts double on Windows (DXC and
   the driver). The third `ourSegment` copy (todo.md) is in `main`/`env` of every game kernel.
3. Why Dawn's cache misses on Windows: a Chrome-side question (a minimal page with one ~1 MB-DXIL pipeline, launched
   twice, would tell size from key).

**Lever 1 done (28/10): the waiting sky.** `shadeLite` and a new small kernel, `skyFill` (the clear air along the ray, the
day map's Earth past the rings: 21 KB of DXIL, 0.1 s of DXC here), compiled before `main` in the Earth-raster cascade;
while `main` compiles they draw the image (`renderer.skyFillOn`, `skyWaiting`). On kerr-pc, the F-35's launch: the Earth
on screen at **7.5 s** (the first poll) instead of 122 s; `main` landed at 125 s and took over (clouds, the Sun's disc,
stars come with it). [skyfill-waiting-pc.jpg](skyfill-waiting-pc.jpg) (waiting, 8 s) — [skyfill-main-pc.jpg](skyfill-main-pc.jpg)
(after `main`).

**Lever 2, P11 (28/10): the other universe's hole out, `shade` without the relief's noise.** kerr-pc, the F-35's launch,
first launch (`kernel-compile`):

| pipeline | P10 | P11 |
|---|---:|---:|
| Earth raster `main` | 116–151 s | 72 s |
| its `env` | 82–107 s | 42 s |
| `shade` | 140–176 s | 60 s |
| `discs` | 46–62 s | 21 s |
| the orbit's `main` / `env` (before the flight) | 114 / 85 s | 76 / 40 s |
| all settled | 408–526 s | 208–220 s |

Proxy (M1 Max): `main` 33.5 → 20 s, `env` 24 → 13 s, `shade` 53 → 18.5 s, `discs` 16 → 8.5 s (DXIL 3.7 → 2.1 MB).

**The waiting sky's clouds and Sun (28/10).** `skyFill` draws the Sun's disc (its true size, the rim antialiased) and the
cloud pass's clouds before it; the clouds' kernel (2.5 s on the PC) compiled with the material, before `main`. kerr-pc,
18:30 UTC looking west: [skyfill-clouds-sun-pc.jpg](skyfill-clouds-sun-pc.jpg) (~30 s after the launch, `main` still compiling).

## Why Chrome's cache gives nothing back on Windows (kerr-pc, 28/10)

- **The WGSL is the same from one launch to the next**: every pipeline's source and constants hashed in the page, two
  launches on one profile — identical. The key is not the cause.
- **Chrome's own limit, per entry.** A bare page (no game), the game's kernels alone, two launches on one profile
  (P10 sources, DXIL from the proxy):

  | kernel | DXIL | first | again |
  |---|---:|---:|---:|
  | `clouds` | 91 KB | 1.9 s | 0.02 s |
  | `shadeLite` | 151 KB | 3.7 s | 0.03 s |
  | `shadeWater` | 315 KB | 11 s | 6.4 s |
  | `discs` | 526 KB | 36 s | 15 s |
  | `main` | 920 KB | 80 s | 79 s |

  Small kernels come back whole (DXC and the driver skipped: Dawn keeps the pipeline); middle ones half (the DXIL kept, the
  driver's compile redone); the 920 KB `main` not at all. P11's sizes, the same bare page: `discs` 16.6 → **0.05 s**,
  `env` 35 → 13 s, `main` 50 → 26 s — the DXIL now kept, the driver's part left.
- **In the game, the cache's total.** The game's own relaunch (`KC_WARM=1`, P11) still gained nothing: its pipelines —
  the tracer's, the post's, the raster's, the craft's — overflow Chrome's WebGPU cache (`DawnWebGPUCache`, ~10 MB on disk
  after a launch), and a least-recently-used cache asked in the same order every launch then keeps none of what is asked
  next. `--gpu-disk-cache-size-kb=204800` changed nothing (it does not size that cache).
- So: what the page can still do is make its whole set smaller than that cache (or ask for less at the start); the rest
  is Chrome's (its cache's size and entry limit for WebGPU on Windows, and the GPU sandbox that keeps NVIDIA's own cache
  from being written).

## EW2 — the Dneg run's own `ourSegment` (16/12/2026, kerr-mini)

PLAN-REGLAGES-MACHINES E (modest Windows PCs). EW0's census (`d3d12-proxy-2026-12-16.json`, kerr-mini, Dawn `chromium/8154`)
read the traced kernels as ×2.5–12 heavier than at P10. **Most of that was the machine, not the code.**

- **The machine factor is not ×1.3–1.5 on the big kernels.** P10's own source (`9311d813c`), compiled on kerr-mini by a
  DXC built from Dawn 8078 — P10's toolchain (`HOME=~/ew2-dawn8078 BRANCH=8078 sh scripts/setup-d3d12-proxy.sh`) —:
  `game-space main` **81 s** (DXIL 905 KB, the same as P10's), against **28 s** on the M1 Max on 27/10. Dawn 8154's DXC: 76 s.
  So ×2.7–2.9 between the two Macs on a 1 MB DXIL (×1.3–1.5 was kerr-jet's small kernels; both Macs are M1 cores, the big
  compile's memory traffic is the likely difference — not established). The toolchain itself changed nothing (8078 ≥ 8154).
- **What the code added since P10, same machine, same DXC** (CPU seconds, serial; runs beside another job ±15 %):
  `game-space main` 76 (27/10) → 92 (28/10) → 94 (30/10) → 113 (2/11) → **147 (4/11)**, then flat to 147 (16/12): ×1.9, spread
  over PLAN-PLANETES-AAA (Mars, Titan, Venus, the moons, the giants) and T7/Q5 (the sea, the air's tables), no single commit.
  The inlined size grew 49k → 56k lines (+13 %), the loops in it 682 → 818: DXC grows faster than the code.
- **Where DXC spends it** (`dxc -ftime-report`, `game-space main`, HEAD): loop passes ~85 % — loop unrolling 81 s (two
  passes), induction-variable simplification 53 s, LCSSA 15 s, dead-loop deletion 10 s — each a cost per loop of the one giant
  function. Tried and dropped (`d3d12-ab.ts`, `game-space main`): every small constant loop given a runtime bound (no unroll)
  **+28 %**; the same loops written out **+56 %** (DXIL 1107 → 1381 KB). The lever is the function's size.
- **The cut: `ourSegment` once.** P9 left its second copy inside `dnegTrace`'s integration (21.7k inlined lines, 39 % of
  `game-space main`). Ceiling first (that call emptied): `game-space main` 150 → 51 s, `env` 79 → 57 s, `moon main` 310 → 160 s.
  Then `dnegTrace` split into `dnegStart` + `dnegRun` (its state in a `DnegRun`): the run pauses when a straight piece on our
  side is ready, `traceLook` looks at our bodies at its one call site (piece 3), the run resumes the same step.
  `tests/kernel-budget.test.ts` keeps one copy per kernel (witness: the old call site put back is seen, 2 copies).

**D3D12 proxy, DXC wall seconds, kerr-mini, Dawn 8154, `--specialise`** — EW0 (07:55 UTC) → EW2
(`d3d12-proxy-2026-12-16-ew2.json` and `-ew2-general.json`, run `20261216-102237-ew2-proxy-after`). Unchanged code as a control: `earth-only` and
`eclipse` (no hole: no Dneg run) −11 … +3 % with the same DXIL — the noise.

| profile | pipeline | EW0 [s] | EW2 [s] | | DXIL KB |
|---|---|---:|---:|---:|---|
| game-space | `main` | 161 | 52 | −68 % | 1107 → 720 |
| game-space | `env` | 86 | 45 | −47 % | 1165 → 900 |
| moon | `main` | 317 | 164 | −48 % | 1600 → 1217 |
| moons | `main` | 367 | 181 | −51 % | 1699 → 1311 |
| mars | `main` | 472 | 228 | −52 % | 1772 → 1359 |
| titan | `main` | 494 | 266 | −46 % | 1644 → 1255 |
| venus | `main` | 508 | 273 | −46 % | 1732 → 1350 |
| (all game worlds) | `env` | 82–86 | 45–58 | −33 … −47 % | 1165 → 900 |
| earth-photo | `main` | 486 | 347 | −29 % | 1704 → 1528 |
| general (on demand) | `main` | 3010 | 1568 | −48 % | 3684 → 2915 |
| general | `env` / `lut` | 161 / 1132 | 84 / 543 | −48 / −52 % | 1513 → 1142 / 3261 → 2498 |
| earth-trace | `main` / `env` | 298 / 58 | 269 / 47 | noise | same DXIL |
| earth-raster | `main` / `env` | 61 / 39 | 62 / 39 | 0 | same DXIL |
| earth-only, eclipse | `main` / `env` | 77, 66 / 17, 16 | 70, 61 / 15, 16 | control | same DXIL |

(The Earth's kernels keep the same DXIL to the byte count — the second copy apparently already folded away there by DXC;
not established. The traced Earth's 269–347 s are another task: no traced mode at the surface since 15/12.) Inlined lines
(`wgsl-inline-size.ts`): `game-space main` 55.7k → 34.0k, `moon main` 78.7k → 57.2k, `mars main` 89.0k → 66.7k, worlds' `env`
52.2k → 40.3k, `general main` 154.7k → 119.3k.

**The image.** `kernel-golden` (HEAD recorded, this change compared, same Mac, M1 Max): Interstellar's wormhole, the
strong-lensing wormhole, the departure near Saturn, Kerr a=0.94: **0 values off**; our Milky Way from Gargantua's side 28
values off (A/A on HEAD alone: 26) ; the Moon's plains 1 685 (1.8 %, worst 6 — A/A on HEAD alone: 36 154, worst 145: the scene
does not reload the same). **On Metal the trace pass got faster**: `trace-ab` (M1 Max, 2 runs alternated, frozen views) the
wormhole scenes −29 to −31 % (Interstellar's wormhole 27.8 → 19.7 ms), Saturn backlit +0.6 % (noise).

## EW2, second lot — what the near body cannot be, out of its kernels (16/12/2026, kerr-mini)

After the first lot the near worlds' `main` stayed the longest (Moon 164 s, moons 181, Mars 228, Titan 266, Venus 273). The
inlined call trees (`wgsl-inline-size.ts <profile> main`, and a tree printer over `InlineModel`) said why:

- **Mars, Titan, Venus: the Earth's ground twice.** `earthNear` (the near world with air) calls `earthLook`, whose ground is
  `earthGround` (the Earth's own: imagery, scenery, `earthTerrainShadow`'s marches — 13.1k inlined lines) when `s.earth`, else
  `otherGround`; `ourSegment` calls `earthLookFar`, with its own copy. `s.earth` is a runtime test (`isEarth(k) && earthOn()`),
  so the specialiser kept the first copy — yet `earthNear`'s body there is the near one, and with `NEAR_KIND` 2, 5 or 6 it is
  never the Earth (1). 13.1k of 66.7–69.5k lines, a fifth of `main`.
- **The moons (NEAR_KIND 7): Gargantua's worlds.** `shadeNear` and `reliefBase` carry Miller's waves, Mann's ice and crevasses,
  Edmunds's relief and PBR branch, the light-probe lighting of Gargantua's worlds and a star's surface. The moons' kernel
  (Io, Europa, Ganymede, Enceladus) can meet none of them: their surface code is 4 and over (drawn from a map), they are lit by
  the Sun (`near3.w` 0), they are no star. `reliefBase` alone is inlined 5–7 times per kernel.
- **The Moon (3)** shares its kernel with Gargantua's worlds and the Sun (all airless, `nearKindOf`): nothing of it is dead
  there. Its `main` is `nearMarch` + `shadeNear` (23k) over the space kernel's 34k — DXC's cost grows faster than the size.

**The cut** (`trace.wgsl`): `earthLook`'s Earth ground behind `NEAR_KIND != 2u && NEAR_KIND != 5u && NEAR_KIND != 6u && s.earth`;
`gargantuaNear()` (`NEAR_KIND` not 1, 2, 5, 6, 7 — the specialiser folds the helper) before `reliefBase`'s Mann/Edmunds/Miller
branches, `shadeNear`'s star and Edmunds branches, and the light-probe lighting, moved whole into `shadeNearProbe(look, hit, n0)`
(one call site). The specialised sources (`specialiseWgsl`, realtime and quality `main`) differ from HEAD's only by branches
removed (`if (false) {}`): moons −481 lines, Mars −202, Titan/Venus −198; the Moon's and the space kernel's are the same code.
Inlined `main`: moons 57.9k → 42.3k, Mars 66.7k → 47.6k, Titan 69.5k → 49.2k, Venus 69.4k → 49.1k (`shadeLite` 37–42k → 18–22k,
but see below). `tests/kernel-budget.test.ts`: `earthGround` at most once in each camera kernel (`main`, `discs`, `shade`,
`shadeLite`; `env` and the general kernel keep both — their near body's kind is not in their constants) and none of
`shadeNearProbe`, `edmundsRelief`, `mannCrevasse`, `millerWave` in the moons', Mars's, Titan's, Venus's `main`/`shadeLite`
(positive witnesses: the old branches put back are seen — Mars 2 copies, moons' `edmundsRelief` > 0; negative: the current
source passes); budgets tightened (moons `main` 64k → 47k, Mars 74k → 53k, Titan/Venus 77k → 55k).

**D3D12 proxy, DXC wall seconds, kerr-mini, Dawn 8154, `--specialise`** — EW2 first lot (10:03 UTC, `…-ew2.json`) → second lot
(`d3d12-proxy-2026-12-16-ew2b.json`, run `20261216-115221-ew2b-proxy-after`, 11:12 UTC). Controls with the same DXIL: −22 … +18 %
(the noise of a wall clock on the mini).

| profile | pipeline | lot 1 [s] | lot 2 [s] | | DXIL KB |
|---|---|---:|---:|---:|---|
| moons | `main` | 181 | **84** | −54 % | 1311 → 937 |
| mars | `main` | 228 | **110** | −52 % | 1359 → 1035 |
| titan | `main` | 266 | **115** | −57 % | 1255 → 953 |
| venus | `main` | 273 | **118** | −57 % | 1350 → 996 |
| moon | `main` | 164 | 164 | control | same 1217 |
| game-space | `main` / `env` | 52 / 45 | 52 / 54 | control | same |
| (worlds) | `env` | 45–58 | 45–57 | control | same 900 |
| earth-raster | `main` / `env` | 62 / 39 | 50 / 32 | control | same |
| earth-only | `main` / `env` | 70 / 15 | 69 / 15 | control | same |

A/B in one run (`d3d12-ab.ts`, CPU seconds, HEAD's `trace.wgsl` against this lot's, run `20261216-121225-ew2b-ab`): moons
`main` 178.9 → 84.5 s, Mars 225.9 → 109.3 s, the Moon 167.2 → 163.6 s (same DXIL: the noise). (The worlds' `shadeLite` is 2 KB
of DXIL at the proxy: their keys lack `FEATURE_TERRAIN_RASTER`, the entry returns at once — the inline model, which leaves a
top-level `||` alone, counts its body.)

**The image.** `kernel-golden` (M1 Max, headless, quality kernels at 192×120, 4 spp, values of 92 160 off by more than a level):
HEAD recorded and reloaded twice, this lot reloaded once on all seven views, Titan and Venus twice, Mann and Edmunds three times.
The reload is not deterministic on most views — between loads of HEAD alone: Mars 51 834–67 530 (worst 255), Europa
10 749–38 450, the Moon 17 041–36 310, Mann 47 275–50 584, Edmunds 56 126–61 096; Titan 15–35, Venus 65–104. Between loads of
this lot alone: Mann 50 307–58 166, Edmunds 35 666–62 541, Titan 2 259 (worst 69), Venus 97. This lot against HEAD: Mars
23 744–67 727, Europa 10 224–38 969, the Moon 24 815–34 602, Mann 42 844–58 257, Edmunds 3 694–63 063, Venus 9–94 — inside the
spread of the same code; Titan 496 (worst 5) for one load, 2 061–2 070 (worst 69, sparse dots on the ground) for the other, as
far from this lot's own other load: Titan's reload has a second state that HEAD's three loads did not happen to meet (the two
half-cuts alone, loaded once each, land there too). With the specialised sources' identity (dead branches only), no image change
is expected; none distinguishable from the reload is seen. **Metal** (`trace-ab`, M1 Max, 2 runs alternated, after a first run whose new build
compiled its kernels during the measure): the Moon 0.77 → 0.77 ms, Europa 2.86 → 2.99 (runs 2.9, 2.9 | 2.7, 3.3); Mars, Titan,
Venus bimodal on **both** builds (Titan ref 1.9–4.0, new 1.8–3.9; Venus ref 1.9–4.0, new 1.8–4.4; Mars 1.7–2.3 warm, a 9–13 ms
run on either build while something compiled) — not worse, no gain claimed.

## EW2, third lot — the Moon apart from Gargantua's worlds (16/12/2026, kerr-mini; Sam's D34)

After the second lot the Moon's `main` (164 s) was the longest of the worlds: its kind (3, airless) was also Gargantua's worlds'
and the Sun's, so `gargantuaNear()` was true in its kernel and nothing of Miller, Mann, Edmunds, the light-probe lighting or a
star's surface was dead there. Sam (D34): « Oui, séparer la Lune » — one more key bit, one more kernel, the keys change.

**The key** (`tracer-kernels.ts`, `kernel-key.ts`): `NEAR_KIND` 4 bits at 25–28 (3 at 26–28 before), the tune 5 bits at 20–24
(6 at 20–25: tunings 1–31, a debug lever). Every key with a near kind changes value (the browser's shader cache keys on the
specialised source: only the Moon's kernel is new). `nearKindOf` (now in `scene-bodies.ts`, pure): **8** an airless world of
ours drawn from its map — Mercury, Ceres, the Moon, Phobos, Deimos, Callisto, Mimas, Tethys, Dione, Rhea; **3** the others
without air — Gargantua's worlds, a star (the Sun included), and Iapetus, Triton, Charon (no map yet: their surface code 1–2 is
Mann's or Edmunds's, which only 3's kernel draws). `trace.wgsl`: every test that names 3 names 8 too (`NEAR_KIND != 3u && NEAR_KIND
!= 8u`, `… || NEAR_KIND == 8u`), `gargantuaNear()` excludes 8. The calibration (B4) keeps its keys under `bh.kernelKeys.v2`; a v1
store is read once through `migrateKeyV1` (the old kind 3 dropped: the Moon's or Gargantua's, not told; a tune over 31 dropped).

**Proofs, static.** (1) The kinds 0–7 unchanged: 384 specialised sources (4 keys × kinds 0–7 × `main`, `discs`, `shadeLite`,
`shadeLiteFinish`, `shadeLiteLight`, `shade` × realtime/quality) of this lot and of HEAD's `trace.wgsl` identical once the added
`8` terms are taken out (a one-off script, not kept: HEAD moves). (2) `tests/near-kind.test.ts`: kind 8's specialised source
(`main`, `discs`, `shadeLite`, the game's key and the body raster's) is exactly kind 3's with `gargantuaNear()` false — witness: one
airless test that forgets the 8 is seen; each body of the game's universe and its kind. (3) `tests/kernel-budget.test.ts`: none of
`shadeNearProbe`, `edmundsRelief`, `mannCrevasse`, `millerWave` in the Moon's `main`/`shadeLite`, all in `gargantua-worlds`
(positive witness: `gargantuaNear()` without the 8 puts them back in the Moon's). Inlined: Moon `main` 57.2k → 41.6k, `discs`
40.9k → 25.3k, `shadeLite` 27.6k → 14.4k; budgets `moon main` 63k → 46k, `shadeLite` 28k → 16k; `gargantua-worlds` takes the
Moon's former budgets.

**D3D12 proxy, DXC wall seconds, kerr-mini, Dawn 8154, `--specialise`, one run** (`d3d12-proxy-2026-12-16-ew2c.json`, run
`20261216-162256-ew2c-d34-proxy`). `gargantua-worlds` is the Moon's key before the lot (kind 3, the same source to the folded
terms): the before and the after in the same run.

| profile | pipeline | kind 3 (before) [s] | kind 8 (after) [s] | | DXIL KB |
|---|---|---:|---:|---:|---|
| moon | `main` | 162.9 | **81.3** | −50 % | 1217 → 858 |
| moon | `env` | 44.8 | 50.6 | same DXIL (noise) | 900 |
| moon | `shadeLite` | 2.0 | 0.7 | (2 KB DXIL: the key lacks the raster's bits) | 2 |
| moons (control) | `main` / `env` | 84 / 45 (lot 2) | 84.1 / 45.8 | control | 937 / 900 |

(The `moon` profile is the game's key without the body raster's bits — 29, 30 —, as in EW0 and the earlier lots; the Moon at its
surface in the game has them: its `main` then lean, its `shadeLite` whole — not measured at the proxy.)

**The image.** `kernel-golden` (M1 Max, headless; HEAD recorded, HEAD reloaded — A/A —, this lot reloaded), values of 92 160 off by
more than a level: the Moon A/A 32 873 (worst 10) / lot 32 559 (worst 156); Mercury 19 699 (8) / 21 738 (47); Mann 41 010 (121) /
48 315 (94); Edmunds 60 013 (155) / 61 406 (156); Miller 39 292 (49) / 38 199 (48); Kerr 2 (4) / 4 (4). The same page, the near
kinds off (the general paths) against on (`kernel-equivalence`, `KE_FLAG=nearKinds`), HEAD / lot: the Moon 22 585 (9) / 28 129 (4),
Mercury 15 668 (111) / 37 078 (5), Mann 19 961 (26) / 65 232 (64), Edmunds 60 217 (8) / 60 109 (10). Both inside the spread of the
same code; with the sources' identity above, no change is expected and none is distinguishable.

**Metal** (`trace-ab`, M1 Max, HEAD's build against this lot's, 2 runs alternated, twice): the Moon's `trace` 0.94 → 0.84 ms and
0.96 → 0.84 (runs 0.93, 0.95 | 0.84, 0.84 and 0.95, 0.98 | 0.84, 0.85), Mercury 0.77 → 0.69 (0.75, 0.78 | 0.69, 0.69) — −10 to
−13 %, the four runs apart; Edmunds 0.08 → 0.08; Mann (its kernel the same source) 1.21 → 1.61 in the first pair (ref 1.09, 1.33),
1.61 → 1.60 in the second: bimodal on HEAD itself, as Mars was. The probes' sum rose on the Moon and Mercury in `trace-ab`
(0.78 → 1.05–1.21 ms); timed pass by pass on the Moon (`ship probe: trace`, `SH`, `GGX`, `mips`, two loads of each build) it is
0.39 / 0.24 / 0.14 / 0.03 ms on both builds but one load of the new one (mips 0.85, GGX 0.72, 231 frames of 450: the machine
busy) — the noise, not the lot (the probe's kernel, `env`, has no near kind: the same source).

## EW2, fourth lot — the Earth (22/12/2026, kerr-mini; louis-pc measured the need)

**Why.** On louis-pc (RTX 4060 Laptop, Chrome D3D12, 22/12, run `20261222-043724-kc-warm`) the Earth's raster flight settled in
544 s cold and 395 s on a relaunch: `main` 235 s, `main` under a second key 179 s, `shade` 157 s, `env` 112 s, `discs` 49 s, the
big ones recompiled at each launch (Chrome's cache keeps the small pipelines only — `compilations.md`, 22/12). Not a split into
passes: what is compiled for nothing in the Earth's kernels, out.

**The cuts** (`trace.wgsl`, `tracer-kernels.ts`, `wgsl-specialise.ts`, `renderer.ts`; every one either code dead under the key's
constants or two call sites made one, the same arguments and arithmetic):

1. **The Earth's light probe knows the Earth is near** (`envNearKind`, `tracerConstants`): `env` was compiled with `NEAR_KIND` 0
   — any near body — so it carried the airless worlds' relief (`keyRelief`), the solid near body's `planetShade`, Venus's slab,
   the far Earth's ground and clouds. It now gets 1 for the keys whose `env` is the Earth's alone (`strippedBits` ≠ 0: HAS_KERR and
   HAS_THICK already out of it). `coveringVariant` lends that `env` to no other near body's key (a planet's probe needs bit 512 and
   never was covered by it; the guard makes it explicit).
2. **The far worlds with air, the Earth near** (`earthLookFar`): `k` is never the Earth there (it is earthNear's), so its sky is
   `earthLookSkyNotEarth` — the buffered clouds or none, no `earthClouds` march (it returns the empty clouds for a non-Earth `k`).
   Two complementary `if`s, not an `else`: the specialiser drops a false branch, never the `else` of a true one.
3. **The specialiser prunes a disjunction whose every term is false** (`falseCond`, `disjuncts`): before, any `||` kept its
   block (`tests/tracer-kernels.test.ts`: all false pruned, one live term kept, the `else` kept, `f(a || b)` left alone).
4. **The scenery's code behind its bit** (`worldScenery` → `worldSceneryOn`, `sceneryShadow` → `sceneryShadowOn`): the keys without
   `HAS_SCENERY` (the Earth from orbit) carry no forest walk, windsock or scenery shadow.
5. **One call site each**: `worldSceneryOn`'s forest walk (`forestQueryFrom`, the raster path's and the ray's), the ground's march
   (`earthMarchFrom`: `earthMarchHinted` returns −4 with `HINT_FROM` for its grazing window, `earthNear` marches once), the water
   mirror's three heights (a loop), `shadeBody` in `traceLook`'s body loop (a glow's parameters stored on its turn, the body hit
   shaded on a last turn).
6. **`shade` never draws another world's ground** (`EARTH_MAPS_ON`, an override set for `shade` only): its entry returns unless the
   Earth with air and maps is the near body, so `otherGround` is out of it.

**Inlined lines (`wgsl-inline-size.ts`, HEAD `93ab6d617` → this lot)** — no pipeline of any profile grew:

| profile | `main` | `env` | `shade` | `discs` | total |
|---|---:|---:|---:|---:|---:|
| `earth-raster` | 34 990 → 27 991 (−20 %) | 46 441 → 30 289 (−35 %) | 28 089 → 23 866 (−15 %) | 23 420 → 17 936 (−23 %) | 165.5k → 132.7k |
| `earth-raster-wx` | 37 980 → 30 383 | 46 441 → 30 289 | 33 189 → 27 606 | 23 420 → 17 936 | 173.6k → 138.8k |
| `earth-orbit` (new) | 48 732 → 35 252 (−28 %) | 39 949 → 25 718 (−36 %) | | | 89.3k → 61.6k |
| `earth-trace` | 60 252 → 52 981 | 48 635 → 30 260 | | | 109.5k → 83.9k |
| `game-space` | 34 053 → 28 850 | 40 401 → 37 535 | | | 75.1k → 67.0k |
| `moon` | 41 649 → 36 571 | 40 401 → 37 535 | | | 97.8k → 89.8k |
| `kerr-jet` | 32 994 → 27 791 | 28 735 → 26 320 | | | 90.8k → 78.0k |

(The new profile `earth-orbit` is key 33555168, `game:artemis`'s start 400 km up — over the raster's ceiling: see « the second
key » below. The worlds' kernels shrink 6–15 % through the specialiser's `||` and the merged `shadeBody`.)

**D3D12 proxy, DXC wall seconds / DXIL KB, kerr-mini, Dawn 8154, `--specialise`** — HEAD three times (`…-ew2d-before-a/-b/-c.json`,
the third in the same run as the final), the first cut alone (1–2, `…-ew2d-lot1.json`), the lot (`…-ew2d-final.json`):

| profile | pipeline | HEAD (3 runs) | cuts 1–2 | lot | |
|---|---|---|---|---|---:|
| earth-raster | `main` | 49.5 / 49.8 / 48.6 s · 804 KB | 43.5 s · 767 | **40.2 s · 734** | −18 % |
| earth-raster | `shade` | 41.7 / 41.2 / 41.5 s · 914 KB | 41.9 s · 914 | **32.5 s · 782** | −22 % |
| earth-raster | `env` | 31.2 / 31.2 / 31.1 s · 749 KB | 14.1 s · 493 | **14.0 s · 493** | −55 % |
| earth-raster | `discs` | 14.2 / 14.2 / 14.2 s · 323 KB | 11.1 s · 286 | **10.9 s · 286** | −23 % |
| earth-orbit | `main` | 85.2 / 85.3 / 84.6 s · 823 KB | 80.5 s · 788 | **80.5 s · 788** | −5 % |
| earth-orbit | `env` | 28.2 / 28.9 / 34.1 s · 712 KB | 10.9 s · 463 | **10.7 s · 463** | −63 % |
| game-space | `main` / `env` | 51.5 / 44.3 s · 720 / 900 KB | | **45.0 / 46.5 s** · 668 / 853 | −13 % / noise |
| moon | `main` / `env` | 76.7 / 78.5 — 44.1 / 44.4 s · 858 / 900 KB | 79.2 / 43.9 | **64.8 / 38.9 s** · 813 / 853 | −16 % / −12 % |
| kerr-jet | `main` / `env` | 8.8 / 5.4 s · 104 / 82 KB | | **7.1 / 5.0 s** · 104 / 82 | same DXIL |

The Earth's raster flight, the four big pipelines: **136 → 98 s** of DXC at the proxy (−28 %). The proxy's ×2.9–3.9 to louis-pc
(`compilations.md`, 22/12) would make it ≈ 5–6 min → ≈ 4 min of compiles — **an estimate, not measured on Windows**. `earth-orbit
main` keeps 80 s for 28 % fewer lines: its DXIL lost 35 KB only; DXC's time is in its loops (the traced ground: `earthNear`'s
march, `earthTerrainShadow`, `earthDetail` inlined 11 times), which none of these cuts touch. `--equiv` on `kerr-jet main` (whole
module against specialised source): 15 643 / 15 642 DXIL lines, the same on HEAD (pre-existing, not this lot).

**The image** (`kernel-golden`, M1 Max, headed, offline quality kernel at 192×120 — the traced path: the raster's `shade` is not in
it; `scripts/ab-commit.ts 93ab6d617`, HEAD recorded then reloaded): values of 92 160 off by more than a level.

| view | HEAD reloaded (A/A) | this lot |
|---|---|---|
| Kerr a=0.94 | 2 | 4 |
| wormhole to Gargantua | 0 | 0 |
| Earth, full Moon over the Andes | 4 033 · 1 · 19 | 4 223 · 1 · 0 |
| Earth, low orbit over the Amazon (key 33555168) | 26 523 · 22 426 · 26 126 | 64 121 · 29 611 · 56 704 |
| Mars, blue sunset | 51 507 | 6 955 |
| Moon, afternoon on the plains | 19 146 · 34 568 · 36 357 | 32 744 · 36 839 · 36 794 |

The Amazon's spread is the reload's: two loads of HEAD differ by 53 479 values (mean signed −0.3 levels), HEAD against the lot
18 327–62 013 (mean signed −0.4 … +1.2) — no pattern, no bias beyond A/A. The Moon is bimodal on HEAD itself (+6.8 levels between
its two HEAD loads; the lot's loads sit with the other HEAD one, 14 348–23 047 off, zero mean).

**The raster's live image** (the kernels `kernel-golden` does not draw: `shade`, the raster's `main`, `discs`): a one-off probe
(not kept), HEAD's build and this lot's served side by side (`ab-commit.ts`), each raster view loaded A B B A on a fresh page,
settled (tiles, maps, kernel) then frozen, 90 frames, the displayed image exported (`exportPNG`, 1800×1169), M1 Max, headed.
Pixels off by more than a level:

| view (key) | A/A | B/B | A/B (four pairs) |
|---|---:|---:|---|
| Saint-Jean-de-Valériscle (1644180192, scenery) | 267 048 | 269 654 | 155 457 – 274 724 |
| Mont Blanc from the Lac Blanc (1644176096) | 1 931 059 | 1 989 712 | 1 814 071 – 2 349 119 |
| sunset over the Andes (1644176096) | 3 588 725 | 4 094 684 | 3 208 126 – 3 983 398 |

The live image moves between two loads of the same build (the temporal history, the scenery's fade, the water); the lot's pairs
sit inside that spread, their mean signed difference as small as A/A's. Weaker than `kernel-golden` (no fixed seeds): it shows no
systematic change, not bit identity.

**Metal** (`trace-ab`, M1 Max, HEAD's build against this lot's, 2 runs alternated, thermal pressure Moderate → Heavy over the run;
`trace` + LUT, ms): Interstellar's close pass 24.82 → 24.45 (−1.5 %), Kerr 9.65 → 9.55 (−1.1 %), Moon 0.85 → 0.86, Saturn 3.41 → 3.49
(+2.4 %), Saint-Jean 3.33 → 3.37, Mont Blanc 1.53 → 1.53, Amazon orbit 5.79 → 5.47 (−5.5 %), Andes sunset 4.36 → 4.29. A one-run
A/A right after (HEAD against HEAD, the machine Heavy): −27 … +32 % — the second run only reads the noise. No loss shown; no gain
claimed. The probes' column (`env`, a median over frames where it is not always dispatched) swings 0.0–1.4 ms on the same build; it
is not read. `trace-ab` now also sums the raster's `earth shade (raster)` / `earth raster: left pixels` (0.05 ms on both builds in
these views: `shade` only draws the marked pixels there) — a negative witness (A/A equal), no positive one yet: not a figure to
use.

**The second key** (lever 4 of the brief). louis-pc compiled `main` under 33555168, then 1644167904; the Intel iGPU run
(`20261222-152814-igpu`) under a third, 1644176096 (+SCENERY 8192). (1) **33555168 is `game:artemis`'s own key** — GAME 736 |
NEAR_EARTH, no raster bit: the preset stands 400 km up, over the raster's 100 km ceiling. `kernel-compile` boots the Earth's case
with `scene=game:artemis` and then `flyAt(36.08, −5.6, 700 m)`: the boot's kernel compiles first (from ≈ 13 s), then the raster's.
For a player starting Artemis II in orbit and coming down it is real; for "a flight from the title" it is the test's boot. (2)
**The third is not a compile**: 1644167904 started at 178.8 s and lasted 164 s, 1644176096 started at 238.8 s and lasted 104 s —
both end at 342.8 s: the second key's constants are the first's (the scenery bit does not change `main`'s constants under the
raster profile), it awaited the same promise (`pipelineMemo`), and `compileReport()` counts it as a cold compile of 104 s
(`cached: c.seconds < 5`). On NVIDIA the same wait showed 0.0 s. Not changed here: two proposals below.

**What remains, with numbers (proposals, nothing done):**

- **The relaunch on Windows.** louis-pc's profile cache held no entry over 696 KB (`compilations.md`, 22/12) while the big Earth
  pipelines' DXIL was 749–914 KB at the proxy. After this lot `env` is 493 KB and `discs` 286 KB at the proxy; `main` 734 KB and
  `shade` 782 KB stay over. Whether `env` is now kept across launches is to measure on louis-pc (the proxy's DXIL is not Chrome's
  blob; the 696 KB is one profile's largest entry, not a known limit).
- **The Earth from orbit (`earth-orbit main`, 80 s at the proxy).** Its time is the traced ground's loops. Same kind of cuts, not
  done: `earthHeightStepG`'s two `earthDetail` calls (tiles / no tiles) made one — 4 copies × 977 lines; `earthTerrainShadow`'s three
  `earthHeightStep` sites (the bias, the map's window, the march) — 2 × 2 176; `earthMarchFrom`'s two `earthHeight` — 1 193: ≈ −9.5k of
  35k lines. Lines did not translate into DXC seconds for this kernel (−28 % lines → −5 %): to measure before claiming anything.
- **Smaller, the raster flight**: `shade`'s two `sceneryShadowOn` (windsock and ground, 1 370 lines), `env`'s second `earthClouds`
  (the key light's march without the cloud shadow map, 3 521 lines of 30k), `otherGround` twice in `main`/`env` (reachable when the
  Earth's maps are off, 1 498).
- **The second key**: (a) `kernel-compile`'s Earth case could boot at a low-flight preset (or a URL `flyAt`) so that it measures a
  flight from the title, and keep `game:artemis` + descent as its own case; (b) `compileReport()` could mark a compile that joined an
  in-flight one (`pipelineMemo`) and leave it out of `cold`, of `seconds` and of the calibration's means (B4), which today count it.
- **A split of `shade` by material** (ground / buildings / water / trees as separate passes) — not studied here; only if the
  relaunch measure on louis-pc shows the cuts above are not enough.

## 23 Dec 2026 — the Earth's shaders lighter (three lots, branch `worktree-shaders-legers`)

M1 Max, Chrome on Metal, `scripts/kernel-cold.ts earth-raster` (a random constant in each source: no cache). Seconds, mean of 2
rounds but for `shade` and `discs` (1 round, same night), before at `4c0425a47`:

| pipeline | before | after | what changed |
|---|---:|---:|---|
| shade | 10.5 | — | lot 1: compiled at every launch, never launched since J9 |
| main | 12.1 | 4.0 | lot 2: the far ground drawn by the raster (`farVs`), the relief's march and the ground's shading out (`NEAR_GROUND` 0) |
| discs | 4.1 | — | lot 2: the lean `main` draws them itself |
| env | 6.1 | 5.3 | lot 3: the key light read in the Sun's table, one copy of the clouds; Gargantua's worlds' colours out |
| shadeLiteBare | — | 1.5 | lot 3: the bare ground's material, by tiles |
| shadeLiteLightBare | — | 1.3 | lot 3: its light, by the same tiles (measured apart, 2 rounds) |
| the eleven others | 13.2 | 13.1 | witness: unchanged |
| **all** | **46.1** | **25.2** | |

Inlined lines (thousands): `main` 28 → 15, `env` 30 → 21, `shadeLite` 9.1, `shadeLiteBare` 3.2. Not measured on Windows (louis-pc
unreachable on 23 Dec): `shade` cost 112 s there, `main` 152, `env` 49, `discs` 36 on 22 Dec.
