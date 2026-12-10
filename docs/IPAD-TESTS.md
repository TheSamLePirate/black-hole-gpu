# Les tests sur iPad — l'app sur un vrai iPad, pilotée depuis le Mac où il est branché

`scripts/ipad.ts` pilote Safari sur un iPad par le WebDriver de Safari lui-même (`safaridriver`, norme
W3C), depuis le Mac auquel l'iPad est branché en USB — ici le Mac mini de [REMOTE-TESTS.md](REMOTE-TESTS.md).
Il passe donc par `scripts/remote.ts` comme les autres jobs à distance, et ses captures reviennent avec
eux. Un **vrai iPad** : son GPU, son Safari, sa mémoire, sa mise en page tactile — ce que le Chrome des
e2e ne montre pas.

---

## Démarrage rapide

```bash
# la session, WebGPU, le démarrage, Artemis en vol : images/s, erreurs, 2 captures (~1 min)
bun scripts/remote.ts run --cpu --name ipad-check -- bun scripts/ipad.ts check
# un retour complet en temps réel : orbite → autopilote de rentrée → Paris – Le Bourget, jusqu'à l'arrêt (~15 min)
# (--no-shots : sans captures — avec elles, Safari a lâché la page au début du vol plané 3 fois sur 5)
bun scripts/remote.ts run --cpu --name ipad-flight -- bun scripts/ipad.ts flight --site Bourget --no-shots
# les réglages de l'app, son niveau de rendu et l'écran, en JSON (à comparer avec Chrome)
bun scripts/remote.ts run --cpu --name ipad-settings -- bun scripts/ipad.ts settings
# le diagnostic GPU : l'adaptateur, le rapport du jeu (et celui d'une session plantée), puis une scène surveillée toutes
# les 5 s (images/s, GPU, compilations, pertes) — ici le F-35 sur Toulon, gelé tant que les noyaux compilent (~2 min)
bun scripts/remote.ts run --cpu --name ipad-diag -- bun scripts/ipad.ts diag --direct --scene game:artemis --watch 120 \
  --eval '(__bh.settings.showFps = true, __bh.settings.vessel = "f35", __bh.refresh(), setTimeout(() => (__bh.game.flyAt(43.08, 6.10, 1500, 90, 170), __bh.freeze(true)), 4000), "ok")'
```

**`--cpu`** : c'est l'iPad qui dessine, pas le mini — le job n'attend pas le verrou GPU du mini (une e2e
Chrome peut y tourner en même temps). L'iPad n'accepte **qu'une session à la fois** : un second job iPad
attend le premier (le script redemande pendant 2 min, le temps que l'iPad lâche une session).

Les résultats : le journal défile ici ; les captures arrivent dans
`remote-results/<id du job>/artifacts/remote-results/ipad-<heure>-<commande>/`, numérotées et nommées par
phase (`01-orbit.png`, `05-glide.png`, `07-touchdown.png`, `09-stopped.png`…). Le code de sortie du job est
celui du script : 0 si `check` n'a vu aucune erreur de page, si `flight` s'est arrêté sur la piste.

---

## Les commandes

| | ce qu'elle fait | finit à 0 si |
|---|---|---|
| `check [--scene game:artemis]` | ouvre le site, vérifie `navigator.gpu` et le contexte sécurisé, attend l'app, charge la scène, attend que l'écran de chargement se lève, compte les images sur 5 s, lit le `perf()` de l'app | aucune erreur de page |
| `flight [--site Bourget] [--inc 52] [--max-min 60]` | la scène, le relief de la Terre chargé, une orbite de 400 km inclinée pour passer au-dessus du site (par défaut : sa latitude + 3°), l'autopilote de rentrée vers sa piste ; un relevé toutes les 10 s, chaque seconde sous 400 m, toutes les 2 s sur la piste ; une capture à chaque phase | arrêté sur la piste |
| `settings` | la scène, puis `__bh.settings` (ses valeurs simples), le niveau de rendu, l'écran — une ligne JSON | toujours |
| `diag [--scene s] [--direct] [--watch 60] [--eval js]` | lit le rapport GPU laissé par la dernière session (`DIAG-STORED`, `previousIncompleteSession` si elle a planté) et l'adaptateur ; avec `--scene`, charge la scène (`--direct` : sans passer par le titre) et la relève toutes les 5 s pendant `--watch` s (images/s, GPU ms, compilations en attente, dernier événement du rapport, erreurs de la page) ; `--eval` est lancé une fois la scène levée (une expression : `(a, b, 1)`, pas d'instructions séparées par `;`) ; une fonction `window.__diagProbe` qu'il pose est lue à chaque relevé, sa valeur imprimée dans le champ `probe` de la ligne (9 déc. : la chronologie du décor à KLAX) ; à la fin, le rapport complet (`DIAG-AFTER`) | la scène s'est levée |

