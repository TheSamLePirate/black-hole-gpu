# La copie des écrans du cockpit vers le GPU : cause, pistes, sonde

*Étude du 30 décembre 2026 (étape 1, branche `perf/ecrans-cockpit`, depuis `68f650754`). Le code du jeu n'est pas changé. La sonde démarre (un essai court, qui ne compte pas) ; les deux Macs sont mesurés (§6), `kerr-cloud` ne l'est pas encore avec elle.*

## 1. Ce qui est établi

**Sur `kerr-cloud` (Linux, NVIDIA L4), chaque copie de l'écran du F-35 arrête le fil principal 12 ms.** Le profil enregistré le 30 décembre, relu ici :
75 copies en 7,7 s, médiane 12,3 ms, 90ᵉ centile 17,8, maximum 23,9 ; 980 ms, soit 12,7 % du temps, sous `updateJetScreen`.

**La cause est dans Chrome, et propre à Linux** (lue dans le code de Chrome 159.0.8154.112, le même sur la branche principale ; pas observée par une trace) :

1. `copyExternalImageToTexture` y passe par `CopyStaticImageBitmapToWGPUTexture` (`external_image_utils.cc:427`), où `#if BUILDFLAG(IS_LINUX)` pose `forceReadback = true` ;
2. l'image du canvas, qui est sur le GPU, est ramenée en mémoire **entière** (`MakeUnaccelerated`), quel que soit le rectangle demandé ; seul ce rectangle repart ;
3. cette lecture attend le processus graphique (`raster_implementation.cc`, `ReadbackImagePixelsINTERNAL` → `WaitForCmd`) : la page attend aussi tout ce qu'il avait encore à faire.

Les deux hypothèses de départ, passage par la mémoire et attente du processus graphique, sont donc vraies ensemble.

**Sur macOS, `forceReadback` vaut faux** : la copie reste sur le GPU, sans lecture ni attente. D'après ce code, les Macs n'ont pas ce blocage ; **mesuré sur les deux : il n'y est pas** (§6).

## 2. Qui copie quoi

| Surface | Appareils | Canvas | Envoi | Copies |
|---|---|---|---|---|
| `updateJetScreen` | F-35 | un, 2048×768 (6 Mio) | l'union des parties redessinées, toutes les 66 ms au plus, aussitôt après un toucher | 1 par envoi, 15/s au plus |
| `updateDu` | A320, H145, EC130, navette | un par écran, 1024×1024 (4 Mio) | chaque écran à sa cadence (30 Hz les PFD et l'ISIS de l'A320, 4 à 20 Hz les autres) | **3 par image au plus** |
| `updateScreens` | Ranger, Lander, Endurance | un, 2048×1024 (8 Mio) | tout, 8 fois par seconde | 1 par envoi |

- Le dessin est fait sur le fil principal ; Chrome le garde et ne l'exécute qu'à la copie. Le temps d'une « copie » contient donc aussi l'envoi de ce dessin : la sonde sépare les deux.
- **À craindre sous Linux, pas mesuré** : l'A320, la navette et les hélicoptères peuvent faire trois lectures par image. À 12 ms chacune, ce serait 36 ms par image, bien plus que le F-35.
- `pcdStats.up` compte la copie et ses niveaux réduits, `.draws` les envois. Le F-35 seulement : l'A320 n'avait que la sonde `a320-du-cost`.

## 3. Ce qu'on peut gagner, au plus

- **`kerr-cloud`, F-35** : 12,7 % du fil principal. Si lui seul limite, 16,7 images/s deviennent 19,1 au mieux. L'essai « sans copie » a donné plus (25,2 puis 19,7) : le décor chargeait, ou la
  lecture ralentit aussi le processus graphique. La sonde tranchera.
- **Macs** : l'écran entier du F-35 (données, dessin, copie) coûtait 0,21 à 0,45 ms par image le 18 octobre (PLAN-PCD-AAA, Q9), ceux de l'A320 0,99 ms avec les PFD à 30 Hz (13 novembre). La copie n'en
  est qu'une part : **moins de 1 ms à gagner**. Rien n'y justifie un changement ; la règle est de ne rien y empirer.

## 4. Les pistes

