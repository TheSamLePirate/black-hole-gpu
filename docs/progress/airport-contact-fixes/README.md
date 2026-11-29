# Airport : contact, séquences et roulage — 29 novembre 2026

Correctifs sur la base `0e7f9fc1`, après la capture de 259 avions. Pas de nouvelle campagne réelle de dix minutes dans ce lot.

## Changements

- **Contact accepté conservé**, sur une chronologie continue : un fit qui oscille à quelques micromètres du sol ne réarme plus touchdown, cabré et dérotation. Une intention de départ observée ou une montée >1,5 m/s au-dessus de 8 m peut libérer le contact ; les sauts de temps interrompent la rétention. État partagé dans `controller/traffic.ts`, réutilisé par les lecteurs existants, dont TARS.
- **Séquence départ conservée** pendant l'intervalle sol→air puis au maximum 60 s après le premier rapport air admissible. Une altitude ou un vario transitoirement nul ne la transforme plus en arrivée. Le raccord de hauteur utilise une rampe VR−10…VR du profil et sa dérivée pour la vitesse verticale ; une première version à seuil abrupt avait fait échouer le témoin de continuité (16,21 m de saut), corrigée avant validation.
- **Arrivée au roulage conservée** malgré une accélération positive locale du fit. La file Arrivées ignore climb/takeoff : elle ne prend plus la priorité sur un départ reconnu.
- **Virages au taxi arrondis selon la vitesse**, rayon demandé 6…30 m, limité par la longueur des branches du réseau. L'ancien rayon fixe était de 6 m. Gain global d'accélération/qualité du roulage non mesuré : ce changement géométrique ne garantit pas à lui seul des raccords parfaits sur tous les rapports.

## Preuves

[Entrées réelles des trois cas](replay-input.json), [sorties à 10 Hz](replay.json), [métriques](metrics.json). Les positions sont WGS84 ; mêmes datums et relief du jeu. `availableAt` est l'époque de première présence de chaque point dans la capture à 1 Hz : aucun point postérieur à l'horloge acceptée n'est offert au replay. C'est conservateur à environ une seconde, pas un enregistrement réseau milliseconde par milliseconde. Les images illustrent le replay ; les assertions portent sur les séries numériques, pas sur la photographie seule.

| Cas | Capture réelle avant lot | Replay causal après lot |
|---|---|---|
| AAL1021 | 3 touchers, 2 retours air, cabré réarmé au roulage | **1 toucher, 0 retour air**, assiette maximale après 10 s au sol **0°** |
| SKW5744 | taxi → takeoff → approach/landing → climb | **taxi → takeoff → climb**, 1 envol ; aucune phase d'arrivée |
| AAL1459 | arrivée puis 7 relevés takeoff au rollout | **approach → landing → taxi**, 1 toucher ; aucun takeoff |

Replay final WebGPU : **1/1, 9 assertions**, **186,675 s** sur ce Mac ; satellite/relief activés (`tiles:true`), **218,1 Mio** du cache, zéro échec, zéro erreur CDP. 14 748 états à 10 Hz (6 013 + 2 722 + 6 013). Tests ciblés : **42/42, 1 257 assertions** ; TypeScript et inventaire du pipeline passent ; Biome sans erreur (avertissements de typage existants dans l'outil d'audit). Le premier essai du harnais ne trouvait pas la ligne UI en fin de départ éloigné ; le cadrage est maintenant placé à un instant représentatif. Les captures hors contexte final ne sont pas interprétées comme un défaut de vol.

## Limites

Ces trois régressions sont vérifiées, pas tous les appareils du monde. Les profils de rotation sont des estimations visuelles par famille, les états train/volets/N1 restent estimés ; les silhouettes natives manquantes ne sont pas ajoutées. La stabilité du contact privilégie l'atterrissage continu face aux petites oscillations de rapports ; les vrais rebonds/touch-and-go demandent des données suffisantes et un élargissement des cas. Les à-coups des autres trajectoires et le coût CPU/GPU du lot n'ont pas été mesurés. Aucune affirmation de vols universellement parfaits, aucune CI ou suite globale lancée.

Suite : observer le trafic vivant avec ces corrections, étendre les témoins aux remises de gaz/rebonds et mesurer les raccords de roulage sur tous les cas capturés.
