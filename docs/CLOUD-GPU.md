# Le jeu sur un GPU Google Cloud, joué à distance

*Ouvert le 21 décembre 2026 (UTC).* Le jeu tourne dans Chrome, en WebGPU, sur un NVIDIA L4 loué chez Google Cloud.
L'image et le son arrivent sur le Mac par **Moonlight**, et les commandes (clavier, souris, manette) repartent vers la
machine. L'outil est [`scripts/cloud-gpu.ts`](../scripts/cloud-gpu.ts). Il installe la machine avec
[`scripts/cloud-gpu/remote-setup.sh`](../scripts/cloud-gpu/remote-setup.sh).

## 1. Démarrer, jouer, arrêter

```bash
bun scripts/cloud-gpu.ts up       # crée la machine, ou la redémarre ; ouvre les ports de Moonlight à l'IP de ce Mac seule
bun scripts/cloud-gpu.ts setup    # pilote GRID, Xorg, Chrome, Sunshine (3 min 20 la première fois, mesuré le 21 déc. 2026, sans Tailscale ; puis quelques secondes)
bun scripts/cloud-gpu.ts pair     # appaire Moonlight (une fois par Mac) ; `pair 1234` avec le PIN de la fenêtre de Moonlight
bun scripts/cloud-gpu.ts tailscale # l'iPad : lien de connexion au réseau Tailscale (une fois par machine), puis l'adresse à saisir
bun scripts/cloud-gpu.ts play     # Moonlight sur l'app « Kerr », en 1080p à 60 images/s, surcouche de performance affichée
bun scripts/cloud-gpu.ts status   # état, GPU, encodeur, services
bun scripts/cloud-gpu.ts web      # tunnel SSH vers l'interface web de Sunshine (https://localhost:47990)
bun scripts/cloud-gpu.ts stop     # arrête la machine : le disque reste (≈ 5 €/mois), plus rien d'autre n'est facturé
bun scripts/cloud-gpu.ts destroy  # supprime la machine, son disque et la règle de pare-feu
```

**Se déconnecter sans quitter le jeu : Ctrl + Alt + Maj + Q dans Moonlight.** Un `play` ensuite reprend le jeu là où il
était, cache de shaders compris.

Variables : `KERR_GCP_PROJECT` (par défaut le projet de `gcloud config get-value project`), `KERR_GCP_ZONE` (`europe-west1-b`), `KERR_GCP_VM`
(`kerr-cloud`), `KERR_GCP_SPOT=0` pour une machine à la demande, `KERR_GCP_HOURS` (3 : la machine s'arrête d'elle-même
après ce délai), `KERR_GCP_IMAGE` (une image Ubuntu exacte), `KERR_CHROME=current` (`setup` prend le dernier Chrome), `KERR_URL` (l'adresse du jeu, par défaut samlepirate.org).

## 2. La machine

- **Type** : `g2-standard-8` (8 vCPU, 32 Go) avec un **`nvidia-l4-vws`**, en Belgique, en *spot* par défaut. Google peut
  la reprendre à tout moment ; elle s'arrête alors sans être effacée.
- **Le L4 « vWS » est obligatoire.** Le L4 simple et son pilote de calcul n'ont pas de Vulkan (`vkCreateInstance` est
  refusé), donc pas de WebGPU. La licence vWS est facturée à l'heure avec la machine.
- **Le pilote** : GRID 580.196.11, pris dans le dépôt de Google (`gs://nvidia-drivers-us-public/GRID/vGPU19.8/`). Il se
  compile avec `CC=gcc-12` (le noyau 6.8-gcp a été construit avec gcc 12) et `NVreg_EnableGpuFirmware=0`.
- **L'affichage** : un Xorg sans écran sur le L4 (`:0`). Le pilote donne au L4 un écran virtuel `DVI-D-0`.
  - `nvidia-xconfig --virtual=1920x1080 --metamodes="1920x1080_60 +0+0"`.
  - `UseDisplayDevice None` est refusé avec un écran virtuel.
  - Sans MetaModes, l'écran démarre en 1024×768.