Options de `diag` ajoutées le 9 décembre 2026 :

- `--until-loss` : s'arrête à la première perte du GPU ; `--vram` : le relevé des ressources WebGPU de la page à la fin
  (`__bh.bench.vram()` et les 4 000 derniers appels, `__bh.bench.gpuOps()`).
- `--repeat N` : N essais dans **une seule** session (iPadOS garde une fenêtre Safari par session WebDriver), un résultat
  par essai et une ligne `DIAG-SERIES`. Une perte du GPU sur l'iPad est aléatoire : on la juge sur une série, jamais sur un essai.
- **Le journal système de l'iPad** est suivi pendant l'essai (`idevicesyslog`, libimobiledevice) : lignes `SYSLOG` à chaque
  mise à mort par jetsam, limite de mémoire ou sortie du processus GPU de Safari, puis `SYSLOG-SUMMARY` (la mémoire libre la
  plus basse).
- **La mémoire de Safari** est relevée toutes les ~5 s (`pymobiledevice3 developer dvt sysmon`) : lignes
  `MEM … gpu= content= safari= free=`, puis `MEM-PEAK` ; `--no-mem` la coupe. Il faut le tunnel de pymobiledevice3 sur le
  Mac de l'iPad (`sudo ~/.venvs/pmd3/bin/pymobiledevice3 remote tunneld`, à relancer après un redémarrage du mini) ; sans lui,
  les lignes `MEM` restent à 0.
- `--clean` : arrête les apps ouvertes sur l'iPad (sauf Tailscale et NordVPN) avant l'essai. **Jamais par défaut, et jamais
  sans demander à Sam** : il se sert de l'iPad pendant les essais, et un nettoyage a fermé ses apps le 9 décembre. Juste
  après un Safari arrêté, la session peut ne plus s'ouvrir (« timed out while connecting to a Safari instance ») : `ipad.ts`
  redemande une fois.

