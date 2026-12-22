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

---

## 22 déc. au soir : trois tickets ouverts couvrent déjà le sujet

Recherche `gpu-disk-cache-size-kb` sur issues.chromium.org (Blink>WebGPU, P2, état New) :

- **576324631** — les entrées de plus de ≈ 768 KiB ne sont pas stockées (Canary 157, RTX 4060 Ti) ; demande un avertissement
  DevTools et une limite par entrée plus haute.
- **578879217** — un budget propre à WebGPU : le cache mémoire de 6 MiB ; `--enable-features=AggressiveShaderCacheLimits`
  rend les rechargements rapides.
- **576311156** — le cache par défaut ne tient que 14–20 Mo par profil.

Ce qu'ils ne disent pas et que nous avons mesuré : l'option `--gpu-disk-cache-size-kb` n'arrive pas au processus GPU (sa ligne
de commande), si bien que même avec elle, une scène de 30 Mo est recompilée ; `--in-process-gpu` le prouve (0 compilation).
Plutôt qu'un doublon, un commentaire sur **576324631** (proposé à Sam) :

> Additional data, Chrome 159.0.8154.108 stable, Windows 11, RTX 4060 Laptop, D3D12. A real app scene fills 30.3 MB of
> `DawnWebGPUCache` (175 files; three blobs per compute pipeline, e.g. 715 + 715 + 2171 KB, 771 + 771 + 2101 KB).
>
> With `--gpu-disk-cache-size-kb=524288` every blob is written to disk, yet the next launch still recompiles (an 853 KB-DXIL
> pipeline: 97 s without the switch, 125 s with it). The switch is not on the GPU process's command line (read from
> `Win32_Process`), so the GPU process's in-memory cache, which is what Dawn reads, appears to stay at
> `GetDefaultGpuDiskCacheSize()` = 6 MB and evicts what was loaded from disk. With `--in-process-gpu
> --gpu-disk-cache-size-kb=524288` the relaunch compiles nothing (≈ 98–125 s → 1 s).
>
> So a larger disk budget alone may not be enough here: the size switch (or a WebGPU budget) probably also has to reach the
> GPU process. Probe and JSON data: https://github.com/TheSamLePirate/black-hole-gpu
> (`tests/e2e/probes/kernel-compile.e2e.test.ts`, `docs/progress/kernels/chrome-cache-louis-pc-2026-12-22-*.json`).
> Related: 578879217, 576311156.

Pas encore déposé : le Chrome de Sam n'est pas connecté à issues.chromium.org (je ne saisis pas de mot de passe).

**Décision de Sam (22 déc., soir) : pas d'envoi.** Le commentaire a été rempli dans son Chrome puis annulé : trois tickets P2
décrivent déjà le défaut, un de plus n'y changerait rien. Le texte reste ici si l'on veut un jour l'ajouter.