- **Le jeu** : Chrome en kiosque, avec `--enable-unsafe-webgpu --enable-features=Vulkan --use-angle=vulkan
  --disable-gpu-sandbox`. Son profil est gardé dans `/home/player/.kerr-chrome`, et le cache des shaders survit d'une
  session à l'autre. En `--headless=new`, Dawn ne voit pas le L4 : il ne propose que SwiftShader, llvmpipe et ANGLE en
  mode compatibilité. Il lui faut un vrai serveur X.
- **Sunshine** v2026.914.233613 (paquet `.deb` Ubuntu 22.04 de LizardByte) :
  - capture X11, encodage NVENC (H.264, HEVC, AV1) ;
  - `system_tray = disabled`, sinon il plante sans bureau ;
  - le son passe par PulseAudio.
- **Les services** : `kerr-xorg.service` (Xorg) et `kerr-session.service` (openbox, PulseAudio, Sunshine), tous deux pour
  l'utilisateur `player`.

## 3. Sécurité

- **Les ports de Moonlight** (TCP 47984, 47989, 48010 ; UDP 47998–48000, 48010) ne sont ouverts qu'à l'**IP publique de
  ce Mac** (`/32`). Chaque `up` met la règle à jour. Si l'IP change, relancer `up`.
- **L'interface web de Sunshine (47990) n'est jamais ouverte sur Internet.** On y accède par le tunnel SSH (`web`).
  L'appairage envoie le PIN par SSH, sur le `localhost` de la machine (`scripts/cloud-gpu/sunshine-pin.py`).
- **Les identifiants de Sunshine** sont tirés au hasard et rangés dans `~/.config/kerr-cloud-gpu/sunshine-web.json`
  (droits 600). Ils ne vont jamais dans le dépôt et passent par l'entrée standard, jamais sur une ligne de commande.
- **Le quota GPU** du projet est de 1 (demandé le 21 déc. 2026 et accordé en une minute). La demande doit porter
  `--billing-project`, sinon elle passe par le projet commun de `gcloud` et reçoit une erreur 429.

## 4. Ce qui a été vu (21 déc. 2026)

| Quoi | État | Valeur |
|---|---|---|
| Adaptateur WebGPU dans Chrome (Xvfb, puis Xorg) | mesuré | `nvidia / lovelace`, `isFallbackAdapter: false` |
| Cadence en caméra libre sur Gargantua, 1280×720, pendant la préparation des shaders | mesuré (rAF, 8 × 5 s) | 56–60 images/s |
| Premier lancement à cache vide | observé | « Preparing shaders · 1 of 8 · ~9–11 min » |
| Moonlight → Sunshine : connexion, HEVC NVENC | observé (journal de Sunshine) | flux à 15 Mb/s, d'abord en 1024×768 (MetaModes corrigé ensuite) |
| GPU pendant la compilation, flux en cours | mesuré (`nvidia-smi`) | 97 % du GPU, 5 % de l'encodeur, 1,6 Go |

**Mesuré depuis (30 et 31 déc. 2026)** : flux vers l'iPad à 60 images/s, 26 ms d'aller-retour ; Kerr Bench sans l'orbite, 742 (Gargantua, Lune et Jupiter à
60 images/s ; 13 à 38 près de la Terre : le processeur limite, pas la carte) ; coût ≈ 0,70 €/h hors taxes en spot, plus la vidéo sortante (≈ 0,11 € par Gio).
**Pas mesuré** : le délai ressenti entre la commande et l'image.

## 5. Colab ne convient pas

