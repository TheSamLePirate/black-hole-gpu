# Écrire un guide d'appareil

Un guide apprend **tout** à un joueur sur un appareil : il l'ouvre sans rien savoir, il le referme capable de voler, de se poser, de
se servir de chaque automatisme et de jouer dans chaque mode. Les pages `docs/guides/<id>.html` sont **fabriquées** : on écrit
`docs/guides/_src/<id>.html`, puis `bun scripts/build-guides.ts <id>`. On ne touche jamais à la page fabriquée.

## Les règles d'écriture

- **Le code fait foi.** Chaque touche, chiffre, nom de mode, limite et libellé se vérifie dans `src/` (les docs `VOL-*.md`, `HUD.md`,
  `COCKPIT.md`, `F35.fr.md`… donnent le chemin mais datent). Rien d'inventé, rien de « probablement ». Un point que le code ne tranche
  pas ne s'écrit pas. Ce qui n'existe pas dans le jeu et que le joueur chercherait se dit : « Le jeu ne simule pas… ».
- **Pour un joueur, pas pour un développeur** : pas de nom de fichier, de fonction, de plan, de lot, ni de `__bh`. Les libellés sont
  ceux que l'interface **française** montre (`src/i18n/`, `tr({ fr, en })`).
- **Français simple et exact.** Vouvoiement, phrases courtes, voix active, verbes d'action. Une abréviation est expliquée à sa
  première apparition (`<g-mot def="…">`). Pas de slogan, pas d'emphase, pas de « il est important de ». Pas de tiret long à tout
  bout de champ, pas d'émoji.
- **Les mots du jeu, exactement.** Un bouton, un onglet, un menu s'écrit en gras (`<b>Réglages</b>`) avec le texte français que le jeu affiche.
  `bun scripts/build-guides.ts <id> --libelles` liste les textes en gras que le jeu n'affiche pas : chacun est soit une simple mise en valeur, soit une erreur à
  corriger. Les libellés reconnus sont gardés dans `libelles.json` : si le jeu en change un, `--check` le dit.