Options communes : `--url <site>` (par défaut le site publié, `https://thesamlepirate.github.io/black-hole-gpu/`),
`--out <dossier>`, `--no-shots`. Les pistes : celles de `src/game/sites.ts` (Kennedy, Edwards, Kourou,
Baïkonour, Paris – Le Bourget, Tanegashima, Woomera, la plaine d'Edmunds).

Sur le Mac de l'iPad, à la main (sans copie ni rapatriement) : `bun scripts/ipad.ts check`.

---

## Quel code est testé ? Le site publié

WebGPU exige un **contexte sécurisé** : sur l'iPad, `http://192.168.x.x:3000` n'a pas de `navigator.gpu`.
D'où le site publié par défaut (HTTPS) — le code de `main` sur GitHub une fois son build Pages fini
(comparer `version.json` sur le site à `git rev-parse --short HEAD`). **Il bouge** : un push pendant une
série de vols change le code sous les vols suivants.

**Tester l'arbre tel qu'il est (depuis le 9 déc. 2026) : le serveur du lab sur kerr-mini, par Tailscale.** L'iPad
est sur le même tailnet ; `tailscale serve` donne au mini une adresse HTTPS à certificat reconnu, sans rien installer
sur l'iPad. Le serveur sert l'arbre synchronisé du job (le worktree d'où on lance), en production, **et les tuiles du
cache e2e du mini** (`KERR_LAB_EARTH`, `server/lab-earth.ts` : le service worker du jeu, sur une adresse du lab, les lui
demande d'abord — 1 444 tuiles du disque contre 10 téléchargées sur un vol de Toulon) :

```bash
# le serveur (détaché ; un nouveau code : remote.ts cancel <id>, libérer le port 3077, relancer)
bun scripts/remote.ts run --cpu --detach --name ipad-server -- env KERR_LAB_EARTH=/Users/olivierveinand/kerr-lab/earth-data NODE_ENV=production PORT=3077 bun server.ts
# une fois : l'adresse HTTPS du tailnet sur le port 8443 du mini (le 443 y sert déjà autre chose)
ssh kerr-mini /usr/local/bin/tailscale serve --bg --https=8443 http://127.0.0.1:3077
# puis toute commande avec --url
bun scripts/remote.ts run --cpu -- bun scripts/ipad.ts diag --direct --url https://mac-mini-de-olivier.taile8d75d.ts.net:8443/ --scene game:artemis
```

`/lab/earth/on` dit si le cache est servi et ses compteurs (`disk`, `fetched`, `refused`). Le serveur se rappelait
lui-même à l'adresse de la requête : derrière le proxy, « Client sent an HTTP request to an HTTPS server » (corrigé,
`server.ts` `self`). À la fin de chaque commande, `ipad.ts` vide puis ferme son onglet : un onglet laissé ouvert gardait
le jeu en mémoire à côté du suivant.

---

## Installer (une fois)

1. **L'iPad branché en USB** au Mac, déverrouillé, « Faire confiance à cet ordinateur » accepté.
2. **Appairé pour le développement** — sur le Mac, `xcrun devicectl list devices` le montre ; si
   `safaridriver` répond *device is not paired* : `xcrun devicectl manage pair --device <son identifiant>`
   (accepter sur l'iPad).
3. **Automatisation à distance** — sur l'iPad : Réglages › Apps › Safari › Avancé › *Automatisation à distance*.
4. **Éveillé** — Réglages › Luminosité et affichage › Verrouillage automatique : *Jamais* pendant les tests
   (un iPad verrouillé coupe la session).
5. Sur le Mac, `safaridriver` vient avec Safari (`safaridriver --version`). Piloter le Safari du Mac
   demanderait aussi `safaridriver --enable` (mot de passe admin) — pas les sessions iOS.

Vérifier : `bun scripts/remote.ts run --cpu -- bun scripts/ipad.ts check` → `session on iPad de …`,
`frames: ~60 /s`.

---

## Nos e2e sur l'iPad : `E2E_DEVICE=ipad` (9 décembre 2026)

Les e2e Chrome tournent sur l'iPad sans changer une ligne de test : [tests/e2e/lib/ipad-cdp.ts](../tests/e2e/lib/ipad-cdp.ts)
rend le même objet `Cdp` que Chrome (`lib/cdp.ts` `launch` lui passe la main). Le WebDriver de Safari ouvre une session et une
page légère du site marquée d'un jeton ; le pont DevTools de Web Inspector (`pymobiledevice3 webinspector cdp`) sert cet onglet ;
il est retrouvé par son jeton et conduit comme la page de Chrome. Sur kerr-mini (l'iPad y est branché) :

```sh
bun scripts/remote.ts run --cpu --name ipad-smoke -- env E2E=1 E2E_DEVICE=ipad \
  E2E_URL=https://mac-mini-de-olivier.taile8d75d.ts.net:8443/ E2E_IPAD_KILL_LEFTOVER=1 \
  bun test tests/e2e/smoke.e2e.test.ts --timeout 600000
```

- **Vu le 9 déc.** : `smoke` **17 sur 17** sur l'iPad (vraies touches par `Input.dispatchKeyEvent`, vrais clics par
  `Input.dispatchMouseEvent` — la roue radiale, le menu pause, les sauvegardes, les réglages par clic —, le Kerr Bench), 113 s.
- **Ce que le pont fait** : `Page.navigate`, `Runtime.evaluate`, les évènements `Runtime`/`Page`/`Network` (les erreurs de la
  page vues dès le chargement, sans crochet), `Input.*`, `Page.captureScreenshot` (pleine résolution, 3180 px de large).
- **Ce qu'il ne fait pas** (le pilote le dit ou le contourne) : `Emulation.*` (ignoré : l'écran de l'iPad, 1590 × 1106 px CSS
  en 2×) ; `offline`/`throttle` (lèvent une erreur) ; l'interception `Fetch` (le pilote met `E2E_EARTH_DATA=off` : le serveur
  du lab sert les données de la Terre) ; `Page.addScriptToEvaluateOnNewDocument` est essayé, et ses scripts sont aussi joués sur
  la page courante, de même origine, avant chaque navigation (ce qu'ils posent dans `localStorage` est en place) — un script qui
  doit tourner au tout début d'une page (sonde d'à-coups) n'y est pas garanti.
- **Le domaine `Network` de Web Inspector est coupé par défaut** (`E2E_IPAD_NETWORK=1` pour l'activer ; 9 déc. 2026) : activé,
  WebKit garde pour l'inspecteur le contenu des réponses dans la mémoire de la page — les milliers de tuiles de la Terre — ; à KLAX,
  l'atterrissage de l'A320 a perdu le processus GPU avec lui, là où la même page sans le pont tenait (`ipad.ts diag`). Ses appels
  (`Network.*`) ne font alors rien ; les erreurs de la page arrivent toujours par `Runtime`. Taille du tampon non mesurée.
- **Départ et échec (9 déc. 2026, demande de Sam)** : `E2E_IPAD_CLEAN=1` ferme toutes les apps (Safari compris) avant la session ;
  `E2E_IPAD_MIN_AVAIL_MIB` attend que la mémoire disponible de l'iPad remonte (5 min au plus ; la mémoire au départ est toujours dite :
  `ipad: start: …`). Le processus GPU de Safari tué (journal système) fait échouer le test **aussitôt**, avec sa cause (`ipad: LOST …`),
  au lieu d'attendre des minutes sur une page rechargée. Suivre en direct : `bun scripts/remote.ts logs <id> -f` ; un lancement qui
  ne part pas (le transfert vers le mini bloqué) est arrêté après 2 min et repris (`remote.ts`).
- **La mémoire suivie pendant tout le test (10 déc. 2026)** : une ligne `ipad: MEM <s> s: GPU process … MiB · page … MiB · … MiB
  available` toutes les ~5 s (`E2E_IPAD_MEM_MS`), la dernière recopiée dans le message `LOST`, les pics à la fermeture
  (`ipad: MEM-PEAK`) ; `E2E_IPAD_MEM=0` la coupe. Le 8ᵉ atterrissage à KLAX avait été tué l'avion encore gelé, sans dire quel
  processus avait grossi.
- **Après une perte et au départ (10 déc. 2026)** : la page continue avec un nouveau processus GPU (le jeu rechargé, 2,1–2,8 Gio) ;
  avec `E2E_IPAD_CLEAN=1`, Safari est fermé après la perte (5 s plus tard ou à la fermeture du test). Une attente qui avale les appels
  refusés s'arrête sur la perte (`Cdp.fatal`), le run au plus 30 s après. Les dernières lignes du journal système du noyau, de WebKit
  et de Safari sont gardées dans `remote-results/ipad-syslog-*.txt`. La mémoire pas revenue à `E2E_IPAD_MIN_AVAIL_MIB` après
  `E2E_IPAD_MIN_AVAIL_WAIT_S` (480 s) : le test échoue aussitôt, sans tourner (`E2E_IPAD_MIN_AVAIL_GO=1` le lance quand même).
  L'estimation « disponible » surestime de ~1,1 Gio ce que compte jetsam (2 051 contre 911 au kill, 10ᵉ atterrissage).
- **Il faut** : `E2E_URL` en HTTPS (WebGPU), le serveur du lab à jour (§ « Quel code est testé ? »), le tunnel de
  pymobiledevice3 ; `E2E_IPAD_KILL_LEFTOVER=1` (autorisé par Sam, jamais par défaut) arrête avant la session les pages de
  256 Mio ou plus (`E2E_IPAD_KILL_LEFTOVER_MIB`) laissées par les essais précédents.
- **Le registre des essais (10 déc. 2026, demande de Sam : « voir si on avance… combien de tests se passent mal »)** :
  `bun scripts/ipad-runs.ts --write` relit tous les runs iPad rapatriés (`remote-results/`) et écrit
  [progress/reglages-machines/ipad-runs.md](progress/reglages-machines/ipad-runs.md) — issues par test (réussi, GPU perdu, mémoire pas
  revenue, échec, annulé), puis chaque e2e : commit, mémoire au départ, étape la plus avancée, hauteur la plus basse d'un vol, pics de
  la page et du processus GPU, cause — et ses données `ipad-runs.jsonl`. Une note par run, à la main, dans `ipad-runs-notes.json`.
  **Après chaque run iPad** : sa note, puis `--write`.

---

## L'iPad lui-même : apps, processus, mémoire, GPU (9 décembre 2026)

Le WebDriver de Safari ne voit que la page. Ce que l'iPad sait de lui-même se lit depuis kerr-mini par
**pymobiledevice3** (`~/.venvs/pmd3`, accès root accordé par Sam le 9 déc.) et `xcrun devicectl` ;
[scripts/ipad-device.ts](../scripts/ipad-device.ts) en fait des fonctions typées et une ligne de commande, **en lecture seule** :

```sh
bun scripts/remote.ts run --cpu -- bun scripts/ipad-device.ts state     # mémoire, GPU, batterie, Safari, apps, processus
bun scripts/remote.ts run --cpu -- bun scripts/ipad-device.ts watch 60  # 60 s : GPU, cadence de l'écran, états des apps
bun scripts/remote.ts run --cpu -- bun scripts/ipad-device.ts tabs      # les onglets ouverts de Safari (Web Inspector)
bun scripts/remote.ts run --cpu -- bun scripts/ipad-device.ts crashes   # les rapports de plantage de WebKit et de jetsam
```

| outil | ce qu'il donne | sert à |
|---|---|---|
| `developer dvt sysmon process single` | chaque processus : empreinte physique (ce que juge jetsam), pic, résident, compressé, CPU | la page, le processus GPU de Safari, les pages laissées |
| `developer dvt sysmon system` | la mémoire de tout l'iPad en pages de 16 Kio : libre, compressée, swap, câblée ; la charge CPU | la marge avant jetsam (seuil vu : ~900 Mio libres) |
| `developer dvt graphics` | ~1/s : occupation du GPU, mémoire allouée par son pilote (les ressources WebGPU), cadence de Core Animation, reprises du GPU | le coût GPU réel, hors de la page |
| `developer dvt fps` | ~1/s : la cadence de l'écran | les images qui arrivent vraiment à l'écran |
| `developer dvt notifications` | les changements d'état des apps (Running, Suspended, Terminated) | voir Sam ouvrir une app, Safari passer en arrière-plan |
| `developer dvt proclist`, `kill`, `pkill`, `launch` | les processus avec leur bundle ; arrêter, lancer | `--clean`, `--kill-leftover` (sur demande seulement) |
| `developer dvt memlimitoff <pid>` | lève la limite de jetsam d'un processus | levier de diagnostic, jamais dans une mesure |
| `developer dvt condition` | simule un réseau lent | les chargements sur réseau faible |
| `developer dvt screenshot` | l'écran de l'iPad, sans passer par Safari | une capture qui ne charge pas la page |
| `webinspector opened-tabs`, `js-shell`, `cdp` | les onglets de Safari ; du JavaScript dans un onglet ouvert ; **un pont CDP** (`cdp --port p` : `http://127.0.0.1:p/json` liste les onglets) | vu le 9 déc. sur la page du jeu, à côté d'une session WebDriver vivante : `Runtime.evaluate`, `Runtime/Page/Network.enable` et leurs évènements, `Input.dispatchMouseEvent` accepté (effet non vérifié), `Page.captureScreenshot` en pleine résolution ; la fenêtre `about:blank` d'une session finie ne répond pas. Les pages laissées en cache n'y sont pas (ce ne sont plus des onglets) |
| `diagnostics battery single` | température de la batterie, charge, en charge ou non | l'état thermique d'un essai |
| `crash ls` / `pull` / `watch` | les rapports (`ExcUserFault_com.apple.WebKit.GPU-….ips`, `cpu_resource`) | la trace d'une mise à mort |
| `power-assertion PreventUserIdleSystemSleep` | l'iPad tenu éveillé | un essai long sans verrouillage |
| `idevicesyslog` (libimobiledevice) | le journal système en direct | jetsam, limites mémoire, sorties du processus GPU (`--no-syslog` le coupe) |

**Pièges vus le 9 déc.** : le service DVT n'accepte qu'une nouvelle connexion à la fois (deux lancées ensemble, la seconde
échoue ; un flux continu à côté d'un relevé ponctuel va bien) — `ipad-device.ts` les met en file. Sans le tunnel
(`sudo ~/.venvs/pmd3/bin/pymobiledevice3 remote tunneld`, à relancer après un redémarrage du mini), rien de DVT ne répond.
**Une fenêtre WebDriver fermée sur l'iPad garde sa page** : 1,5 à 2 Gio vivants des minutes durant (et, passée par
`about:blank`, dans le cache de navigation de Safari) — c'est elle qui faisait tuer le processus GPU de l'essai suivant.
`ipad.ts` l'attend (`LEFTOVER`, `--leftover-wait`) et, avec `--kill-leftover` (autorisé par Sam, jamais par défaut), arrête les
processus de page de 256 Mio ou plus (`--kill-leftover-mib`) avant l'essai — Sam, 9 déc. : toutes les pages lourdes.

`bun scripts/ipad.ts leftover [--watch 60] [--hold 90]` mesure ce que la page du jeu garde une fois quittée : le vol, puis une autre
page du site, puis la fenêtre fermée ; une ligne `LEFT` toutes les 5 s (la page du jeu, le pilote GPU, toutes les pages).
**Mesuré le 9 déc.** : ~1,7 Gio gardés sur une autre page, ~1,55 Gio fenêtre fermée ; WebKit ne rend la mémoire WebGPU qu'avec le
processus de la page (l'arrêter rend 983 Mio au pilote GPU) — [PLAN-REGLAGES-MACHINES](PLAN-REGLAGES-MACHINES.md) §0 ter.

---

## Les limites du WebDriver de Safari sur iOS

- **Une session à la fois**, et l'iPad garde une session finie une à deux minutes.
- **Pas de toucher sur l'iPad pendant le test** : un voile couvre la page ; la barre d'adresse est orange.
- **Un seul doigt** au plus : ni pincement ni geste à deux doigts. `ipad.ts` pilote l'app par son API de
  console (`__bh`), comme le font surtout les e2e Chrome.
- **Ni contrôle du réseau, ni flux de la console** : les requêtes CelesTrak et des tuiles de terrain
  partent (les e2e Chrome les bloquent) ; les erreurs de la page sont relevées par un crochet que
  `ipad.ts` pose une fois la scène levée (une erreur d'avant n'est pas vue).
- **Pas d'émulation de la taille d'écran** : l'écran de l'iPad lui-même — 1590 × 1106 px CSS en 2× en
  paysage (le mode bureau de Safari ; l'app voit quand même 5 points tactiles et prend sa mise en page tactile).

---

## Quand ça ne marche pas

| message | ce qui se passe | ce qu'on fait |
|---|---|---|
| *Some devices were found, but could not be used* (sans raison) | `safaridriver` vient de démarrer et n'a pas encore examiné l'iPad | rien : `ipad.ts` redemande quelques secondes |
| *device is not paired* | l'iPad n'est pas appairé pour le développement | `xcrun devicectl manage pair --device <id>` |
| *Remote Automation is turned off* | le réglage de Safari | Réglages › Apps › Safari › Avancé |
| *The Safari instance is already paired with a different session* | la session précédente est encore tenue (un script tué ne l'a pas fermée) | rien : `ipad.ts` attend jusqu'à 2 min |
| *invalid session id* en plein vol | Safari a lâché la page | voir ci-dessous : mémoire ; `--no-shots` |
| `the scene never came up` | l'app ne démarre pas (première visite : les shaders compilent plusieurs minutes) | relancer — Safari garde les shaders compilés |

À savoir aussi :

- *invalid session id* : 3 vols sur 5 avec captures ont perdu la page **au début du vol plané**, juste
  après une capture qui échouait — tous les trois après une rentrée à 15–30 images/s (les vols qui ont tenu
  rentraient à 40–60). Le vol sans captures a tenu jusqu'à l'arrêt. Probablement la **mémoire** de l'iPad
  (8 Go, l'onglet bien moins), à laquelle une capture pleine résolution (3180 × 2384) s'ajoute :
  `--no-shots` pour les vols longs.
- `WebGPU device lost` en pleine rentrée (vu 2 fois, avec ou sans captures) : l'app s'en remet et le vol
  continue — mais c'est un bug de l'app sur iPad, pas du test.
- **Changer le `#` de l'adresse ne charge pas une scène** — `ipad.ts` recharge la page avec la scène dans le lien.
- L'écran de chargement est levé quand `#loading` a la classe `done` ; le relief de la Terre arrive ~30 s
  après (`__bh.relief("earth", …) > 100`), ce qu'attend `flight`.
- La **vitesse du statut n'est pas une vitesse sol** : elle est mesurée par rapport au centre de la Terre,
  les ~305 m/s du sol qui tourne (à Paris) dedans ; `flight` juge l'arrêt par la position le long de la piste.
- Les messages de l'autopilote suivent la langue de la page : *Touchdown* en anglais, *Toucher* en français.

---

## Le 9 décembre 2026 : le GPU perdu, sans reprise

iOS 27.2.1, Safari 27.2, site publié `034a2db`. Six essais `diag` ([PLAN-REGLAGES-MACHINES](PLAN-REGLAGES-MACHINES.md) §0 ter) :
l'espace tient (24–28 images/s) quand il démarre seul ; **sur la Terre basse (Toulon), le GPU est perdu 0,2 à 1,4 s après
l'entrée en service du noyau d'ombrage du sol `shade`**, après des images de 2 à 4 s. Safari donne la raison `destroyed` sans
message ; le jeu la prenait pour sa propre libération et **ne reprenait pas** : l'image se figeait, la barre du haut devenait
transparente, la boucle tournait à 60 images/s sur un appareil mort. **Corrigé le même jour** (`src/gpu-loss.ts` : seule la
page sait ce qu'elle a détruit ; e2e `gpu-loss-browser`) ; la cause de la perte elle-même reste à trouver. Un avion placé par `flyAt` plane pendant les compilations
(30 s à froid) : le geler (`__bh.freeze(true)`) jusqu'à `__bh.renderer.compileReport().pending == 0`, sinon il se pose dur.
La Remote Automation était coupée ce jour-là (rallumée par Sam) ; juste après une session, l'iPad se dit parfois « not paired »
quelques secondes : `ipad.ts` redemande.

**La cause, trouvée le même jour par le journal système** : jetsam (le gardien de la mémoire d'iOS) tue le processus GPU de
Safari (`com.apple.WebKit.GPU`) quand il dépasse sa limite douce de 300 Mo pendant que la mémoire libre de l'iPad tombe sous
~1 Go ; Safari le rapporte comme un plantage du processus GPU, et la page voit `destroyed` sans message. Sur iOS, la mémoire
WebGPU est comptée à la page (1,7 à 2,9 Go en vol sur la Terre) ; le processus GPU garde les pipelines (190 à 440 Mo, ~100 Mo
par jeu de noyaux compilé). Les allègements des petites machines (Labo › Rendu › Petites machines) en découlent ;
le détail, les mesures et la série A/B : [PLAN-REGLAGES-MACHINES](PLAN-REGLAGES-MACHINES.md) §0 ter, lot 2.

## Ce que ça a montré (2026-10-04, le site publié)

Artemis à ~60 images/s, le démarrage en cache en ~6 s. Cinq vols orbite → Le Bourget contre cinq dans
Chrome sur le mini : ceux du mini tous doux (0,2 à 0,7 m/s vers le bas) ; les trois touchers de l'iPad
tous durs — 5 m/s (train cédé), 1,6 m/s, 2,9 m/s avec une ressource de 3 à 8 m à l'arrondi et un rebond
(puis 10 m/s, train cédé) —, à 57–60 images/s ; deux vols ont perdu la page au début du vol plané, un a
perdu le GPU et s'en est remis. Les réglages sont les mêmes des deux côtés (seul le niveau de rendu
diffère) ; la cadence (60 Hz sur l'iPad, 50 sur le mini) reste la piste à vérifier.

Le 2026-10-05, `ipad.ts flight --no-shots` : toucher à 1,4 m/s vers le bas, arrêté à 2 063 m du seuil,
à 0,1 m de l'axe (14 min 37) — malgré un `WebGPU device lost` en route.