| Piste | Sous Linux | Sur les Macs | Avis |
|---|---|---|---|
| Rectangles des seules pages changées | **aucun gain** : l'image entière est lue de toute façon, et deux rectangles font deux lectures | presque rien | écartée |
| `ImageBitmap` du canvas | aucun gain : elle reste sur le GPU, la copie la relit | aucun | écartée |
| **`VideoFrame` du canvas** | toute l'attente évitée si le chemin tient : Chrome copie sur le GPU, sans lecture (`gpu_queue.cc`, `CopyFromVideoElement`) | à laisser tel quel | **à essayer d'abord** ; à prouver : la même image, au texel près |
| **Canvas en mémoire** (`willReadFrequently`) | plus de lecture, et seul le rectangle part ; mais le processeur dessine, sur le fil principal | plus lent en principe | **la seconde** ; son prix : le dessin logiciel, à mesurer. `writeTexture` n'y ajoute rien : `copyExternalImageToTexture` lit déjà la mémoire |
| Dessin dans un worker | la copie et le dessin sortent du fil principal | un peu de dessin gagné | en réserve : l'écran lit le jeu en direct (relief, armes, toucher) ; gros chantier, une image de retard |
| Cadence réduite quand la copie est lente | le gain suit la cadence | aucun | en dernier recours : l'écran devient moins vif |

**Forme prévue** : une seule fonction de copie pour les trois surfaces ; le chemin nouveau sous Linux seulement, celui d'aujourd'hui inchangé ailleurs.

Hors de ce sujet : tout autre `copyExternalImageToTexture` depuis un canvas du GPU paie la même lecture sous Linux.

## 5. La sonde

[`probes/screen-copy.e2e.test.ts`](../tests/e2e/probes/screen-copy.e2e.test.ts), code de page [`lib/screen-copy.js`](../tests/e2e/lib/screen-copy.js) (il se colle tel quel par DevTools sur `kerr-cloud`), calcul [`lib/screen-copy.ts`](../tests/e2e/lib/screen-copy.ts).
Chaque appareil aligné à Edwards, à son poste, décor chargé, cadence libre, une image prise d'abord. Puis des fenêtres de 2,3 s en alternance, trois tours, l'ordre décalé à chaque tour :

| Voie | Ce qu'elle dit |
|---|---|
| `asis`, `again` | la copie du jeu, deux fois : le témoin négatif (A/A) |
| `wait` | 12 ms injectés avant chaque copie : le témoin positif |
| `skip` | aucune copie : le gain maximal |
| `twice` | la même copie aussitôt refaite : la seconde ne paie plus le dessin |
| `video`, `soft` | les deux pistes, essayées sans toucher au jeu |

Pour chaque voie : durée d'une copie (médiane, 95ᵉ centile), copies par seconde, part du fil principal, travail de la page par image, images par seconde. Elle échoue si l'attente injectée n'est pas vue, si l'A/A diffère, ou si
des tuiles ou des shaders arrivent encore. Un dernier essai compare la `VideoFrame` à la copie du jeu, texel par texel, avec une image décalée d'un pixel comme témoin.

**Vérifié** : le calcul (`tests/screen-copy.test.ts`), les gardes des e2e ; et la sonde dans une vraie page, par un essai de 25 s (M1 Max, 30 décembre 18:15 UTC, sans fenêtre, F-35, décor en chargement, `SCREEN_COPY_QUICK=1`) :
elle trouve l'écran, garde son image, relit 12,0 des 12 ms injectés. **Ses chiffres ne comptent pas.** Elle a montré deux défauts de la sonde, corrigés : l'horloge du navigateur avance par 0,1 ms (la moyenne remplace la
médiane), et l'écran se redessinait entre les deux copies comparées.
**Durée estimée** : 6 min par Mac pour le F-35 et l'A320, 10 à 12 min avec l'EC130, la navette et le Ranger.

**Sur `kerr-cloud`** (accord de Sam, machine facturée) : **30 min d'allumage** au plus, estimées — ≈ 5 pour démarrer et ouvrir un Chrome à part, ≈ 8 pour charger le F-35 puis l'A320, ≈ 3 de mesure, ≈ 4 pour
la comparaison d'images et le relevé, 10 de marge pour un second passage. ≈ 0,35 € hors taxes au tarif *spot* relevé par la session des serveurs. Jamais dans le profil Chrome de Sam ; sauvegarde automatique coupée.

## 6. Mesures