- **Expliquer le pourquoi** : ce que l'instrument montre, ce que la manœuvre change, ce qui arrive si on se trompe, comment rattraper.
- **Unités du jeu** : métriques par défaut (m, km/h ou m/s selon ce que le HUD de l'appareil montre) ; pieds et nœuds seulement là où
  l'instrument de l'appareil les affiche, et le dire.
- Dire honnêtement ce qui est simplifié par rapport au vrai appareil (`<g-note type="reel">`).

## Les chapitres, dans cet ordre (`<section id="…" court="…"><h2>…</h2>`)

Les titres sont libres et parlants ; les `id` sont fixes.

| id | ce qu'il contient |
|---|---|
| `appareil` | ce que c'est, à quoi il sert dans le jeu, ses chiffres clés (`<g-chiffres>`), ses variantes, ce qu'il sait et ne sait pas faire |
| `premier-vol` | le premier vol réussi en quelques minutes, pas à pas (`<g-etapes>`, `<voir>`) : du menu titre jusqu'à posé ou en orbite, avec les aides |
| `monter-a-bord` | toutes les façons de le prendre : titre (le bon onglet, ses réglages), roue, liste des engins, hub « Préparer un vol », Atlas, TARS ; les points de départ ; carburant, météo, heure |
| `cockpit` | le poste, siège par siège, panneau par panneau : au moins deux planches annotées ; comment regarder, viser, cliquer, tourner ; les écrans et leurs pages |
| `hud` | chaque symbole et chaque chiffre du HUD (planche annotée), ses styles et densités, la barre du haut, les cartes et fenêtres de l'appareil, les alertes à l'écran |
| `touches` | le clavier complet (`<g-clavier>`), la manette (`<g-manette>`), HOTAS, tactile |
| `piloter` | les modes de vol et leurs lois : ce que fait le manche dans chaque mode, comment en changer, lequel choisir ; les gestes de base |
| `automatismes` | chaque autopilote, maintien, assistance et protection : l'engager, ce qu'il fait, son annonce, ses limites, le couper ; un tableau « quel automatisme pour quoi » |
| `procedures` | les listes de vérification (`<g-liste>`), dans l'ordre d'un vol, puis les manœuvres spéciales propres à l'appareil |
| `systemes` | carburant, énergie, moteurs, hydraulique… ce que le jeu simule ; les alarmes ; les pannes et leurs procédures d'urgence |
| `jouer` | ce qu'on fait avec lui : vol libre, école (chaque leçon), missions, défis, combat, secours, à plusieurs, Crew… et ce qui note |
| `autour` | `<g-inclure f="autour"/>` : le jeu autour du vol, commun à tous (écrit par ailleurs) — l'inclure tel quel |
| `pieges` | les erreurs fréquentes : symptôme, cause, remède (tableau) ; puis `<g-quiz>` de 8 à 12 questions pour vérifier ses acquis |
| `fiche` | `<section id="fiche" class="fiche" court="Fiche de genou">` : l'aide-mémoire d'une page, imprimable (`<button type="button" class="b-imprimer">Imprimer la fiche</button>`), en `<div class="colonnes">` |

Un appareil peut ajouter un chapitre qui lui est propre (combat, appontage, décollage de la navette, courses de drones…).
Longueur : 9 000 à 16 000 mots selon la richesse de l'appareil, 14 à 26 images. Une matière qui se compare va dans un tableau, une
suite dans des étapes ou une liste, un mécanisme dans un schéma SVG.

## L'en-tête de la source

```html
<!--
titre: Ranger
resume: Une ou deux phrases : ce qu'on saura faire après l'avoir lu.
heros: img/ranger/heros.avif
herosalt: ce que montre l'image
-->
```

L'image d'ouverture est une vue extérieure spectaculaire, l'appareil dans la moitié haute ou droite (le titre est en bas à gauche).

## Les balises du kit

Attributs toujours entre guillemets doubles (donc `’` ou `&quot;` dedans). Les identifiants sont uniques dans la page.

- **Touche** : `<k>KeyG</k>`. On écrit la touche **physique** (`KeyboardEvent.code`, position QWERTY) ; la page montre celle du clavier
  du lecteur (AZERTY Mac, AZERTY PC, QWERTY). Préfixes : `S-` Maj, `A-` Alt, `C-` Cmd/Ctrl → `<k>S-KeyZ</k>`. Une touche prise par le
  **caractère** tapé (la couche `scene` et la carte de `keymap.ts`, `key:` au lieu de `code:`) s'écrit `<k>'m</k>`.
  `<k do="gear">KeyG</k>` fait vérifier par le code que cette touche fait cela : à mettre partout où c'est possible. Le `do` est
  `action` ou `action:argument` de `src/input/keymap.ts` (`jetSystem:ab`, `auto:land`, `hold:prograde`), ou `held:axe` de
  `HELD_DEFAULTS` (`held:pitchDown`, `held:throttleUp`).
- **Clavier** :
  ```html
  <g-clavier id="clavier-vol" titre="En vol">
    <t k="KeyW KeyS" do="held:pitchDown held:pitchUp" c="vol" tenu>Baisser, lever le nez.</t>
    <t k="S-KeyZ" do="jetSystem:ab" c="moteur">Postcombustion.</t>
    <t k="KeyU" src="src/controller/droneflight.ts" c="systeme">Armer (touche lue ailleurs que dans keymap.ts : le fichier qui la lit).</t>
  </g-clavier>
  ```
  Familles `c` : `vol moteur config auto nav combat systeme vue jeu`. Plusieurs claviers si les modes changent les touches.
- **Manette** : `<g-manette titre="…"><b-t b="LS">Tangage et roulis</b-t><b-t b="UP DOWN">Train · volets</b-t></g-manette>`.
  Boutons : `LS RS L3 R3 LT RT LB RB A B X Y UP DOWN LEFT RIGHT VIEW MENU`.
- **Planche annotée** : `<g-planche src="img/ranger/cockpit.avif" alt="…" legende="…">` puis des `<p-t at="x,y" nom="…">explication</p-t>`,
  x et y en % de l'image. `cote` place la liste à droite (planche de moins de 8 repères). Repères : 5 à 14. **Vérifier chaque repère sur l'image rendue.**
- **Image** : `<g-fig src="…" alt="…">légende</g-fig>` ; côte à côte : `<g-rang> … deux ou trois g-fig … </g-rang>`.
- **Carte d'un appareil** (page d'accueil) : `<g-carte id="lander" niveau="Exigeante" alt="…">texte</g-carte>` montre son `heros.avif` et mène à
  son guide (`image="heros-soir"` : une autre image de son dossier). Avec le mot `a-venir` en plus (`<g-carte id="lander" … a-venir>`), le guide n'est pas encore publié : la carte dit « Guide à venir »,
  plus aucune page n'a de lien vers lui (un lien écrit ailleurs devient « … (à venir) »), et son image peut manquer. Après avoir ajouté ou retiré
  ce mot, refaire **toutes** les pages : `bun scripts/build-guides.ts`.
- **Détail agrandi** : `<g-zoom src="img/ranger/hud.avif" at="x,y,l,h" alt="…">légende</g-zoom>` montre une partie de l'image (coin haut gauche, largeur, hauteur,
  en %), sans fichier de plus. À mettre **à côté de toute image de HUD, d'écran ou de fenêtre dont le texte explique des chiffres** : à 780 px de large, une capture
  entière ne se lit pas. Une ou deux par planche de HUD, dans un `<g-rang>`. Chaque image a déjà son bouton « Agrandir ».
- **Schéma** : `<g-schema legende="…" alt="…"><svg viewBox="0 0 900 380">…</svg></g-schema>`. Classes : `tr` trait gris, `tv` trait vif,
  `g` texte gris, `v` texte vif ; couleurs `var(--vif)`, `var(--c-vol)`, `var(--panneau)`… (la page peut être claire ou sombre : jamais de
  couleur en dur). Texte ≥ 14 px dans le repère du viewBox. Un schéma montre un mécanisme : profil d'approche, enveloppe, pages d'un menu.
- **Liste de vérification** : `<g-liste id="avant-decollage" titre="Avant le décollage" quand="Aligné, freins serrés"><l r="SORTIS">Volets <k do="flaps">KeyP</k><pq>Pourquoi, comment le voir.</pq></l></g-liste>`. `r` : la réponse attendue, courte.
- **Étapes** : `<g-etapes><li><h4>Pleins gaz</h4><p>…</p><voir>Le nez se lève vers 75 m/s.</voir></li></g-etapes>`.
- **Notes** : `<g-note type="astuce|attention|danger|reel|jeu" titre="(facultatif)"><p>…</p></g-note>`. Avec mesure : une note partout n'attire plus l'œil.
- **Chiffres** : `<g-chiffres><c-t nom="Vitesse maximale">1,6<small>Mach</small></c-t>…</g-chiffres>`, 4 à 8.
- **Mot expliqué** : `<g-mot def="Angle entre la corde de l'aile et le vent.">incidence</g-mot>`.
- **Questions** : `<g-quiz><q-t q="La question ?"><p>La réponse.</p></q-t></g-quiz>`.
- Le reste est du HTML simple : `<h3 id="…">` (entre au sommaire), `<h4>`, `<p>`, `<p class="chapo">` (le premier paragraphe du
  chapitre), `<table><thead>…`, `<ul>`, `<span class="val">120 m/s</span>`, `<span class="tag">F-35B seulement</span>`, `<div class="colonnes">`.
  Pas de style en ligne, pas de script, pas de nouvelle classe.

## Les images

- Elles viennent **du jeu, à jour**, en français, jamais retouchées. `scripts/guides/shots-<id>.ts` décrit les prises. **Un rédacteur ne
  lance jamais les captures** : il écrit sa liste entière, la vérifie (`bunx biome check`, `bunx tsc` sous le verrou), et prévient la
  session principale, qui les fait sur le Mac mini et rapporte les images : `docs/guides/img/<id>/<nom>.avif` pour la page et
  `remote-results/guides/<id>/<nom>.png` à regarder. Exemple : `shots-f35.ts`.
- **Tout préparer avant** : lire l'e2e existant qui pose déjà la scène voulue (`tests/e2e/`), grouper les prises d'une même scène
  (`avant`), ne placer l'appareil qu'une fois par scène. Regarder **chaque** image ; deux passages au plus, le second pour les ratées.
- Une image sert à montrer ce que le texte explique. Refuser : image noire, floue, à moitié chargée, tuiles manquantes, fenêtre ou
  message sans rapport, interface en anglais, fenêtre du jeu qui couvre la vue sans que la légende l'explique. `t.pieces()` imprime où sont les éléments du HUD (repères des planches).
- Les captures déjà dans le dépôt (`docs/progress/…`, `docs/img/…`) peuvent servir de source si elles sont propres : les convertir en
  AVIF dans `img/<id>/` (`avifenc -q 58 -s 4`). Budget : 2,5 Mo par guide.

## Finir

1. `bun scripts/build-guides.ts <id>` : `✓`, aucun problème.
2. `bun scripts/guide-look.ts <id>` puis `--w 390` : quatre `✓` (la page d'ordinateur et celle du téléphone) ; **ouvrir et regarder** les images des chapitres, corriger ce qui se
   lit mal : repère à côté, schéma illisible, mur de texte, tableau trop large, image inutile.
3. Relire en joueur débutant : chaque geste demandé a sa touche, chaque terme son explication, chaque procédure sa fin.
