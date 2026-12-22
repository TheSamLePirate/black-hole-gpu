# Signalement à Chromium — brouillon validé par Sam (22 déc. 2026)

À déposer sur issues.chromium.org (composant Blink>WebGPU). Pas encore déposé : l'extension Claude in Chrome n'était pas
connectée le 22 déc. au soir. Mesures : [GRAPHICS-PIPELINE §5.5](../../GRAPHICS-PIPELINE.md), carnet
[compilations.md](../reglages-machines/compilations.md).

---

**Title:** WebGPU on Windows (D3D12): large pipelines are recompiled at every launch — Dawn cache capped at 6 MB in the GPU
process, `--gpu-disk-cache-size-kb` not forwarded to it

**Chrome** 159.0.8154.108 stable · Windows 11 · NVIDIA RTX 4060 Laptop (driver 32.0.16.1078) · WebGPU backend D3D12

**Problem.** A WebGPU app with large compute pipelines (DXIL 0.3–0.8 MB each) pays the full DXC compile at **every** browser
launch (≈ 100–210 s per pipeline on this machine; ≈ 500 s for one scene). On macOS the same pipelines come back instantly on
relaunch.

**What we measured** (same profile kept between two launches; the profile's `DawnWebGPUCache` listed after each launch; the GPU
process's command line read from `Win32_Process`):

1. **Default.** Each compute pipeline stores three blobs: two of its DXIL's size and one ≈ 3× larger (e.g. 715 + 715 + 2 171 KB).
   The disk backend is created with `GetDefaultGpuDiskCacheSize()` = 6 MB, and the blockfile backend refuses entries above ≈ 1/8
   of that (≈ 768 KB). So large pipelines are never persisted: a 668 KB-DXIL pipeline is back in 0.5 s, an 853 KB one takes 97 s
   again.
2. **`--gpu-disk-cache-size-kb=524288`.** Every blob is now written to disk (30 MB for one scene), but relaunch **still** recompiles
   (125 s). The switch is absent from the GPU process's command line: `kGpuDiskCacheSizeKB` does not seem to be in
   `GpuProcessHost`'s forwarded switches. So `DawnCachingInterfaceFactory::CreateDefaultInMemoryBackend` builds
   `MemoryCache(GetDefaultGpuDiskCacheSize())` = 6 MB in the GPU process, which is all Dawn reads, and the entries loaded from disk
   at startup are evicted (LRU).
3. **`--in-process-gpu --gpu-disk-cache-size-kb=524288`.** The relaunch compiles **nothing** (≈ 98–125 s → 1 s).

**Expected.** Pipelines compiled once survive a relaunch on Windows as they do on macOS. At least the size switch should reach
the GPU process. A WebGPU-specific budget larger than 6 MB, and no 1/8 per-entry cap, would make that work by default.

**Data and probe.** https://github.com/TheSamLePirate/black-hole-gpu — measurements in
`docs/progress/kernels/chrome-cache-louis-pc-2026-12-22-*.json`, the probe in `tests/e2e/probes/kernel-compile.e2e.test.ts`
(`KC_WARM=1 KC_CACHE_DUMP=1`).

**Related.** gpuweb/gpuweb#11052 (persistent pipeline cache proposal), crbug 370343334 (Dawn/Vulkan pipeline caching). An
independent public repro reports the same missing switch: github.com/dmyoung1994/webgpu-pipeline-cache-repro.