Le L4 de Colab (unités de calcul de l'offre Google AI Pro) n'a pas de Vulkan : son conteneur n'expose le GPU qu'au
calcul (pas de `/dev/dri`, `vkCreateInstance` refusé, même avec les bibliothèques NVIDIA de la même version). WebGPU y
tombe sur le processeur et le jeu perd son GPU.

## 6. Refaire la machine de zéro

*Écrit le 31 décembre 2026, avant de supprimer le disque de la machine du 21 décembre. Tout ce qui suit a servi sur elle, mais **la suite complète, dans
cette version des scripts, n'a jamais tourné sur une machine neuve** : relire la fin de `setup` (`SETUP_OK`, quatre services `active`) la première fois.*

```bash
bun scripts/cloud-gpu.ts up          # machine neuve, règle de pare-feu à l'adresse de ce Mac (facture dès cet instant)
bun scripts/cloud-gpu.ts setup       # 3 min 20 mesurées le 21 déc. 2026, sans Tailscale : pilote, écran, Chrome, Sunshine, Tailscale
bun scripts/cloud-gpu.ts pair        # Moonlight sur ce Mac
bun scripts/cloud-gpu.ts tailscale   # l'iPad : ouvrir le lien, puis relancer la commande pour lire l'adresse
bun scripts/cloud-gpu.ts pair 1234 ipad   # le code à quatre chiffres affiché par l'iPad
bun scripts/cloud-gpu.ts stop        # à la fin de chaque séance
```

**Mesuré le 21 décembre 2026** : 47 s de la création au premier SSH, puis 3 min 20 d'installation, sans redémarrage. La version actuelle du script, avec Tailscale, n'a pas été chronométrée sur une machine neuve. **Jamais mesuré** : le premier
lancement du jeu à froid ; il annonçait 9 à 11 min de shaders, personne n'a attendu la fin. Les appairages de Moonlight viennent en plus.

| Pièce | Version de la machine d'origine | D'où elle vient, vérifié le 31 déc. 2026 |
|---|---|---|
| Machine | `g2-standard-8`, `nvidia-l4-vws` × 1, spot, `europe-west1-b`, arrêt seul après 3 h | `cloud-gpu.ts up` |
| Disque | 60 Go, `pd-balanced`, supprimé avec la machine | `cloud-gpu.ts up` |
| Image | `ubuntu-2204-jammy-v20261217`, noyau `6.8.0-1077-gcp` | encore servie, notée « dépréciée » ; par défaut, la dernière de la famille `ubuntu-2204-lts` |
| Pilote | GRID 580.196.11, compilé avec `gcc-12` | dépôt public de Google (`GRID/vGPU19.8`), md5 contrôlé |
| Chrome | 159.0.8154.112 | archive de Google, sha256 contrôlé ; s'il n'est plus servi : `KERR_CHROME=current` |
| Sunshine | 2026.914.233613 | GitHub, LizardByte, sha256 contrôlé |
| Tailscale | 1.106.6 | dépôt officiel, `jammy` ; à défaut, la dernière |
| Xorg, openbox, PulseAudio, Vulkan, outils | ceux d'Ubuntu 22.04 | dépôts d'Ubuntu, versions non figées |

**L'iPad.** Moonlight pour iPadOS n'ajoute une machine que par une adresse locale ou Tailscale (règle d'Apple). Tailscale doit être actif sur l'iPad, un seul VPN à la fois.
`kerr-tailnet-guard.service` interdit à la VM toute connexion nouvelle vers le réseau Tailscale : elle répond, elle n'appelle pas. L'adresse change avec la machine ;
l'ancienne « kerr-cloud » se retire à la main dans la console de Tailscale. Débit conseillé dans Moonlight : 10 à 15 Mb/s.

**Ce qu'une machine neuve ne retrouve pas** : les appairages de Moonlight (Mac, iPad), l'identité Tailscale, le profil de Chrome (partie sauvegardée, réglages du jeu) et ses caches.
Les identifiants de Sunshine restent sur le Mac (§3) et sont remis par `setup`.

**Pas vérifié** : la suite complète sur une machine neuve ; `cloud-gpu.ts tailscale` sous cette forme (les mêmes commandes ont servi à la main le 30 décembre) ; le pilote sur une image
Ubuntu plus récente. En cas de doute, l'image exacte : `KERR_GCP_IMAGE=ubuntu-2204-jammy-v20261217`.

**Le blocage de la carte en orbite** (Himalaya, `Xid 109`) : vu sur chacun des L4 où la scène a été jouée, au moins cinq, avec l'image, le pilote et le Chrome ci-dessus, et sur une
adresse de page neuve. Une machine neuve aux mêmes versions devrait donc le reproduire ; c'est pour cela qu'elles sont figées. Déduit, pas essayé.