**kerr-mini**, 30 décembre 2026, 18:18–18:21 UTC, commit e8ed44dba, run `20261230-191809-ecrans-cockpit` ([données](progress/ecrans-cockpit/kerr-mini-2026-12-30.json)), plein écran 1920×1080, Edwards, décor chargé, images regardées.
Temps en moyenne ; « par image » : par image de la page (57 par seconde ; le GPU en finit 21).

| Voie | F-35 : une copie | F-35 : par image | A320 : une copie | A320 : par image |
|---|---|---|---|---|
| la copie du jeu | 0,080 ms | 0,019 ms | 0,103 ms | 0,256 ms |
| la même, refaite (A/A) | 0,102 | 0,024 | 0,106 | 0,261 |
| 12 ms injectées | 12,040 | 2,973 | 12,072 | 36,215 |
| `VideoFrame` | 0,188 | 0,045 | 0,204 | 0,506 |
| canvas en mémoire | 0,573 | 0,136 | 0,872 | 2,196 |

- **Pas de blocage** : 0,1 % du fil principal pour le F-35 (13,6 copies/s), 1,5 % pour l'A320 (142 copies/s). Sans aucune copie, la cadence ne change pas (F-35 21,3 → 21,5 images/s ; A320 20,8 → 21,2).
- **Le temps d'une copie est celui de l'envoi du dessin** : refaite aussitôt, elle ne prend plus que 0,01 ms.
- **Les deux remèdes coûteraient sur Mac** : le double par `VideoFrame`, 2 ms par image d'A320 avec des canvas en mémoire. Le chemin des Macs reste donc celui d'aujourd'hui.
- **La `VideoFrame` donne la même image**, au texel près (écart nul, entière et par partie) ; sous Linux, c'est à vérifier.
- **Ce que l'A320 subirait avec 12 ms par copie** (le témoin le joue) : 36 ms par image, 20,8 → 14,3 images/s. Une projection, pas une mesure de `kerr-cloud`.

**M1 Max**, le même jour, 18:27–18:30 UTC, commit a3a6d0779, plein écran, Mac au calme, mêmes vues ([données](progress/ecrans-cockpit/m1max-2026-12-30.json)) :

| Voie | F-35 : une copie | F-35 : par image | A320 : une copie | A320 : par image |
|---|---|---|---|---|
| la copie du jeu | 0,095 ms | 0,013 ms | 0,144 ms | 0,204 ms |
| la même, refaite (A/A) | 0,084 | 0,011 | 0,136 | 0,179 |
| 12 ms injectées | 12,046 | 1,637 | 12,115 | 36,345 |
| `VideoFrame` | 0,237 | 0,033 | 0,268 | 0,369 |
| canvas en mémoire | 0,472 | 0,064 | 0,992 | 1,564 |

- **Même conclusion** : 0,1 % du fil principal pour le F-35, 2,1 % pour l'A320 ; la même image par `VideoFrame`. Les images par seconde de l'A320 y varient trop pour être lues (39 puis 45 pour la même copie).
- **Trace de Chrome** (18:31 UTC, F-35, 2 s par voie, sans fenêtre, site en ligne) : aucune relecture du canvas (`ReadbackImagePixels`) ; le témoin, un `getImageData`, en montre une, de 2 ms.
- **`kerr-cloud`** se mesure par [`scripts/screen-copy-cdp.ts`](../scripts/screen-copy-cdp.ts) : même code de page, la carte vérifiée avant et après, la même trace. Départ au sol : la carte y est tombée deux fois dans le banc d'essai, sans doute en orbite basse (session des serveurs).

## 7. Sources

- Chrome 159.0.8154.112 : [external_image_utils.cc](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.112/third_party/blink/renderer/modules/webgpu/external_image_utils.cc),
  [accelerated_static_bitmap_image.cc](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.112/third_party/blink/renderer/platform/graphics/accelerated_static_bitmap_image.cc),
  [raster_implementation.cc](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.112/gpu/command_buffer/client/raster_implementation.cc),
  [video_frame.cc](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.112/third_party/blink/renderer/modules/webcodecs/video_frame.cc),
  [gpu_queue.cc](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.112/third_party/blink/renderer/modules/webgpu/gpu_queue.cc).
- Profil et mesure de `kerr-cloud` : session « serveur-samlepirate », `serveur-samlepirate/cloud-gpu/mesures/`, 30 décembre 2026.
